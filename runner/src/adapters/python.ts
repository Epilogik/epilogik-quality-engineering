import { SaxesParser } from "saxes";
import { readRunArtifact, runWithEvidence } from "./run-evidence.js";
import type { Adapter } from "./types.js";

export function pythonEvidenceAdapter(tool: "pytest" | "ruff" | "pyright"): Adapter {
  const file = { pytest: "junit.xml", ruff: "ruff.json", pyright: "pyright.json" }[tool];
  return { id: tool, description: `${tool} with native run-isolated evidence`,
    run: ctx => runWithEvidence(ctx, async (ctx, base, start) => {
      const { text, identity } = await readRunArtifact(ctx, file, start);
      let failed = false, blocked = false;
      let counts: Record<string, unknown> = {};
      let summary: string;
      if (tool === "pytest") {
        const tests: { name: string; outcome: string; message?: string }[] = [];
        let current: typeof tests[number] | undefined;
        const path: string[] = [];
        const xml = new SaxesParser();
        xml.on("doctype", () => { throw Error("Unexpected DTD"); });
        xml.on("opentag", t => {
          const parent = path.at(-1);
          if (!parent && t.name !== "testsuites" && t.name !== "testsuite") throw Error("Expected JUnit document");
          path.push(t.name);
          if (t.name === "testcase") {
            if (parent !== "testsuite" || current || !t.attributes.name) throw Error("Invalid JUnit testcase");
            current = { name: [t.attributes.classname, t.attributes.name].filter(Boolean).join("::"), outcome: "passed" };
            tests.push(current);
          } else if (parent === "testcase" && current && ["failure", "error", "skipped"].includes(t.name)) {
            current.outcome = t.name;
            current.message = t.attributes.message;
          }
        });
        xml.on("closetag", t => { path.pop(); if (t.name === "testcase") current = undefined; });
        xml.write(text).close();
        const failures = tests.filter(t => t.outcome === "error" || t.outcome === "failure");
        const passed = tests.filter(t => t.outcome === "passed").length;
        const skipped = tests.filter(t => t.outcome === "skipped").length;
        failed = failures.length > 0;
        blocked = !failed && passed === 0;
        counts = { discoveredTests: tests.length, executedTests: passed + failures.length,
          passedTests: passed, skippedTests: skipped, failedTests: failures, zeroTests: tests.length === 0 };
        summary = `${passed} passed, ${failures.length} failed, ${skipped} skipped`;
      } else if (tool === "ruff") {
        const diagnostics = JSON.parse(text);
        if (!Array.isArray(diagnostics) || diagnostics.some(d => !d?.filename || !d.message)) throw Error("Invalid Ruff diagnostics");
        failed = diagnostics.length > 0;
        counts = { diagnosticCount: diagnostics.length, firstDiagnostic: diagnostics[0] };
        summary = `${diagnostics.length} lint findings`;
      } else {
        const report = JSON.parse(text);
        const n = report.summary;
        if (!Array.isArray(report.generalDiagnostics) || !Number.isInteger(n?.filesAnalyzed) ||
            n.filesAnalyzed <= 0 || !Number.isInteger(n.errorCount) || n.errorCount < 0 ||
            report.generalDiagnostics.filter((d: {severity: string}) => d.severity === "error").length !== n.errorCount) {
          throw Error("Invalid Pyright diagnostics");
        }
        failed = n.errorCount > 0;
        counts = { ...n, firstDiagnostic: report.generalDiagnostics[0] };
        summary = `${n.filesAnalyzed} files, ${n.errorCount} errors`;
      }
      const status = failed ? "FAIL" : blocked ? "BLOCKED" : base.status;
      return { ...base, status, adapter: tool, summary: `${tool}: ${summary}. ${base.status === "FAIL" ? base.summary : ""}`,
        reason: blocked ? "prerequisite" : base.reason, failureCategory: blocked ? "prerequisite" : base.failureCategory,
        evidence: [...(base.evidence ?? []), identity.path],
        structured: { capability: ctx.spec.id, runId: ctx.runId, scope: ctx.scope, artifact: identity,
          sharedEvidenceWith: ctx.config.checks?.[ctx.spec.id]?.shared_evidence_with, ...counts } };
    }) };
}
