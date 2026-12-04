import type { ReliabilityScenario } from "../types.js";
import { parseTrxXml, type TrxRunMetadata } from "./trx.js";

export function classifyReliability(xml: string, declared: ReliabilityScenario[], started: number, finished: number) {
  const metadata: TrxRunMetadata = {};
  const tests = parseTrxXml(xml, metadata);
  const start = Date.parse(metadata.start ?? ""), end = Date.parse(metadata.finish ?? "");
  if (!metadata.id || !Number.isFinite(start) || !Number.isFinite(end) || start < started - 1000 || end < start || end > finished + 1000)
    throw Error("Missing or stale TRX execution identity/times");
  if (!["Completed", "Passed", "Failed"].includes(metadata.outcome ?? "")) throw Error("Incomplete TRX result summary");
  const ids = tests.map(t => t.id);
  if (new Set(ids).size !== ids.length) throw Error("Duplicate TRX test identifier");
  const passed = tests.filter(t => t.outcome === "Passed").length;
  const failed = tests.filter(t => t.outcome === "Failed").length;
  for (const [k,v] of Object.entries({ total: tests.length, executed: passed + failed, passed, failed })) {
    if (metadata.counters?.[k] !== String(v)) throw Error(`Inconsistent TRX ${k} count`);
  }
  if (!declared.length || !tests.length) throw Error("Empty reliability suite");
  if (new Set(declared.map(s => s.id)).size !== declared.length || new Set(declared.map(s => s.test)).size !== declared.length)
    throw Error("Duplicate scenario or test mapping");
  const scenarios = declared.map(s => {
    const matches = tests.filter(t => t.name === s.test);
    if (matches.length !== 1) throw Error(`Expected exactly one result for ${s.test}; found ${matches.length}`);
    const test = matches[0]!;
    return { ...s, testId: test.id, observed: test.message || `VSTest: ${test.outcome}`, outcome: test.outcome };
  });
  return { scenarios, nativeRunId: metadata.id, uniqueScenarioTests: scenarios.length,
    passed, failed, skipped: tests.length - passed - failed, discovered: tests.length,
    failedRun: metadata.outcome === "Failed" || failed > 0,
    unexecuted: scenarios.some(s => s.outcome !== "Passed" && s.outcome !== "Failed") };
}
