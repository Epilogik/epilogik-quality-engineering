import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { decideGate, exitCodeForGate } from "../dist/gates.js";
import { EXIT } from "../dist/types.js";
import { runScope } from "../dist/runner.js";
import { loadConfig } from "../dist/config.js";
import { htmlReport, validateReportSchema } from "../dist/report.js";
import { genericCommandAdapter } from "../dist/adapters/generic.js";
import { checksForScope } from "../dist/checks.js";

const here = dirname(fileURLToPath(import.meta.url));
const runnerRoot = join(here, "..");
const cli = join(runnerRoot, "dist", "index.js");

async function fixtureProject(name, ymlBody, scripts = {}) {
  const root = join(tmpdir(), `eqes-cert-${name}-${process.pid}-${Date.now()}`);
  await mkdir(root, { recursive: true });
  for (const [file, body] of Object.entries(scripts)) {
    await writeFile(join(root, file), body, "utf8");
  }
  await writeFile(join(root, "epilogik-quality.yml"), ymlBody, "utf8");
  return root;
}

function nodeCmd(scriptFile) {
  // Cross-platform: invoke node with a relative script path (no nested quoting).
  return `node ${scriptFile}`;
}

function ymlFor(commands, extra = "", reporting) {
  const reportingBlock =
    reporting ??
    `reporting:
  directory: qe-results
  formats: [json, html]
  excerpt_chars: 2000
  max_log_bytes: 50000`;
  return `standard: EQES
standard_version: "1.0"
eqes:
  version: "0.3.0"
application:
  name: cert-fixture
  type: api
gate_mode: observe
commands:
  lint: "${commands.lint}"
  unit: "${commands.unit}"
quality:
  functional: required
  accessibility: not_applicable
  visual: not_applicable
  responsive: not_applicable
  performance: not_applicable
  security: not_applicable
  contracts: not_applicable
  reliability: not_applicable
  typecheck: not_applicable
  boundaries: not_applicable
${reportingBlock}
${extra}
`;
}

test("fully successful execution under observe", async () => {
  const root = await fixtureProject(
    "ok",
    ymlFor({ lint: nodeCmd("ok.js"), unit: nodeCmd("ok.js") }),
    { "ok.js": "process.exit(0);\n" }
  );
  const config = await loadConfig(join(root, "epilogik-quality.yml"));
  const { report, jsonPath, htmlPath } = await runScope({
    config,
    configPath: join(root, "epilogik-quality.yml"),
    projectRoot: root,
    scope: "quick"
  });
  assert.equal(report.gate, "PASS");
  assert.equal(report.gatePassed, true);
  assert.equal(report.processExitCode, 0);
  assert.equal(report.processExitPolicy, "observe_compat");
  const json = JSON.parse(await readFile(jsonPath, "utf8"));
  assert.equal(json.runId, report.runId);
  assert.equal(json.gate, report.gate);
  const html = await readFile(htmlPath, "utf8");
  assert.match(html, new RegExp(report.runId));
  assert.match(html, /gatePassed=true/);
  const issues = await validateReportSchema(report);
  assert.deepEqual(issues, []);
  const gateEnv = await readFile(join(root, "qe-results", "gate.env"), "utf8");
  assert.match(gateEnv, /EQES_GATE_PASSED=true/);
  await rm(root, { recursive: true, force: true });
});

test("required unit failure under observe and enforce", async () => {
  const root = await fixtureProject(
    "unit-fail",
    ymlFor({ lint: nodeCmd("ok.js"), unit: nodeCmd("fail.js") }),
    {
      "ok.js": "process.exit(0);\n",
      "fail.js":
        "console.error('FAIL auth.test.ts > Auth > rejects');\nconsole.error('AssertionError: expected true');\nprocess.exit(1);\n"
    }
  );
  const config = await loadConfig(join(root, "epilogik-quality.yml"));
  const observe = await runScope({
    config,
    configPath: join(root, "epilogik-quality.yml"),
    projectRoot: root,
    scope: "quick",
    gateModeOverride: "observe"
  });
  assert.equal(observe.report.gate, "FAIL");
  assert.equal(observe.report.gatePassed, false);
  assert.equal(observe.report.processExitCode, 0);
  const unit = observe.report.checks.find((c) => c.id === "unit");
  assert.equal(unit.status, "FAIL");
  assert.ok(unit.logPath);
  assert.match(unit.summary, /exit code 1/i);

  const enforce = await runScope({
    config: { ...config, gate_mode: "enforce" },
    configPath: join(root, "epilogik-quality.yml"),
    projectRoot: root,
    scope: "quick",
    gateModeOverride: "enforce"
  });
  assert.equal(enforce.report.gatePassed, false);
  assert.equal(enforce.report.processExitCode, EXIT.GATE_NOT_PASSED);
  await rm(root, { recursive: true, force: true });
});

