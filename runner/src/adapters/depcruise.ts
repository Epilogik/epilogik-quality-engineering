import { createStructuredAdapter } from "./structured-command.js";
import { parseDepcruiseJson } from "../evidence/depcruise-json.js";

export const depcruiseAdapter = createStructuredAdapter({
  id: "dependency-cruiser",
  description: "dependency-cruiser JSON boundary violations",
  capability: "boundaries",
  artifactKeys: ["qe-results/depcruise.json", "dependency-cruiser-report.json"],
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
          summary: "dependency-cruiser adapter expected JSON report under qe-results/depcruise.json.",
          failureCategory: "malformed_output"
        };
      }
      return { ok: base.status !== "FAIL", summary: "dependency-cruiser without JSON; using exit code." };
    }
    const summary = parseDepcruiseJson(jsonBlob);
    if (summary.malformed) {
      return {
        ok: false,
        status: required ? "BLOCKED" : "FAIL",
        summary: "Malformed dependency-cruiser JSON.",
        failureCategory: "malformed_output"
      };
    }
    if (summary.violations.length || base.status === "FAIL") {
      return {
        ok: false,
        status: "FAIL",
        summary: `Boundary violations: ${summary.violations.length} (modules ${summary.modules}, deps ${summary.dependencies}).`,
        structured: {
          discoveredTests: summary.modules,
          evidenceFiles: artifactPath ? [artifactPath] : undefined,
          diagnosticCodes: Object.fromEntries(summary.violations.map((v) => [v.rule, 1]))
        },
        evidence: artifactPath ? [artifactPath] : undefined
      };
    }
    return {
      ok: true,
      summary: `No boundary violations across ${summary.modules} modules / ${summary.dependencies} dependencies.`,
      structured: {
        discoveredTests: summary.modules,
        evidenceFiles: artifactPath ? [artifactPath] : undefined
      },
      evidence: artifactPath ? [artifactPath] : undefined
    };
  }
});
