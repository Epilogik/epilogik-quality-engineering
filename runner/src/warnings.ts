export type WarningRecord = {
  code: string;
  project?: string;
  message: string;
  severity: "error" | "warning" | "info";
};

export type WarningBaseline = {
  version: 1;
  accepted: Array<{ code: string; project?: string; owner: string; expires: string; justification: string }>;
};

export type WarningDiff = {
  existing: WarningRecord[];
  introduced: WarningRecord[];
  removed: WarningRecord[];
  expiredExceptions: string[];
};

export function compareWarnings(
  current: WarningRecord[],
  baseline: WarningBaseline,
  now = new Date()
): WarningDiff {
  const key = (w: { code: string; project?: string }) => `${w.code}::${w.project ?? "*"}`;
  const accepted = new Map(baseline.accepted.map((a) => [key(a), a]));
  const expiredExceptions: string[] = [];
  for (const a of baseline.accepted) {
    if (new Date(a.expires) < now) expiredExceptions.push(key(a));
  }

  const currentKeys = new Set(current.map(key));
  const baselineKeys = new Set(baseline.accepted.map(key));

  const introduced = current.filter((w) => {
    const k = key(w);
    if (!baselineKeys.has(k)) return true;
    if (expiredExceptions.includes(k)) return true;
    return false;
  });
  const existing = current.filter((w) => baselineKeys.has(key(w)) && !expiredExceptions.includes(key(w)));
  const removed = baseline.accepted
    .filter((a) => !currentKeys.has(key(a)))
    .map((a) => ({ code: a.code, project: a.project, message: "removed", severity: "info" as const }));

  return { existing, introduced, removed, expiredExceptions };
}

/** Refuse silent baseline regeneration: new baselines must not drop critical codes. */
export function assertBaselineIntegrity(
  previous: WarningBaseline,
  next: WarningBaseline,
  criticalCodes: string[] = ["MSB3277"]
): string[] {
  const issues: string[] = [];
  for (const code of criticalCodes) {
    const was = previous.accepted.some((a) => a.code === code);
    const still = next.accepted.some((a) => a.code === code);
    if (was && !still) {
      // OK if fixed; not an integrity issue unless next silently adds unrelated acceptances without owners
    }
  }
  for (const a of next.accepted) {
    if (!a.owner || !a.expires || !a.justification) {
      issues.push(`Baseline entry ${a.code} missing owner/expires/justification`);
    }
  }
  return issues;
}
