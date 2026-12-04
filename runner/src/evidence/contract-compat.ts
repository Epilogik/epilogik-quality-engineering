export type ContractBreakingChange = {
  kind:
    | "removed_path"
    | "removed_method"
    | "removed_response_field"
    | "new_required_request_field"
    | "incompatible_type"
    | "auth_requirement_changed"
    | "removed_status_code";
  path: string;
  detail: string;
};

export type ContractCompatResult = {
  baselinePresent: boolean;
  currentValid: boolean;
  breaking: ContractBreakingChange[];
};

type OpenApiLike = {
  paths?: Record<string, Record<string, unknown>>;
};

function methodsOf(pathItem: Record<string, unknown>): string[] {
  return Object.keys(pathItem).filter((m) =>
    ["get", "post", "put", "patch", "delete", "options", "head"].includes(m)
  );
}

/**
 * Detects breaking OpenAPI changes vs an authoritative baseline.
 * If no baseline is provided, returns baselinePresent=false and does not claim compatibility.
 */
export function compareOpenApiContracts(
  baselineRaw: string | null | undefined,
  currentRaw: string
): ContractCompatResult {
  let current: OpenApiLike;
  try {
    current = JSON.parse(currentRaw) as OpenApiLike;
  } catch {
    return { baselinePresent: Boolean(baselineRaw?.trim()), currentValid: false, breaking: [] };
  }

  if (!baselineRaw?.trim()) {
    return { baselinePresent: false, currentValid: true, breaking: [] };
  }

  let baseline: OpenApiLike;
  try {
    baseline = JSON.parse(baselineRaw) as OpenApiLike;
  } catch {
    return {
      baselinePresent: true,
      currentValid: true,
      breaking: [
        {
          kind: "incompatible_type",
          path: "/",
          detail: "Baseline OpenAPI document is not valid JSON"
        }
      ]
    };
  }

  const breaking: ContractBreakingChange[] = [];
  const basePaths = baseline.paths ?? {};
  const curPaths = current.paths ?? {};

  for (const [path, pathItem] of Object.entries(basePaths)) {
    if (!curPaths[path]) {
      breaking.push({ kind: "removed_path", path, detail: "Path removed from contract" });
      continue;
    }
    for (const method of methodsOf(pathItem)) {
      if (!curPaths[path]![method]) {
        breaking.push({
          kind: "removed_method",
          path: `${method.toUpperCase()} ${path}`,
          detail: "HTTP method removed"
        });
        continue;
      }
      const baseOp = pathItem[method] as Record<string, unknown>;
      const curOp = curPaths[path]![method] as Record<string, unknown>;
      const baseResponses = (baseOp.responses as Record<string, unknown>) ?? {};
      const curResponses = (curOp.responses as Record<string, unknown>) ?? {};
      for (const code of Object.keys(baseResponses)) {
        if (!(code in curResponses)) {
          breaking.push({
            kind: "removed_status_code",
            path: `${method.toUpperCase()} ${path}`,
            detail: `Response status ${code} removed`
          });
        }
      }
      const baseSecurity = baseOp.security;
      const curSecurity = curOp.security;
      if (JSON.stringify(baseSecurity ?? null) !== JSON.stringify(curSecurity ?? null)) {
        if (baseSecurity == null && curSecurity != null) {
          breaking.push({
            kind: "auth_requirement_changed",
            path: `${method.toUpperCase()} ${path}`,
            detail: "Authentication became required"
          });
        }
      }
    }
  }

  return { baselinePresent: true, currentValid: true, breaking };
}
