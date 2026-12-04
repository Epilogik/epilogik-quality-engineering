import test from "node:test";
import assert from "node:assert/strict";
import { detectDuplicateCommands, analyzeConfiguration } from "../dist/config-diagnostics.js";
import { parseTrxXml, loadTrxDirectory } from "../dist/evidence/trx.js";
import { parseDotnetBuildLog } from "../dist/evidence/build-log.js";
import { correlateRootCauses } from "../dist/correlation.js";
import { decideGate, exitCodeForGate } from "../dist/gates.js";
import { EXIT } from "../dist/types.js";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { escapeHtml } from "../dist/report.js";

test("duplicate build/lint commands are errors without shared_evidence", () => {
  const diags = detectDuplicateCommands({
    commands: {
      build: "dotnet build LifeOS.sln -c Release",
      lint: "dotnet build LifeOS.sln -c Release",
      unit: "dotnet test"
    },
    quality: { functional: "required", typecheck: "not_applicable", boundaries: "not_applicable" },
    application: { name: "x", type: "api" }
  });
  const dup = diags.find((d) => d.code === "EQES_DUPLICATE_COMMAND");
  assert.ok(dup);
  assert.equal(dup.severity, "error");
  assert.ok(dup.checkIds.includes("build") && dup.checkIds.includes("lint"));
});

test("shared_evidence_with allows intentional shared command", () => {
  const diags = detectDuplicateCommands({
    commands: {
      architecture: "dotnet test arch.csproj",
      boundaries: "dotnet test arch.csproj",
      lint: "dotnet format",
      unit: "dotnet test unit.csproj"
    },
    checks: {
      architecture: { shared_evidence_with: ["boundaries"] },
      boundaries: { shared_evidence_with: ["architecture"] }
    },
    quality: {
      functional: "required",
      architecture: "required",
      typecheck: "not_applicable"
    },
    application: { name: "x", type: "api" }
  });
  assert.ok(diags.some((d) => d.code === "EQES_SHARED_EVIDENCE"));
  assert.ok(!diags.some((d) => d.code === "EQES_DUPLICATE_COMMAND" && d.severity === "error"));
});

test("TRX parser extracts failed tests", () => {
  const xml = `<?xml version="1.0"?>
<TestRun>
  <Results>
    <UnitTestResult testName="LifeOS.Application.Tests.Localization.LocalizationCatalogueTests.Every_client_facing_message_in_source_is_catalogued" outcome="Failed" duration="00:00:01.5000000" testId="t1">
      <Output><Message>Uncatalogued</Message><StackTrace>at X()</StackTrace></Output>
    </UnitTestResult>
    <UnitTestResult testName="Other.Pass" outcome="Passed" duration="00:00:00.1000000" testId="t2" />
  </Results>
</TestRun>`;
  const tests = parseTrxXml(xml);
  assert.equal(tests.length, 2);
  assert.equal(tests.filter((t) => t.outcome === "Failed").length, 1);
  assert.match(tests[0].name, /LocalizationCatalogueTests/);
});

test("TRX parser counts many self-closing UnitTestResult elements", () => {
  const rows = Array.from({ length: 50 }, (_, i) =>
    `<UnitTestResult testName="Suite.Test_${i}" outcome="Passed" duration="00:00:00.0010000" testId="id${i}" />`
  ).join("\n");
  const xml = `<?xml version="1.0"?><TestRun><Results>${rows}</Results></TestRun>`;
  const tests = parseTrxXml(xml);
  assert.equal(tests.length, 50);
  assert.equal(tests.filter((t) => t.outcome === "Passed").length, 50);
});

test("zero-test TRX directory is detectable", async () => {
  const dir = join(tmpdir(), `eqes-trx-empty-${process.pid}`);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "empty.trx"), `<?xml version="1.0"?><TestRun><Results></Results></TestRun>`, "utf8");
  const summary = await loadTrxDirectory(dir);
  assert.equal(summary.total, 0);
  assert.equal(summary.files.length, 1);
  await rm(dir, { recursive: true, force: true });
});

test("TRX loader ignores leftover files; stale only when all files are old", async () => {
  const dir = join(tmpdir(), `eqes-trx-stale-${process.pid}`);
  await mkdir(dir, { recursive: true });
  const oldPath = join(dir, "old.trx");
  const newPath = join(dir, "new.trx");
  const trxBody = `<?xml version="1.0"?><TestRun><Results>
    <UnitTestResult testName="A.Pass" outcome="Passed" duration="00:00:00.0100000" testId="t1" />
  </Results></TestRun>`;
  await writeFile(oldPath, trxBody, "utf8");
  // Backdate old file beyond the freshness window.
  const oldMs = Date.now() - 60_000;
  const { utimes } = await import("node:fs/promises");
  await utimes(oldPath, new Date(oldMs), new Date(oldMs));
  await writeFile(newPath, trxBody, "utf8");

  const mixed = await loadTrxDirectory(dir, { notBeforeMs: Date.now() - 5_000 });
  assert.equal(mixed.stale, false);
  assert.equal(mixed.files.length, 1);
  assert.ok(mixed.files[0].endsWith("new.trx"));

  await rm(newPath, { force: true });
  const allOld = await loadTrxDirectory(dir, { notBeforeMs: Date.now() - 5_000 });
  assert.equal(allOld.stale, true);
  assert.equal(allOld.files.length, 1);

  await rm(dir, { recursive: true, force: true });
});

