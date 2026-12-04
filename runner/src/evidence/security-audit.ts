export type SecurityFinding = {
  id: string;
  severity: string;
  package?: string;
  title?: string;
};

export type SecuritySummary = {
  scanner: string;
  findings: SecurityFinding[];
  critical: number;
  high: number;
  moderate: number;
  low: number;
  malformed: boolean;
};

/** Parse `npm audit --json` (npm 7+). */
export function parseNpmAuditJson(raw: string): SecuritySummary {
  try {
    const data = JSON.parse(raw) as {
      vulnerabilities?: Record<string, { severity?: string; via?: unknown; name?: string }>;
      metadata?: { vulnerabilities?: Record<string, number> };
    };
    const meta = data?.metadata?.vulnerabilities;
    if (!data || (!data.vulnerabilities && !meta) ||
      (data.vulnerabilities !== undefined && (typeof data.vulnerabilities !== "object" || Array.isArray(data.vulnerabilities))) ||
      (meta !== undefined && (typeof meta !== "object" || Array.isArray(meta) || !Object.keys(meta).length ||
        Object.values(meta).some(n => !Number.isSafeInteger(n) || n < 0)))) throw Error("Incomplete npm audit report");
    const findings: SecurityFinding[] = [];
    for (const [name, v] of Object.entries(data.vulnerabilities ?? {})) {
      findings.push({
        id: name,
        severity: String(v.severity ?? "unknown"),
        package: name,
        title: typeof v.via === "string" ? v.via : undefined
      });
    }
    for (const level of ["critical", "high", "moderate", "low"])
      if (meta?.[level] !== undefined && meta[level]! < findings.filter(f => f.severity === level).length)
        throw Error("npm audit summary understates findings");
    return {
      scanner: "npm-audit",
      findings,
      critical: Number(meta?.critical ?? findings.filter((f) => f.severity === "critical").length),
      high: Number(meta?.high ?? findings.filter((f) => f.severity === "high").length),
      moderate: Number(meta?.moderate ?? findings.filter((f) => f.severity === "moderate").length),
      low: Number(meta?.low ?? findings.filter((f) => f.severity === "low").length),
      malformed: false
    };
  } catch {
    return {
      scanner: "npm-audit",
      findings: [],
      critical: 0,
      high: 0,
      moderate: 0,
      low: 0,
      malformed: true
    };
  }
}

export type SecurityPolicy = {
  failOn: Array<"critical" | "high" | "moderate" | "low">;
};

export function evaluateSecurityPolicy(
  summary: SecuritySummary,
  policy: SecurityPolicy = { failOn: ["critical", "high"] }
): { ok: boolean; reason: string } {
  for (const level of policy.failOn) {
    const n = summary[level];
    if (n > 0) return { ok: false, reason: `${n} ${level} finding(s) exceed policy` };
  }
  return { ok: true, reason: "No findings exceed configured severity policy" };
}
