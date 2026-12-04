import { createStructuredAdapter } from "./structured-command.js";
import { parseEslintJson } from "../evidence/eslint-json.js";

export const eslintAdapter = createStructuredAdapter({
  id: "eslint",
  description: "ESLint structured JSON evidence",
  capability: "lint",
  artifactKeys: ["qe-results/eslint.json", "eslint-report.json"],
  validate: ({ base, combinedText, artifactText, artifactPath, required }) => {
    const jsonBlob =
      artifactText ??
      (() => {
        const start = combinedText.indexOf("[");
        const end = combinedText.lastIndexOf("]");
        if (start >= 0 && end > start) return combinedText.slice(start, end + 1);
        return "";
      })();

    if (!jsonBlob.trim()) {
      if (base.status === "PASS" && required) {
        return {
          ok: false,
          status: "BLOCKED",
          summary:
            "ESLint adapter expected JSON report (qe-results/eslint.json or --format json stdout). Missing structured evidence.",
          failureCategory: "malformed_output"
        };
      }
      return { ok: base.status !== "FAIL", summary: "ESLint ran without structured JSON; using exit code only." };
    }

    const summary = parseEslintJson(jsonBlob);
    if (summary.malformed) {
      return {
        ok: false,
        status: required ? "BLOCKED" : "FAIL",
        summary: "Malformed ESLint JSON evidence.",
        failureCategory: "malformed_output",
        evidence: artifactPath ? [artifactPath] : undefined
      };
    }
    if (summary.errorCount > 0 || summary.fatalErrorCount > 0 || base.status === "FAIL") {
      return {
        ok: false,
        status: "FAIL",
        summary: `ESLint: ${summary.errorCount} error(s), ${summary.warningCount} warning(s), ${summary.files} file(s).`,
        structured: {
          errorCount: summary.errorCount,
          warningCount: summary.warningCount,
          evidenceFiles: artifactPath ? [artifactPath] : undefined
        },
        diagnostics: {
          failingFile: summary.messages[0]?.filePath,
          assertion: summary.messages[0]?.message
        },
        evidence: artifactPath ? [artifactPath] : undefined
      };
    }
    return {
      ok: true,
      summary: `ESLint clean: ${summary.files} file(s), ${summary.warningCount} warning(s).`,
      structured: {
        errorCount: 0,
        warningCount: summary.warningCount,
        evidenceFiles: artifactPath ? [artifactPath] : undefined
      },
      evidence: artifactPath ? [artifactPath] : undefined
    };
  }
});