test("missing required command is BLOCKED never PASS", async () => {
  const root = await fixtureProject(
    "missing",
    ymlFor({ lint: nodeCmd("ok.js"), unit: "REPLACE_ME" }),
    { "ok.js": "process.exit(0);\n" }
  );
  const config = await loadConfig(join(root, "epilogik-quality.yml"));
  const { report } = await runScope({
    config,
    configPath: join(root, "epilogik-quality.yml"),
    projectRoot: root,
    scope: "quick"
  });
  const unit = report.checks.find((c) => c.id === "unit");
  assert.equal(unit.status, "BLOCKED");
  assert.equal(report.gate, "BLOCKED");
  assert.equal(report.gatePassed, false);
  await rm(root, { recursive: true, force: true });
});

test("command timeout fails check", async () => {
  const root = await fixtureProject(
    "timeout",
    ymlFor(
      { lint: nodeCmd("ok.js"), unit: nodeCmd("slow.js") },
      `checks:
  unit:
    timeout_ms: 1000
`
    ),
    {
      "ok.js": "process.exit(0);\n",
      "slow.js": "setTimeout(() => {}, 60000);\n"
    }
  );
  const config = await loadConfig(join(root, "epilogik-quality.yml"));
  const { report } = await runScope({
    config,
    configPath: join(root, "epilogik-quality.yml"),
    projectRoot: root,
    scope: "quick"
  });
  const unit = report.checks.find((c) => c.id === "unit");
  assert.equal(unit.status, "FAIL");
  assert.equal(unit.failureCategory, "timeout");
  assert.equal(report.gatePassed, false);
  await rm(root, { recursive: true, force: true });
});

test("typecheck and boundaries are independent checks in quick scope", () => {
  const ids = checksForScope("quick").map((c) => c.id);
  assert.ok(ids.includes("lint"));
  assert.ok(ids.includes("typecheck"));
  assert.ok(ids.includes("boundaries"));
  assert.ok(ids.includes("unit"));
  assert.ok(!ids.includes("e2e"));
});

test("HTML and JSON agree on canonical fields", async () => {
  const root = await fixtureProject(
    "agree",
    ymlFor({ lint: nodeCmd("ok.js"), unit: nodeCmd("ok.js") }),
    { "ok.js": "process.exit(0);\n" }
  );
  const config = await loadConfig(join(root, "epilogik-quality.yml"));
  const { report, jsonPath, htmlPath } = await runScope({
    config,
    configPath: join(root, "epilogik-quality.yml"),
    projectRoot: root,
    scope: "quick"
  });
  const json = JSON.parse(await readFile(jsonPath, "utf8"));
  const html = await readFile(htmlPath, "utf8");
  assert.equal(json.runId, report.runId);
  assert.equal(json.gate, report.gate);
  assert.equal(json.gatePassed, report.gatePassed);
  assert.equal(json.scope, report.scope);
  assert.equal(json.gateMode, report.gateMode);
  assert.match(html, new RegExp(`Gate: ${report.gate}`));
  assert.match(html, new RegExp(report.runId));
  assert.equal(htmlReport(json).includes(report.runId), true);
  await rm(root, { recursive: true, force: true });
});

test("CLI --require-gate-pass forces nonzero under observe", async () => {
  const root = await fixtureProject(
    "cli-strict",
    ymlFor({ lint: nodeCmd("ok.js"), unit: nodeCmd("fail.js") }),
    {
      "ok.js": "process.exit(0);\n",
      "fail.js": "process.exit(1);\n"
    }
  );
  const result = spawnSync(
    process.execPath,
    [
      cli,
      "test",
      "--config",
      join(root, "epilogik-quality.yml"),
      "--scope",
      "quick",
      "--gate-mode",
      "observe",
      "--require-gate-pass"
    ],
    { encoding: "utf8", windowsHide: true }
  );
  assert.equal(result.status, EXIT.GATE_NOT_PASSED, result.stderr || result.stdout);
  await rm(root, { recursive: true, force: true });
});

