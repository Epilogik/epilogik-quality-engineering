import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { SaxesParser } from "saxes";

export type TrxTestResult = {
  id: string;
  name: string;
  outcome: "Passed" | "Failed" | "NotExecuted" | "Other";
  durationMs?: number;
  message?: string;
  stackTrace?: string;
  classname?: string;
};

export type TrxSummary = {
  files: string[];
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  other: number;
  tests: TrxTestResult[];
  stale: boolean;
  malformed: string[];
};

export type TrxRunMetadata = { id?: string; start?: string; finish?: string; outcome?: string; counters?: Record<string, string> };
export function parseTrxXml(xml: string, metadata?: TrxRunMetadata, requireId = Boolean(metadata)): TrxTestResult[] {
  const tests: TrxTestResult[] = [];
  const parser = new SaxesParser({ xmlns: true });
  const path: string[] = [];
  let row: TrxTestResult | undefined;
  let hasResults = false;
  let declaredTotal: string | undefined;
  const append = (text: string) => {
    if (!row) return;
    if (path.at(-1) === "Message") row.message = (row.message ?? "") + text;
    if (path.at(-1) === "StackTrace") row.stackTrace = (row.stackTrace ?? "") + text;
  };
  parser.on("opentag", (tag) => {
    path.push(tag.local);
    if (path[0] !== "TestRun") throw new Error("Expected TRX TestRun");
    const key = path.join("/");
    if (key === "TestRun/Results") hasResults = true;
    const attr = (name: string) => tag.attributes[name]?.value;
    if (metadata) {
      if (key === "TestRun") metadata.id = attr("id");
      if (key === "TestRun/Times") { metadata.start = attr("start"); metadata.finish = attr("finish"); }
      if (key === "TestRun/ResultSummary") metadata.outcome = attr("outcome");
      if (key === "TestRun/ResultSummary/Counters")
        metadata.counters = Object.fromEntries(Object.values(tag.attributes).map(v => [v.local, v.value]));
      if (requireId && key === "TestRun/Results/UnitTestResult" && !attr("testId")) throw Error("Missing TRX test identifier");
    }
    if (key === "TestRun/ResultSummary/Counters") declaredTotal = attr("total");
    if (key !== "TestRun/Results/UnitTestResult") return;
    const name = attr("testName");
    const outcome = attr("outcome");
    if (!name || !outcome) throw new Error("TRX result lacks a test name or outcome");
    row = {
      id: attr("testId") || name,
      name,
      outcome: outcome === "Passed" || outcome === "Failed" || outcome === "NotExecuted" ? outcome : "Other"
    };
    const duration = attr("duration")?.split(":").map(Number);
    if (duration?.length === 3 && duration.every(Number.isFinite))
      row.durationMs = (duration[0]! * 3600 + duration[1]! * 60 + duration[2]!) * 1000;
  });
  parser.on("text", append);
  parser.on("cdata", append);
  parser.on("closetag", () => {
    if (row && path.join("/") === "TestRun/Results/UnitTestResult") {
      tests.push(row);
      row = undefined;
    }
    path.pop();
  });
  parser.write(xml).close();
  if (!hasResults && declaredTotal !== "0") throw new Error("Missing TRX Results");
  if (declaredTotal !== undefined && Number(declaredTotal) !== tests.length)
    throw new Error("TRX total does not match result rows");
  return tests;
}

// A timestamp tolerance alone accepts an unchanged PASS from a just-finished run.
// Snapshot file identity before starting the producer; never delete consumer artifacts.
export async function snapshotTrxDirectory(dir: string): Promise<Map<string, string>> {
  const snapshot = new Map<string, string>();
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return snapshot;
    throw error;
  }
  for (const name of entries.sort()) {
    if (!name.toLowerCase().endsWith(".trx")) continue;
    const path = join(dir, name);
    const s = await stat(path, { bigint: true });
    snapshot.set(path, `${s.dev}:${s.ino}:${s.size}:${s.mtimeNs}:${s.ctimeNs}`);
  }
  return snapshot;
}

export async function loadTrxDirectory(
  dir: string,
  options?: { notBeforeMs?: number; before?: ReadonlyMap<string, string> }
): Promise<TrxSummary> {
  const files: string[] = [];
  const malformed: string[] = [];
  const tests: TrxTestResult[] = [];
  let stale = false;
  try {
    const candidates = await snapshotTrxDirectory(dir);
    for (const [path, identity] of candidates) {
      if (options?.before && options.before.get(path) === identity) continue;
      if (options?.notBeforeMs !== undefined && (await stat(path)).mtimeMs < options.notBeforeMs) continue;
      try {
        const xml = await readFile(path, "utf8");
        const meta: TrxRunMetadata = {};
        const rows = parseTrxXml(xml, meta, false);
        if (meta.start !== undefined || meta.finish !== undefined) {
          const start = Date.parse(meta.start ?? ""), finish = Date.parse(meta.finish ?? "");
          if (!Number.isFinite(start) || !Number.isFinite(finish) || finish < start) throw Error("Invalid TRX run times");
          if (options?.notBeforeMs !== undefined && (start < options.notBeforeMs || finish > Date.now() + 1000)) continue;
        }
        const passed = rows.filter(t => t.outcome === "Passed").length;
        const failed = rows.filter(t => t.outcome === "Failed").length;
        for (const [k,v] of Object.entries({passed, failed})) {
          if (meta.counters?.[k] !== undefined && meta.counters[k] !== String(v)) throw Error("Conflicting TRX counters");
        }
        if (meta.outcome && !["Completed","Passed"].includes(meta.outcome) && passed > 0 && !failed)
          throw Error("Unsuccessful TRX run without a failed test");
        files.push(path);
        tests.push(...rows);
      } catch {
        files.push(path);
        malformed.push(path);
      }
    }
    if (candidates.size && !files.length) {
      stale = true;
      files.push(...candidates.keys()); // reference for diagnosis, never count stale rows
    }
  } catch {
    malformed.push(dir);
  }

  const passed = tests.filter((t) => t.outcome === "Passed").length;
  const failed = tests.filter((t) => t.outcome === "Failed").length;
  const skipped = tests.filter((t) => t.outcome === "NotExecuted").length;
  const other = tests.length - passed - failed - skipped;
  return {
    files,
    total: tests.length,
    passed,
    failed,
    skipped,
    other,
    tests,
    stale,
    malformed
  };
}
