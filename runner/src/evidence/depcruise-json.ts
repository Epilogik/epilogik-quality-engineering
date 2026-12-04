export type DepcruiseSummary = {
  modules: number;
  dependencies: number;
  violations: Array<{ from: string; to: string; rule: string; severity?: string }>;
  circular: number;
  malformed: boolean;
};

export function parseDepcruiseJson(raw: string): DepcruiseSummary {
  try {
    const data = JSON.parse(raw) as {
      modules?: unknown[];
      summary?: {
        totalCruised?: number;
        totalDependenciesCruised?: number;
        error?: number;
        warn?: number;
        info?: number;
        violations?: Array<{ from?: string; to?: string; rule?: { name?: string; severity?: string } }>;
      };
      violations?: Array<{ from?: string; to?: string; rule?: { name?: string; severity?: string } }>;
    };
    const violSrc = data.summary?.violations ?? data.violations ?? [];
    const violations = violSrc.map((v) => ({
      from: String(v.from ?? ""),
      to: String(v.to ?? ""),
      rule: String(v.rule?.name ?? "unknown"),
      severity: v.rule?.severity
    }));
    return {
      modules: Number(data.summary?.totalCruised ?? data.modules?.length ?? 0),
      dependencies: Number(data.summary?.totalDependenciesCruised ?? 0),
      violations,
      circular: violations.filter((v) => /circular/i.test(v.rule)).length,
      malformed: false
    };
  } catch {
    return { modules: 0, dependencies: 0, violations: [], circular: 0, malformed: true };
  }
}