test("CLI enforce fails nonzero on required failure", async () => {
  const root = await fixtureProject(
    "cli-enforce",
    ymlFor({ lint: nodeCmd("ok.js"), unit: nodeCmd("fail.js") }),
    {
      "ok.js": "process.exit(0);\n",
      "fail.js": "process.exit(1);\n"
    }
  );
  const result = spawnSync(
    process.execPath,
    [
      cli,
      "test",
      "--config",
      join(root, "epilogik-quality.yml"),
      "--scope",
      "quick",
      "--gate-mode",
      "enforce"
    ],
    { encoding: "utf8", windowsHide: true }
  );
  assert.equal(result.status, EXIT.GATE_NOT_PASSED, result.stderr || result.stdout);
  await rm(root, { recursive: true, force: true });
});

test("large stdout preserves log artifact with bounded excerpt", async () => {
  const root = await fixtureProject(
    "large",
    ymlFor(
      { lint: nodeCmd("ok.js"), unit: nodeCmd("big.js") },
      "",
      `reporting:
  directory: qe-results
  formats: [json]
  excerpt_chars: 100
  max_log_bytes: 2000`
    ),
    {
      "ok.js": "process.exit(0);\n",
      "big.js": "console.log('X'.repeat(5000)); process.exit(1);\n"
    }
  );
  const config = await loadConfig(join(root, "epilogik-quality.yml"));
  const { report } = await runScope({
    config,
    configPath: join(root, "epilogik-quality.yml"),
    projectRoot: root,
    scope: "quick"
  });
  const unit = report.checks.find((c) => c.id === "unit");
  assert.equal(unit.status, "FAIL");
  assert.ok(unit.logPath);
  const log = await readFile(unit.logPath, "utf8");
  assert.ok(log.length > 100);
  assert.ok((unit.excerpt?.length ?? 0) <= 2000);
  await rm(root, { recursive: true, force: true });
});

test("adapter does not PASS on missing executable", async () => {
  const artifactDir = join(tmpdir(), `eqes-nf-${process.pid}-${Date.now()}`);
  await mkdir(artifactDir, { recursive: true });
  const result = await genericCommandAdapter.run({
    config: {},
    projectRoot: tmpdir(),
    spec: { id: "unit", dimension: "functional", commandKey: "unit", scopes: ["quick"] },
    required: true,
    command: process.platform === "win32" ? "eqes-nonexistent-cmd-xyz.cmd" : "eqes-nonexistent-cmd-xyz",
    timeoutMs: 5000,
    artifactDir,
    excerptChars: 1000,
    maxLogBytes: 10000
  });
  assert.ok(result.status === "FAIL" || result.status === "BLOCKED");
  assert.notEqual(result.status, "PASS");
  await rm(artifactDir, { recursive: true, force: true });
});

test("mutation: intentionally wrong exit mapper is detected", () => {
  const brokenExit = (gatePassed, mode) => {
    if (mode === "enforce" && !gatePassed) return 0; // injected defect
    return exitCodeForGate(gatePassed, mode);
  };
  const oracle = decideGate([
    {
      id: "unit",
      dimension: "functional",
      required: true,
      commandKey: "unit",
      adapter: "generic-command",
      status: "FAIL",
      summary: "fail",
      exitCode: 1,
      durationMs: 1
    }
  ]);
  assert.equal(oracle.gatePassed, false);
  const correct = exitCodeForGate(oracle.gatePassed, "enforce");
  const mutated = brokenExit(oracle.gatePassed, "enforce");
  assert.equal(correct, EXIT.GATE_NOT_PASSED);
  assert.equal(mutated, 0);
  assert.notEqual(mutated, correct, "certification detects injected exit-code defect");
});

test("scope quick limitations are explicit on report", async () => {
  const root = await fixtureProject(
    "scope",
    ymlFor({ lint: nodeCmd("ok.js"), unit: nodeCmd("ok.js") }),
    { "ok.js": "process.exit(0);\n" }
  );
  const config = await loadConfig(join(root, "epilogik-quality.yml"));
  const { report } = await runScope({
    config,
    configPath: join(root, "epilogik-quality.yml"),
    projectRoot: root,
    scope: "quick"
  });
  assert.ok(report.limitations.some((l) => /not full certification/i.test(l)));
  assert.match(report.schemaVersion, /^1\./);
  assert.ok(report.executionCompleteness);
  await rm(root, { recursive: true, force: true });
});
