export type OpenApiSummary = {
  validJson: boolean;
  openapiVersion?: string;
  title?: string;
  pathCount: number;
  operationCount: number;
  missingOperationIds: number;
  issues: string[];
};

export function validateOpenApiDocument(raw: string): OpenApiSummary {
  const issues: string[] = [];
  try {
    const doc = JSON.parse(raw) as Record<string, unknown>;
    const version = String(doc.openapi ?? doc.swagger ?? "");
    if (!version) issues.push("Missing openapi/swagger version field");
    const info = (doc.info as Record<string, unknown> | undefined) ?? {};
    if (!info.title) issues.push("Missing info.title");
    const paths = (doc.paths as Record<string, Record<string, unknown>> | undefined) ?? {};
    let operationCount = 0;
    let missingOperationIds = 0;
    for (const [, pathItem] of Object.entries(paths)) {
      for (const [method, op] of Object.entries(pathItem)) {
        if (!["get", "post", "put", "patch", "delete", "options", "head"].includes(method)) continue;
        operationCount++;
        const operation = op as Record<string, unknown>;
        if (!operation.operationId) missingOperationIds++;
      }
    }
    if (Object.keys(paths).length === 0) issues.push("No paths defined");
    return {
      validJson: true,
      openapiVersion: version || undefined,
      title: info.title ? String(info.title) : undefined,
      pathCount: Object.keys(paths).length,
      operationCount,
      missingOperationIds,
      issues
    };
  } catch {
    return {
      validJson: false,
      pathCount: 0,
      operationCount: 0,
      missingOperationIds: 0,
      issues: ["Document is not valid JSON"]
    };
  }
}
