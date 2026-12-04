/**
 * Unique-test accounting across checks that may share TRX/evidence intentionally.
 * Overlaps without shared_evidence_with inflate unique totals and must be reported.
 */

export type TestIdentity = { checkId: string; testKey: string };

export type UniqueTestAggregation = {
  rawCount: number;
  uniqueCount: number;
  intentionalShared: number;
  unintendedOverlaps: Array<{ testKey: string; checks: string[] }>;
};

export function aggregateUniqueTests(
  entries: TestIdentity[],
  sharedEvidence: Record<string, string[] | undefined>
): UniqueTestAggregation {
  const byKey = new Map<string, Set<string>>();
  for (const e of entries) {
    const set = byKey.get(e.testKey) ?? new Set<string>();
    set.add(e.checkId);
    byKey.set(e.testKey, set);
  }

  let intentionalShared = 0;
  const unintendedOverlaps: Array<{ testKey: string; checks: string[] }> = [];

  for (const [testKey, checks] of byKey) {
    if (checks.size <= 1) continue;
    const list = [...checks].sort();
    const intentional = list.every((id) => {
      const peers = new Set([...(sharedEvidence[id] ?? []), id]);
      return list.every((other) => peers.has(other) || (sharedEvidence[other] ?? []).includes(id));
    });
    if (intentional) intentionalShared += 1;
    else unintendedOverlaps.push({ testKey, checks: list });
  }

  return {
    rawCount: entries.length,
    uniqueCount: byKey.size,
    intentionalShared,
    unintendedOverlaps
  };
}
