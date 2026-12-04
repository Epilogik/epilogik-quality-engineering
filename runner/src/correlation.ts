import type { CheckResult } from "./types.js";

export type CorrelatedFailure = {
  key: string;
  checkIds: string[];
  summary: string;
};

/**
 * Correlate repeated manifestations of the same underlying test failure across checks.
 * Prefer structured diagnostics; never merge solely on similar free-text.
 */
export function correlateRootCauses(checks: CheckResult[]): CorrelatedFailure[] {
  const map = new Map<string, CorrelatedFailure>();
  for (const c of checks) {
    if (c.status !== "FAIL") continue;
    const testKey =
      c.diagnostics?.failingTest ||
      c.structured?.failedTests?.[0]?.name ||
      c.structured?.failedTests?.[0]?.id;
    if (!testKey) continue;
    const key = `test:${testKey}`;
    const existing = map.get(key);
    if (existing) {
      if (!existing.checkIds.includes(c.id)) existing.checkIds.push(c.id);
    } else {
      map.set(key, {
        key,
        checkIds: [c.id],
        summary: `Underlying failure "${testKey}" observed in check(s).`
      });
    }
  }
  return [...map.values()].filter((c) => c.checkIds.length > 1);
}
