import test from "node:test";
import assert from "node:assert/strict";
import { parseTypeScriptOutput } from "../dist/evidence/typescript.js";
import { parseEslintJson } from "../dist/evidence/eslint-json.js";
import { parseVitestJson } from "../dist/evidence/vitest-json.js";
import { parsePlaywrightJson } from "../dist/evidence/playwright-json.js";
import { parseDepcruiseJson } from "../dist/evidence/depcruise-json.js";
import { parseNpmAuditJson, evaluateSecurityPolicy } from "../dist/evidence/security-audit.js";
import { validateOpenApiDocument } from "../dist/evidence/openapi.js";
import { resolveSafeArtifactPath } from "../dist/artifacts.js";
import { buildDependencyGraph } from "../dist/orchestration.js";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("TypeScript parser extracts errors", () => {
  const s = parseTypeScriptOutput(`src/a.ts(10,5): error TS2322: Type 'string' is not assignable to type 'number'.\nFound 1 error.`);
  assert.equal(s.errorCount, 1);
  assert.equal(s.diagnostics[0].code, "TS2322");
});

test("ESLint JSON parser", () => {
  const s = parseEslintJson(JSON.stringify([{ filePath: "a.ts", errorCount: 1, warningCount: 0, messages: [{ ruleId: "no-undef", severity: 2, message: "x is not defined", line: 1 }] }]));
  assert.equal(s.errorCount, 1);
  assert.equal(s.malformed, false);
});

test("Vitest JSON zero tests detectable", () => {
  const s = parseVitestJson(JSON.stringify({ numTotalTests: 0, numPassedTests: 0, numFailedTests: 0, testResults: [] }));
  assert.equal(s.total, 0);
});

test("Vitest JSON failures", () => {
  const s = parseVitestJson(JSON.stringify({
    numTotalTests: 2,
    numPassedTests: 1,
    numFailedTests: 1,
    testResults: [{ name: "a.test.ts", assertionResults: [
      { title: "ok", status: "passed", fullName: "ok" },
      { title: "bad", status: "failed", fullName: "suite bad", failureMessages: ["boom"] }
    ]}]
  }));
  assert.equal(s.failed, 1);
  assert.equal(s.tests.filter((t) => t.status === "fail").length, 1);
});

test("Playwright flaky after retry remains identifiable", () => {
  const s = parsePlaywrightJson(JSON.stringify({
    suites: [{
      specs: [{
        title: "login",
        tests: [{
          results: [
            { status: "failed", error: { message: "timeout" } },
            { status: "passed", duration: 100 }
          ]
        }]
      }]
    }]
  }));
  assert.equal(s.tests[0].status, "flaky");
  assert.equal(s.tests[0].attempts, 2);
});

test("depcruise violations", () => {
  const s = parseDepcruiseJson(JSON.stringify({
    summary: { totalCruised: 10, totalDependenciesCruised: 20, violations: [{ from: "a", to: "b", rule: { name: "no-circular", severity: "error" } }] }
  }));
  assert.equal(s.violations.length, 1);
});

test("npm audit policy fails on high", () => {
  const s = parseNpmAuditJson(JSON.stringify({
    metadata: { vulnerabilities: { critical: 0, high: 2, moderate: 1, low: 0 } },
    vulnerabilities: { lodash: { severity: "high" }, qs: { severity: "high" } }
  }));
  const p = evaluateSecurityPolicy(s);
  assert.equal(p.ok, false);
});

test("OpenAPI validation", () => {
  const s = validateOpenApiDocument(JSON.stringify({
    openapi: "3.0.3",
    info: { title: "LifeOS" },
    paths: { "/health": { get: { operationId: "health", responses: { "200": { description: "ok" } } } } }
  }));
  assert.equal(s.validJson, true);
  assert.equal(s.operationCount, 1);
  assert.equal(s.issues.length, 0);
});

test("artifact path traversal rejected", () => {
  const root = join(tmpdir(), "eqes-art");
  assert.throws(() => resolveSafeArtifactPath(root, "../outside.txt"));
  assert.throws(() => resolveSafeArtifactPath(root, "C:\\\\Windows\\\\system32"));
  assert.ok(resolveSafeArtifactPath(root, "logs/a.log").includes("logs"));
});

test("dependency graph orders build before unit", () => {
  const g = buildDependencyGraph(
    [{ id: "unit", dimension: "functional", commandKey: "unit", scopes: ["quick"] },
     { id: "build", dimension: "functional", commandKey: "build", scopes: ["quick"] }],
    { unit: ["build"], build: [] }
  );
  assert.ok(g.order.indexOf("build") < g.order.indexOf("unit"));
});

test("dependency cycle detected", () => {
  const g = buildDependencyGraph(
    [{ id: "a", dimension: "functional", commandKey: "a", scopes: ["quick"] },
     { id: "b", dimension: "functional", commandKey: "b", scopes: ["quick"] }],
    { a: ["b"], b: ["a"] }
  );
  assert.ok(g.cycles.length >= 1);
});
