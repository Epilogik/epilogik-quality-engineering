#!/usr/bin/env node
// Linux certification harness. The real consumer stays read-only for mutations;
// only the input set below is copied, never .env files, user caches or .git.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { validateReportSchema } from "../runner/dist/report.js";

const specs = {
  "epilogik-contracts": {
    inputs: ["catalog/public-events.md", "envelope", "scripts/fixtures", "scripts/baselines", "scripts/check_public_message_types.py", "scripts/check_schema_breaking.py"],
    file: "scripts/fixtures/payment-paid.envelope.json", check: "contract",
    mutate: (raw) => { const doc = JSON.parse(raw); delete doc.messageId; return JSON.stringify(doc); },
    diagnostic: /required property 'messageId'/,
    change: "Removed required messageId from one envelope fixture."
  },
  "epilogik-infra": {
    inputs: ["deploy/homelab/compose", "deploy/homelab/host/epilogik-deploy", "deploy/homelab/host/test-install-env.sh"],
    file: "deploy/homelab/compose/epilogik-web.yml", check: "lint",
    mutate: (raw) => raw.replace("\n  epilogik-web:\n", "\n  epilogik-web:\n    depends_on: [eqes-undeclared-service]\n"),
    diagnostic: /depends on undeclared service eqes-undeclared-service/,
    change: "Added a dependency on an undeclared Compose service."
  },
  "epilogik-shared-workflows": {
    inputs: ["actions"], file: "actions/semantic-version/action.yml", check: "lint",
    mutate: (raw) => raw.replace("steps.calculate.outputs.next_version", "steps.missing.outputs.next_version"),
    diagnostic: /output next_version refers to unknown step missing/,
    change: "Changed a composite action output to refer to a nonexistent step."
  }
};

assert.equal(process.platform, "linux");
const [projectArg, evidenceArg, name] = process.argv.slice(2);
const project = resolve(projectArg), destination = resolve(evidenceArg);
const spec = specs[name];
assert.ok(spec, `unsupported consumer: ${name}`);

async function copy(src, dest) {
  await mkdir(dirname(dest), { recursive: true });
  await cp(src, dest, { recursive: true });
}
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
async function evidence(root, kind, expected) {
  const dir = join(root, "qe-results"), output = join(destination, name, kind);
  const reportBytes = await readFile(join(dir, "report.json"));
  const report = JSON.parse(reportBytes);
  assert.deepEqual(await validateReportSchema(report), []);
  const env = await readFile(join(dir, "gate.env"), "utf8");
  assert.ok(env.includes(`EQES_RUN_ID=${report.runId}\n`));
  assert.ok(env.includes(`EQES_GATE=${report.gate}\n`));
  assert.ok(env.includes(`EQES_GATE_PASSED=${report.gatePassed}\n`));
  assert.equal(report.environment.platform, "linux");
  assert.equal(report.application, name);
  assert.equal(report.scope, "regression");
  assert.equal(report.gateMode, "observe");
  assert.equal(report.gate, expected, report.gateReason);
  assert.equal(report.gatePassed, expected === "PASS");
  const html = await readFile(join(dir, "report.html"), "utf8");
  assert.ok(html.includes(report.runId) && html.includes(`gatePassed=${report.gatePassed}`));
  const reasons = report.configDiagnostics.filter((r) => r.code === "EQES_NOT_APPLICABLE_REASON");
  assert.ok(report.checks.filter((c) => c.status === "NOT_APPLICABLE").every((c) => reasons.some((d) => d.checkIds.includes(c.id))));
  for (const c of report.checks.filter((c) => ["PASS", "FAIL"].includes(c.status))) {
    const raw = await readFile(join(dir, "logs", report.runId, basename(c.logPath)), "utf8");
    if (kind === "negative" && c.id === spec.check) {
      assert.equal(c.status, "FAIL");
      assert.match(raw, spec.diagnostic);
    }
    await copy(join(dir, "logs", report.runId, basename(c.logPath)), join(output, "logs", report.runId, basename(c.logPath)));
  }
  if (kind === "negative") assert.deepEqual(report.summary.requiredFailed, [spec.check]);
  for (const file of ["report.json", "report.html", "gate.env"]) await copy(join(dir, file), join(output, file));
  return {
    runId: report.runId, gate: report.gate, gatePassed: report.gatePassed, processExitCode: report.processExitCode,
    scope: report.scope, sha256Report: hash(reportBytes), report: `${name}/${kind}/report.json`,
    checks: Object.fromEntries(report.checks.map((c) => [c.id, c.status]))
  };
}
const fixture = await mkdtemp(join(tmpdir(), "eqes-semantic-control-"));
try {
  const positive = await evidence(project, "positive", "PASS");
  for (const file of ["epilogik-quality.yml", "scripts/qe.mjs", ".eqes/pin.json", ...spec.inputs]) {
    await copy(join(project, file), join(fixture, file));
  }
  const path = join(fixture, spec.file);
  const original = await readFile(path, "utf8"), changed = spec.mutate(original.replace(/\r\n/g, "\n"));
  assert.notEqual(changed, original.replace(/\r\n/g, "\n"), "mutation must match real input");
  await writeFile(path, changed);
  for (const argv of [["doctor"], ["test", "--scope", "regression"]]) {
    const res = spawnSync(process.execPath, ["scripts/qe.mjs", ...argv], { cwd: fixture, encoding: "utf8", timeout: 300000 });
    process.stdout.write(res.stdout ?? ""); process.stderr.write(res.stderr ?? "");
    assert.equal(res.status, 0, `observe CLI ${argv.join(" ")}: ${res.error || res.stderr}`);
  }
  const negative = await evidence(fixture, "negative", "FAIL");
  assert.notEqual(positive.runId, negative.runId);
  assert.equal(hash(await readFile(join(project, spec.file))), hash(original), "consumer input not modified");
  await writeFile(join(destination, name, "controls.json"), JSON.stringify({
    consumer: name, changeInDisposableCopy: spec.change, file: spec.file,
    positiveInputSha256: hash(original), mutatedInputSha256: hash(changed),
    positive, negative
  }, null, 2) + "\n");
} finally {
  await rm(fixture, { recursive: true, force: true });
}
