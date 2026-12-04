import { createStructuredAdapter } from "./structured-command.js";
import { validateOpenApiDocument } from "../evidence/openapi.js";

export const openApiAdapter = createStructuredAdapter({
  id: "openapi",
  description: "OpenAPI document validation from command output or artifact",
  capability: "contracts",
  artifactKeys: [
    "qe-results/openapi.json",
    "openapi.json",
    "swagger.json",
    "docs/openapi.json"
  ],
  validate: ({ base, artifactText, artifactPath, required }) => {
    if (!artifactText?.trim()) {
      if (base.status === "PASS" && required) {
        return {
          ok: false,
          status: "BLOCKED",
          summary:
            "OpenAPI adapter expected a JSON document under qe-results/openapi.json (or known paths). Missing structured evidence.",
          failureCategory: "malformed_output"
        };
      }
      return {
        ok: base.status !== "FAIL",
        summary: "OpenAPI check ran without a discoverable document artifact."
      };
    }

    const summary = validateOpenApiDocument(artifactText);
    if (!summary.validJson) {
      return {
        ok: false,
        status: required ? "BLOCKED" : "FAIL",
        summary: "OpenAPI document is not valid JSON.",
        failureCategory: "malformed_output",
        evidence: artifactPath ? [artifactPath] : undefined
      };
    }
    if (summary.issues.length) {
      return {
        ok: false,
        status: "FAIL",
        summary: `OpenAPI validation issues: ${summary.issues.join("; ")}`,
        structured: {
          openapiVersion: summary.openapiVersion,
          pathCount: summary.pathCount,
          operationCount: summary.operationCount,
          missingOperationIds: summary.missingOperationIds,
          issues: summary.issues
        },
        evidence: artifactPath ? [artifactPath] : undefined
      };
    }
    return {
      ok: true,
      summary: `OpenAPI ${summary.openapiVersion}: ${summary.operationCount} operations across ${summary.pathCount} paths.`,
      structured: {
        openapiVersion: summary.openapiVersion,
        title: summary.title,
        pathCount: summary.pathCount,
        operationCount: summary.operationCount,
        missingOperationIds: summary.missingOperationIds
      },
      evidence: artifactPath ? [artifactPath] : undefined
    };
  }
});
