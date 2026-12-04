import { createStructuredAdapter } from "./structured-command.js";
import { parsePlaywrightJson } from "../evidence/playwright-json.js";

export const playwrightStructuredAdapter = createStructuredAdapter({
  id: "playwright",
  description: "Playwright JSON reporter with flaky/retry visibility",
  capability: "e2e",
  requireCurrentOutput: true,
  artifactKeys: [
    "qe-results/playwright.json",
    "test-results/results.json",
    "playwright-report/results.json"
  ],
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
            "Playwright adapter expected JSON results. Configure reporter with outputFile under qe-results/playwright.json.",
          failureCategory: "malformed_output"
        };
      }
      if (/browser.*not.*install|Executable doesn't exist|browserType\.launch/i.test(combinedText)) {
        return {
          ok: false,
          status: required ? "BLOCKED" : "SKIPPED",
          summary: "Playwright browser prerequisite missing.",
          failureCategory: "prerequisite"
        };
      }
      return { ok: base.status !== "FAIL", summary: "Playwright ran without structured JSON; using exit code only." };
    }

    const summary = parsePlaywrightJson(jsonBlob);
    if (summary.malformed) {
      return {
        ok: false,
        status: required ? "BLOCKED" : "FAIL",
        summary: "Malformed Playwright JSON evidence.",
        failureCategory: "malformed_output"
      };
    }
    const executed = summary.passed + summary.failed + summary.flaky;
    if (summary.total === 0 || executed === 0) {
      return {
        ok: false,
        status: "FAIL",
        summary: `Playwright recorded zero completed tests (${summary.total} discovered, ${summary.skipped} skipped).`,
        structured: { zeroTests: summary.total === 0, discoveredTests: summary.total, executedTests: 0, skippedTests: summary.skipped },
        failureCategory: "malformed_output"
      };
    }
    const failed = summary.tests.filter((t) => t.status === "failed" || t.status === "timedOut");
    const flaky = summary.tests.filter((t) => t.status === "flaky");
    if (failed.length || summary.failed > 0 || base.status === "FAIL") {
      return {
        ok: false,
        status: "FAIL",
        summary: `Playwright: ${summary.failed} failed, ${summary.flaky} flaky, ${summary.passed} passed / ${summary.total}. Failed attempts remain visible.`,
        structured: {
          discoveredTests: summary.total,
          passedTests: summary.passed,
          failedTests: failed.map((t) => ({
            id: t.id,
            name: `${t.projectName ?? ""}:${t.title}`,
            message: t.error
          })),
          evidenceFiles: artifactPath ? [artifactPath] : undefined
        },
        diagnostics: {
          failingTest: failed[0]?.title,
          assertion: failed[0]?.error
        },
        evidence: artifactPath ? [artifactPath] : undefined
      };
    }
    return {
      ok: true,
      summary: `Playwright: ${summary.passed} passed / ${summary.total} total${flaky.length ? `; ${flaky.length} flaky (retried)` : ""}.`,
      structured: {
        discoveredTests: summary.total,
        executedTests: executed,
        passedTests: summary.passed,
        skippedTests: summary.skipped,
        evidenceFiles: artifactPath ? [artifactPath] : undefined
      },
      evidence: artifactPath ? [artifactPath] : undefined
    };
  }
});
