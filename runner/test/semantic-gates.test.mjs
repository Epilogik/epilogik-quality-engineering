import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { analyzeConfiguration } from "../dist/config-diagnostics.js";
import { knownNoEvidenceReason, incompatibleCapability } from "../dist/semantic-command.js";
import { runScope } from "../dist/runner.js";
import { decideGate } from "../dist/gates.js";
import { genericCommandAdapter } from "../dist/adapters/generic.js";

test("known placeholders, inventories and always-success wrappers provide no independent assertion", () => {
  for (const command of [
    "git ls-files .github", "echo 'OK: validation'", "printf '%s\\n' OK", "true",
    ":", "exit 0", " # no tests", "ls -la && echo OK", "git ls-files | cat || true",
    "bash -c 'true'", "dotnet test; exit 0", "node -e 'process.exit(0)'", "python3 -c 'pass'"
  ]) assert.ok(knownNoEvidenceReason(command), command);
  for (const command of [
    "node check.js", "echo 'starting || true' && npm run lint",
    "git ls-files | xargs shellcheck", "dotnet test --filter \"Category=A|Category=B\"",
    "bash -n check.sh && python3 lint.py"
  ]) assert.equal(knownNoEvidenceReason(command), undefined, command);
  assert.ok(incompatibleCapability("lint", "dotnet build A.sln -c Release"));
  assert.ok(incompatibleCapability("lint", "npm run local", "dotnet-build"));
  assert.ok(incompatibleCapability("security", "python -m pip check"));
  assert.ok(incompatibleCapability("integration", "npm run lint", "eslint"));
  assert.equal(decideGate([{ id: "unit", status: "NOT_APPLICABLE", required: false },
    { id: "lint", status: "SKIPPED", required: false }]).gatePassed, false);
});

test("moving TRX output does not create independent integration evidence", () => {
  const config = {
    application: { name: "x", type: "api" },
    commands: {
      unit: "dotnet test A.csproj --results-directory unit",
      integration: "dotnet test A.csproj --results-directory integration"
    }
  };
  assert.ok(analyzeConfiguration(config, new Set(), "regression")
    .some((d) => d.code === "EQES_DUPLICATE_COMMAND" && d.severity === "error"));
  config.commands.integration += " --filter Category=Integration";
  assert.ok(!analyzeConfiguration(config, new Set(), "regression").some((d) => d.code === "EQES_DUPLICATE_COMMAND"));
});

test("a whole-command skip printed by an npm visual stub is not screenshot evidence", async () => {
  const root = await mkdtemp(join(tmpdir(), "eqes-skip-"));
  try {
    await writeFile(join(root, "skip.cjs"), "console.log('> ui@1 test:visual\\n> node scripts/visual-regression.stub.mjs\\n\\nSkipping visual regression: no screenshot runner.');");
    const ctx = { required: false, projectRoot: root, command: "node skip.cjs", config: {}, spec: { id: "visual", commandKey: "visual" }, excerptChars: 2000 };
    assert.equal((await genericCommandAdapter.run(ctx)).status, "SKIPPED");
    assert.equal((await genericCommandAdapter.run({ ...ctx, required: true })).status, "BLOCKED");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("unavailable commands, declared N/A, and a real custom assertion have different gate outcomes", async () => {
  const root = await mkdtemp(join(tmpdir(), "eqes-semantic-"));
  try {
    const config = {
      standard: "EQES", standard_version: "1.0", application: { name: "probe", type: "infra" },
      commands: { lint: "git ls-files" }, quality: { lint: "required", unit: "not_applicable" },
      environment: { not_applicable_reasons: { unit: "No application code is shipped by this fixture." } }
    };
    const configPath = join(root, "epilogik-quality.yml");
    const run = async () => {
      await writeFile(configPath, JSON.stringify(config));
      return (await runScope({ config, projectRoot: root, configPath, scope: "quick" })).report;
    };
    const invalid = await run();
    assert.equal(invalid.gate, "BLOCKED");
    assert.equal(invalid.checks.find((r) => r.id === "lint").exitCode, null);
    assert.equal(invalid.checks.find((r) => r.id === "unit").status, "NOT_APPLICABLE");
    assert.ok(invalid.configDiagnostics.some((d) => d.message.includes("No application code")));
    config.quality.lint = "optional";
    assert.equal((await run()).gatePassed, false, "an optional inventory cannot create a vacuous gate PASS");
    config.quality.lint = "required";
    config.commands.lint = "node verify.mjs";
    await writeFile(join(root, "verify.mjs"), "import assert from 'node:assert/strict'; import {readFileSync} from 'node:fs'; assert.equal(readFileSync('input','utf8'),'valid');");
    await writeFile(join(root, "input"), "valid");
    assert.equal((await run()).gate, "PASS");
    config.environment.not_applicable_reasons.unit = "N/A";
    assert.equal((await run()).gate, "BLOCKED");
    config.environment.not_applicable_reasons.unit = "The fixture only supplies a static document.";
    await writeFile(join(root, "input"), "invalid");
    assert.equal((await run()).gate, "FAIL");
  } finally { await rm(root, { recursive: true, force: true }); }
});
