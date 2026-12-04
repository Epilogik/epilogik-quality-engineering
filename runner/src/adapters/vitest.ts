import { createStructuredAdapter } from "./structured-command.js";
import { parseVitestJson } from "../evidence/vitest-json.js";

export const vitestAdapter = createStructuredAdapter({
  id: "vitest",
  description: "Vitest JSON reporter evidence",
  capability: "unit",
  requireCurrentOutput: true,
  artifactKeys: ["qe-results/vitest.json", "vitest-report.json", "test-results.json"],
  validate: ({ base, combinedText, artifactText, artifactPath, required }) => {
    const jsonBlob =
      artifactText ??
      (() => {
        const start = combinedText.indexOf("{");
        const end = combinedText.lastIndexOf("}");
        if (start >= 0 && end > start) return combinedText.slice(start, end + 1);
        return "";
      })();

    if (!jsonBlob.trim()) {
      if (base.status === "PASS" && required) {
        return {
          ok: false,
          status: "BLOCKED",
          summary:
            "Vitest adapter expected JSON report under qe-results/vitest.json (or stdout JSON). Missing structured evidence.",
          failureCategory: "malformed_output"
        };
      }
      return { ok: base.status !== "FAIL", summary: "Vitest ran without structured JSON; using exit code only." };
    }

    const summary = parseVitestJson(jsonBlob);
    if (summary.malformed) {
      return {
        ok: false,
        status: required ? "BLOCKED" : "FAIL",
        summary: "Malformed Vitest JSON evidence.",
        failureCategory: "malformed_output"
      };
    }
    const executed = summary.passed + summary.failed;
    if (summary.total === 0 || executed === 0) {
      return {
        ok: false,
        status: "FAIL",
        summary: `Vitest executed zero tests (${summary.total} discovered, ${summary.skipped} skipped, ${summary.todo} todo).`,
        structured: { zeroTests: summary.total === 0, discoveredTests: summary.total, executedTests: 0, skippedTests: summary.skipped },
        failureCategory: "malformed_output",
        evidence: artifactPath ? [artifactPath] : undefined
      };
    }
    const failed = summary.tests.filter((t) => t.status === "fail");
    if (failed.length || summary.failed > 0 || base.status === "FAIL") {
      return {
        ok: false,
        status: "FAIL",
        summary: `Vitest: ${summary.failed} failed / ${summary.passed} passed / ${summary.total} total.`,
        structured: {
          discoveredTests: summary.total,
          passedTests: summary.passed,
          failedTests: failed.map((t) => ({
            id: t.id,
            name: t.fullName ?? t.name,
            message: t.failureMessage
          })),
          skippedTests: summary.skipped,
          evidenceFiles: artifactPath ? [artifactPath] : undefined
        },
        diagnostics: {
          failingTest: failed[0]?.fullName ?? failed[0]?.name,
          failingFile: failed[0]?.file,
          assertion: failed[0]?.failureMessage
        },
        evidence: artifactPath ? [artifactPath] : undefined
      };
    }
    return {
      ok: true,
      summary: `Vitest: ${summary.passed} passed / ${summary.total} total.`,
      structured: {
        discoveredTests: summary.total,
        executedTests: executed,
        passedTests: summary.passed,
        skippedTests: summary.skipped,
        zeroTests: false,
        evidenceFiles: artifactPath ? [artifactPath] : undefined
      },
      evidence: artifactPath ? [artifactPath] : undefined
    };
  }
});