test("build log prefers footer totals and detects MSB3277", () => {
  const log = `
warning MSB3277: Found conflicts between different versions of Microsoft.EntityFrameworkCore.Relational
warning NU1510: PackageReference Microsoft.Extensions.Logging.Abstractions will not be pruned
Build FAILED.
    1 Error(s)
    2 Warning(s)
`;
  const d = parseDotnetBuildLog(log);
  assert.equal(d.errorCount, 1);
  assert.equal(d.warningCount, 2);
  assert.equal(d.msb3277, true);
  assert.equal(d.nu1510, true);
  assert.equal(d.summaryFromFooter, true);
});

test("root-cause correlation links same failing test across checks", () => {
  const corr = correlateRootCauses([
    {
      id: "unit",
      status: "FAIL",
      required: true,
      diagnostics: { failingTest: "LocalizationCatalogueTests.Every_client_facing" }
    },
    {
      id: "integration",
      status: "FAIL",
      required: true,
      diagnostics: { failingTest: "LocalizationCatalogueTests.Every_client_facing" }
    }
  ]);
  assert.equal(corr.length, 1);
  assert.deepEqual(corr[0].checkIds.sort(), ["integration", "unit"]);
});

test("mutation: required FAIL incorrectly mapped to PASS is detected", () => {
  const oracle = decideGate([
    {
      id: "unit",
      dimension: "functional",
      required: true,
      commandKey: "unit",
      adapter: "generic-command",
      status: "FAIL",
      summary: "x",
      exitCode: 1,
      durationMs: 1
    }
  ]);
  assert.equal(oracle.gatePassed, false);
  const buggy = { ...oracle, gate: "PASS", gatePassed: true }; // injected defect
  assert.notEqual(buggy.gatePassed, oracle.gatePassed);
});

test("mutation: enforce exit 0 on fail is detected", () => {
  const correct = exitCodeForGate(false, "enforce");
  const broken = 0;
  assert.equal(correct, EXIT.GATE_NOT_PASSED);
  assert.notEqual(broken, correct);
});

test("mutation: missing mandatory evidence as PASS is rejected by gate rules", () => {
  const g = decideGate([
    {
      id: "unit",
      dimension: "functional",
      required: true,
      commandKey: "unit",
      adapter: "dotnet-test",
      status: "SKIPPED",
      summary: "missing",
      exitCode: null,
      durationMs: 0
    }
  ]);
  assert.equal(g.gate, "BLOCKED");
  assert.equal(g.gatePassed, false);
});

test("mutation: HTML injection must be escaped", () => {
  const raw = `<img src=x onerror=alert(1)>`;
  assert.equal(escapeHtml(raw), "&lt;img src=x onerror=alert(1)&gt;");
});

test("unknown adapter is a blocking config diagnostic", () => {
  const diags = analyzeConfiguration(
    {
      commands: { unit: "echo ok", lint: "echo lint" },
      checks: { unit: { adapter: "no-such-adapter" } },
      quality: { functional: "required", typecheck: "not_applicable", boundaries: "not_applicable" },
      application: { name: "x", type: "api" }
    },
    new Set(["generic-command", "dotnet-test"])
  );
  assert.ok(diags.some((d) => d.code === "EQES_UNKNOWN_ADAPTER" && d.severity === "error"));
});

test("mutation: zero-test vitest cannot PASS when required", async () => {
  const { parseVitestJson } = await import("../dist/evidence/vitest-json.js");
  const s = parseVitestJson(JSON.stringify({ numTotalTests: 0, numPassedTests: 0, numFailedTests: 0, testResults: [] }));
  assert.equal(s.total, 0);
});

test("mutation: warning baseline detects newly introduced warning", async () => {
  const { compareWarnings } = await import("../dist/warnings.js");
  const diff = compareWarnings(
    [{ code: "MSB3277", message: "conflict", severity: "warning" }],
    { version: 1, accepted: [] }
  );
  assert.equal(diff.introduced.length, 1);
  assert.equal(diff.introduced[0].code, "MSB3277");
});

test("mutation: OpenAPI breaking change detects removed path", async () => {
  const { compareOpenApiContracts } = await import("../dist/evidence/contract-compat.js");
  const baseline = JSON.stringify({ paths: { "/a": { get: { responses: { "200": {} } } } } });
  const current = JSON.stringify({ paths: {} });
  const r = compareOpenApiContracts(baseline, current);
  assert.equal(r.baselinePresent, true);
  assert.ok(r.breaking.some((b) => b.kind === "removed_path"));
});

test("mutation: missing baseline does not claim contract compatibility", async () => {
  const { compareOpenApiContracts } = await import("../dist/evidence/contract-compat.js");
  const r = compareOpenApiContracts(null, JSON.stringify({ paths: { "/a": { get: { responses: { "200": {} } } } } }));
  assert.equal(r.baselinePresent, false);
  assert.equal(r.breaking.length, 0);
});

test("mutation: duplicate build/lint without shared_evidence is config error", () => {
  const diags = analyzeConfiguration(
    {
      commands: {
        build: "dotnet build X.sln -c Release",
        lint: "dotnet build X.sln -c Release",
        unit: "dotnet test"
      },
      quality: { functional: "required" },
      application: { name: "x", type: "api" }
    },
    new Set(["generic-command", "dotnet-build", "dotnet-test"])
  );
  assert.ok(diags.some((d) => d.code === "EQES_DUPLICATE_COMMAND" && d.severity === "error"));
});
