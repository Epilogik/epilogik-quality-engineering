import { createStructuredAdapter } from "./structured-command.js";
import { evaluateSecurityPolicy, parseNpmAuditJson } from "../evidence/security-audit.js";

export const npmAuditAdapter = createStructuredAdapter({
  id: "npm-audit",
  description: "npm audit JSON security findings with severity policy",
  capability: "security",
  requireCurrentOutput: true,
  artifactKeys: ["qe-results/npm-audit.json", "npm-audit.json"],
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
      if (required) {
        return {
          ok: false,
          status: "BLOCKED",
          summary: "npm-audit adapter expected JSON output. A failed/missing scan is not a clean security result.",
          failureCategory: "malformed_output"
        };
      }
      return { ok: false, status: "SKIPPED", summary: "No npm audit JSON." };
    }
    const summary = parseNpmAuditJson(jsonBlob);
    if (summary.malformed) {
      return {
        ok: false,
        status: required ? "BLOCKED" : "FAIL",
        summary: "Malformed npm audit JSON — not treated as clean.",
        failureCategory: "malformed_output"
      };
    }
    // Never treat scanner crash (nonzero without parseable findings meta) as clean if required
    const policy = evaluateSecurityPolicy(summary, { failOn: ["critical", "high"] });
    if (!policy.ok) {
      return {
        ok: false,
        status: "FAIL",
        summary: `Security policy failed: ${policy.reason} (critical=${summary.critical}, high=${summary.high}). Findings redacted from detailed listing.`,
        structured: {
          errorCount: summary.critical + summary.high,
          warningCount: summary.moderate + summary.low,
          evidenceFiles: artifactPath ? [artifactPath] : undefined
        },
        evidence: artifactPath ? [artifactPath] : undefined
      };
    }
    if (base.status === "FAIL" && summary.critical + summary.high + summary.moderate + summary.low === 0) {
      return {
        ok: false,
        status: required ? "BLOCKED" : "FAIL",
        summary: "npm audit exited nonzero without parseable vulnerability metadata — incomplete scan.",
        failureCategory: "malformed_output"
      };
    }
    return {
      ok: true,
      summary: `npm audit within policy (critical=${summary.critical}, high=${summary.high}, moderate=${summary.moderate}, low=${summary.low}).`,
      structured: {
        warningCount: summary.moderate + summary.low,
        errorCount: 0,
        evidenceFiles: artifactPath ? [artifactPath] : undefined
      },
      evidence: artifactPath ? [artifactPath] : undefined
    };
  }
});
