import { existsSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { SaxesParser } from "saxes";
import type { CoverageInput, CoverageMetric, CoveragePolicy, Scope } from "../types.js";

const keys: CoverageMetric[] = ["lines", "branches", "functions", "statements"];
type Count = { covered: number; total: number; percent: number | null };
export type Metrics = Record<CoverageMetric, Count | null>;
export type FileMetrics = { file: string; metrics: Metrics };
const unavailable = (): Metrics => ({ lines: null, branches: null, functions: null, statements: null });
function count(covered: number, total: number): Count {
  if (!Number.isSafeInteger(covered) || !Number.isSafeInteger(total) || covered < 0 || total < covered)
    throw Error(`Invalid coverage counts ${covered}/${total}`);
  return { covered, total, percent: total ? 100 * covered / total : null };
}
function integer(text: string | undefined) {
  if (!text || !/^\d+$/.test(text) || !Number.isSafeInteger(Number(text))) throw Error(`Invalid coverage integer: ${text}`);
  return Number(text);
}
function aggregate(rows: Metrics[]): Metrics {
  if (!rows.length) throw Error("No measured sources");
  const out = unavailable();
  for (const k of keys) {
    const values = rows.map(r => r[k]);
    if (values.every((v): v is Count => v !== null)) out[k] = count(
      values.reduce((n, v) => n + v.covered, 0), values.reduce((n, v) => n + v.total, 0));
  }
  return out;
}

function sourcePath(root: string, base: string, name: string, declaredRoot: boolean) {
  if (!name?.trim()) throw Error("Missing coverage source identity");
  const resolvedBase = resolve(root, base), fromBase = resolve(resolvedBase, name);
  // coverage.py may emit project-relative filenames even when measuring a narrower source root.
  const fromRoot = resolve(root, name);
  const candidates = [fromBase];
  if (!isAbsolute(name) && fromRoot !== fromBase && fromRoot.startsWith(`${resolvedBase}/`) && existsSync(fromRoot))
    candidates.push(fromRoot);
  const matches = [...new Set(candidates.filter(existsSync).map(p => realpathSync(p)))];
  if (matches.length !== 1) throw Error(`Missing or ambiguous source file: ${name}`);
  const path = matches[0]!;
  const rel = relative(realpathSync(root), path);
  if (!rel || isAbsolute(rel) || rel.startsWith("../") || rel === "..") throw Error(`Source outside consumer: ${name}`);
  if (declaredRoot) {
    const within = relative(realpathSync(resolvedBase), path);
    if (!within || within === ".." || within.startsWith("../") || isAbsolute(within))
      throw Error(`Source outside declared source_root: ${name}`);
  }
  if (!statSync(path).isFile()) throw Error(`Not a source file: ${name}`);
  return rel;
}

export function readCoverage(input: CoverageInput, text: string, root: string, execution?: { start: number; end: number }): FileMetrics[] {
  if (input.format === "istanbul-summary") {
    const json = JSON.parse(text);
    const rows = Object.entries(json).filter(([id]) => id !== "total").map(([name, value]) => {
      const rec = value as Record<CoverageMetric, Count>;
      const metrics = unavailable();
      for (const k of keys) {
        const v = rec[k];
        if (v !== undefined) metrics[k] = count(v.covered, v.total);
      }
      if (!metrics.lines) throw Error(`Missing line counts for ${name}`);
      return { file: sourcePath(root, input.source_root ?? ".", name, !!input.source_root), metrics };
    });
    const sums = aggregate(rows.map(r => r.metrics));
    for (const k of keys) {
      const total = json.total?.[k];
      if ((sums[k] || total) && (!total || total.covered !== sums[k]?.covered || total.total !== sums[k]?.total))
        throw Error(`Inconsistent Istanbul ${k} totals`);
    }
    return rows;
  }
  if (input.format !== "cobertura") throw Error(`Unsupported coverage format: ${input.format}`);
  const stack: string[] = [], sources: string[] = [];
  let source = "", file = "", header: Record<string, string> | undefined;
  const locations = new Map<string, Map<number, { hit: boolean; branches: Count | null }>>();
  const parser = new SaxesParser();
  parser.on("doctype", () => { throw Error("DTD is not accepted in coverage evidence"); });
  parser.on("opentag", tag => {
    stack.push(tag.name);
    const path = stack.join("/");
    const a = tag.attributes;
    if (stack.length === 1) {
      if (tag.name !== "coverage") throw Error("Expected Cobertura coverage root");
      header = a;
    }
    if (path === "coverage/sources/source") source = "";
    if (path === "coverage/packages/package/classes/class") {
      file = a.filename ?? "";
      if (!file) throw Error("Cobertura class missing filename");
      if (!locations.has(file)) locations.set(file, new Map());
    }
    if (path === "coverage/packages/package/classes/class/lines/line") {
      const line = integer(a.number), hit = integer(a.hits) > 0;
      if (line <= 0) throw Error("Invalid source line");
      let branches: Count | null = null;
      if (a.branch === "true" || a.branch === "True") {
        const pair = /\((\d+)\/(\d+)\)\s*$/.exec(a["condition-coverage"] ?? "");
        if (!pair) throw Error("Missing Cobertura branch counts");
        branches = count(integer(pair[1]), integer(pair[2]));
      }
      const seen = locations.get(file)!, prior = seen.get(line);
      if (prior && JSON.stringify(prior.branches) !== JSON.stringify(branches))
        throw Error(`Ambiguous branch instrumentation: ${file}:${line}`);
      seen.set(line, { hit: hit || Boolean(prior?.hit), branches });
    }
  });
  parser.on("text", value => { if (stack.join("/") === "coverage/sources/source") source += value; });
  parser.on("closetag", () => {
    if (stack.join("/") === "coverage/sources/source" && source.trim()) sources.push(source.trim());
    stack.pop();
  });
  parser.write(text).close();
  if (!header) throw Error("Missing coverage root");
  if (execution && header.timestamp !== undefined) {
    // Coverlet emits Unix seconds; coverage.py emits Unix milliseconds.
    const raw = integer(header.timestamp);
    const time = raw < 1e11 ? raw * 1000 : raw;
    if (time < execution.start - 1000 || time > execution.end + 1000) throw Error("Stale Cobertura producer timestamp");
  }
  if (!input.source_root && sources.length > 1) throw Error("Ambiguous Cobertura source roots; configure source_root");
  const hasBranches = header["branches-valid"] !== undefined;
  const rows = [...locations].map(([name, locations]) => {
    const vals = [...locations.values()], metrics = unavailable();
    metrics.lines = count(vals.filter(v => v.hit).length, vals.length);
    if (hasBranches) metrics.branches = count(vals.reduce((n,v) => n + (v.branches?.covered ?? 0), 0),
      vals.reduce((n,v) => n + (v.branches?.total ?? 0), 0));
    return { file: sourcePath(root, input.source_root ?? sources[0] ?? ".", name, !!input.source_root), metrics };
  });
  const sums = aggregate(rows.map(r => r.metrics));
  for (const metric of ["lines", "branches"] as const) {
    if (metric === "branches" && !hasBranches) continue;
    if (integer(header[`${metric}-valid`]) !== sums[metric]?.total ||
        integer(header[`${metric}-covered`]) !== sums[metric]?.covered) throw Error(`Incomplete or incompatible Cobertura ${metric} totals`);
  }
  return rows;
}

export type MeasuredInput = { input: CoverageInput; files: FileMetrics[]; identity: { path: string; sha256: string; bytes: number } };
export function normalizeCoverage(inputs: MeasuredInput[], policies: CoveragePolicy[], scope: Scope, profile: string) {
  const seen = new Set<string>();
  const summarize = (items: MeasuredInput[]) => aggregate(items.flatMap(i => i.files.map(f => f.metrics)));
  for (const i of inputs) {
    if (!summarize([i]).lines?.total) throw Error(`Zero instrumented lines: ${i.input.project}`);
    for (const f of i.files) {
      // Summary counts cannot union partially overlapping hits. Reject instead of inflating totals.
      if (seen.has(f.file)) throw Error(`Overlapping coverage source: ${f.file}`);
      seen.add(f.file);
    }
  }
  const groups = (key: "project" | "workspace") => [...new Set(inputs.map(i => i.input[key]))]
    .map(name => ({ name, metrics: summarize(inputs.filter(i => i.input[key] === name)) }));
  const applied = policies.filter(p => (!p.profile || p.profile === profile) && (!p.scope || p.scope === scope))
    .map(p => {
      const items = inputs.filter(({input}) => (!p.project || p.project === input.project) &&
        (!p.workspace || p.workspace === input.workspace) && (!p.criticality || p.criticality === input.criticality));
      if (!items.length) throw Error("Active coverage policy matches no declared inputs");
      if (new Set(items.map(i => i.input.format)).size > 1) throw Error("Incompatible cross-format policy aggregation");
      const measured = summarize(items)[p.metric];
      if (!measured || measured.percent === null) throw Error(`Required coverage metric unavailable: ${p.metric}`);
      return { ...p, measured, passed: measured.percent >= p.minimum };
    });
  if (new Set(inputs.map(i => i.input.format)).size > 1) throw Error("Incompatible coverage formats; use a common producer format");
  return { metrics: summarize(inputs), projects: groups("project"), workspaces: groups("workspace"),
    artifacts: inputs.map(i => ({ ...i.input, ...i.identity, sources: i.files.length })),
    sourceCount: seen.size, policies: applied, thresholdCertified: applied.length > 0 && applied.every(p => p.passed) };
}
