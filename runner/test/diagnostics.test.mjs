import test from "node:test";
import assert from "node:assert/strict";
import { parseFailureDiagnostics, buildFailureSummary } from "../dist/diagnostics.js";
import { redact } from "../dist/redaction.js";
import { escapeHtml, htmlReport } from "../dist/report.js";

test("parses vitest FAIL line without inventing fields", () => {
  const out = `FAIL packages/auth/src/foo.test.ts > Auth > rejects empty token
AssertionError: expected false to be true`;
  const p = parseFailureDiagnostics(out);
  assert.equal(p.failingFile, "packages/auth/src/foo.test.ts");
  assert.match(p.failingTest ?? "", /Auth/);
  assert.match(p.assertion ?? "", /expected false/i);
  assert.equal(p.category, "assertion");
});

test("buildFailureSummary includes log path and excerpt", () => {
  const s = buildFailureSummary({
    exitCode: 1,
    excerpt: "boom",
    parsed: { category: "assertion", failingTest: "t", failingFile: "f.ts", assertion: "x" },
    logPath: "/tmp/unit.log"
  });
  assert.match(s, /exit code 1/);
  assert.match(s, /f\.ts/);
  assert.match(s, /Full log/);
  assert.match(s, /boom/);
});

test("redacts bearer tokens", () => {
  assert.match(redact("Authorization: Bearer abcdefghijklmnopqrstuvwxyz012345"), /REDACTED/);
});

test("HTML escapes injection attempts", () => {
  const evil = `<script>alert(1)</script>`;
  assert.equal(escapeHtml(evil), "&lt;script&gt;alert(1)&lt;/script&gt;");
  const html = htmlReport({
    standard: "EQES",
    schemaVersion: "1.1.0",
    standardVersion: "1.0",
    runnerVersion: "0.3.0",
    runId: "run-1",
    application: "demo",
    applicationType: "api",
    profile: "api",
    scope: "quick",
    target: null,
    gateMode: "observe",
    gatePassed: false,
    processExitPolicy: "observe_compat",
    processExitCode: 0,
    startedAt: "2026-01-01T00:00:00.000Z",
    finishedAt: "2026-01-01T00:00:01.000Z",
    durationMs: 1000,
    environment: {
      platform: "win32",
      node: "v24",
      cwd: "/tmp",
      detectedTools: [],
      prerequisites: []
    },
    checks: [
      {
        id: "unit",
        dimension: "functional",
        required: true,
        commandKey: "unit",
        adapter: "generic-command",
        status: "FAIL",
        summary: evil,
        exitCode: 1,
        durationMs: 10,
        excerpt: `<img src=x onerror=alert(1)>`
      }
    ],
    gate: "FAIL",
    gateReason: "Required check(s) failed: unit",
    summary: {
      requiredFailed: ["unit"],
      requiredBlocked: [],
      optionalFailed: [],
      executed: 1,
      skipped: 0,
      blocked: 0,
      notApplicable: 0
    },
    score: 0,
    scoreMeaning: "informational",
    caveats: [],
    limitations: []
  });
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
});
