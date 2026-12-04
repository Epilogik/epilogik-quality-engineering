import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { genericCommandAdapter } from "./generic.js";
import type { Adapter, AdapterContext } from "./types.js";
import {
  assertBaselineIntegrity,
  compareWarnings,
  type WarningBaseline,
  type WarningRecord
} from "../warnings.js";
import { parseDotnetBuildLog } from "../evidence/build-log.js";

function extractWarnings(text: string): WarningRecord[] {
  const records: WarningRecord[] = [];
  const seen = new Set<string>();
  const re = /(?:^|\n)\s*(?:.*?)(warning\s+([A-Z]{2,}\d+))\s*:\s*(.+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const code = m[2]!.toUpperCase();
    const message = m[3]!.trim();
    const key = `${code}::${message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    records.push({ code, message, severity: "warning" });
  }
  const build = parseDotnetBuildLog(text);
  for (const code of ["MSB3277", "NU1510"]) {
    if (code === "MSB3277" && build.msb3277 && !records.some((r) => r.code === code)) {
      records.push({ code, message: "assembly version conflict", severity: "warning" });
    }
    if (code === "NU1510" && build.nu1510 && !records.some((r) => r.code === code)) {
      records.push({ code, message: "package pruning advisory", severity: "warning" });
    }
  }
  return records;
}

export const warningBaselineAdapter: Adapter = {
  id: "warning-baseline",
  description: "Compare build/lint diagnostics against an owned warning baseline",
  async run(ctx: AdapterContext) {
    const base = await genericCommandAdapter.run(ctx);
    if (base.status === "BLOCKED" || base.status === "SKIPPED" || base.status === "NOT_APPLICABLE") {
      return { ...base, adapter: "warning-baseline", semanticCapability: "lint" };
    }

    let logText = base.excerpt ?? "";
    if (base.logPath) {
      try {
        logText = await readFile(base.logPath, "utf8");
      } catch {
        /* ignore */
      }
    }
    const current = extractWarnings(logText);
    const baselinePath = resolve(ctx.projectRoot, "qe-results/warning-baseline.json");
    let baseline: WarningBaseline = { version: 1, accepted: [] };
    let baselinePresent = false;
    try {
      baseline = JSON.parse(await readFile(baselinePath, "utf8")) as WarningBaseline;
      baselinePresent = true;
    } catch {
      /* empty baseline */
    }

    const integrity = assertBaselineIntegrity({ version: 1, accepted: [] }, baseline);
    if (integrity.length) {
      return {
        ...base,
        adapter: "warning-baseline",
        status: "BLOCKED",
        summary: `Warning baseline integrity failed: ${integrity.join("; ")}`,
        failureCategory: "malformed_output",
        evidence: baselinePresent ? [baselinePath] : undefined
      };
    }

    const diff = compareWarnings(current, baseline);
    if (diff.expiredExceptions.length) {
      return {
        ...base,
        adapter: "warning-baseline",
        status: "FAIL",
        summary: `Expired warning exceptions: ${diff.expiredExceptions.join(", ")}`,
        structured: {
          introduced: diff.introduced,
          expiredExceptions: diff.expiredExceptions,
          warningCount: current.length
        }
      };
    }
    if (diff.introduced.length) {
      return {
        ...base,
        adapter: "warning-baseline",
        status: "FAIL",
        summary: `New warnings not in baseline: ${diff.introduced
          .slice(0, 5)
          .map((w) => w.code)
          .join(", ")}`,
        structured: {
          introduced: diff.introduced,
          existing: diff.existing.length,
          warningCount: current.length
        }
      };
    }

    return {
      ...base,
      adapter: "warning-baseline",
      status: base.status === "FAIL" ? "FAIL" : "PASS",
      summary: `Warning baseline OK (${diff.existing.length} accepted, ${current.length} current, 0 introduced). ${base.summary}`,
      structured: {
        existing: diff.existing.length,
        removed: diff.removed.length,
        warningCount: current.length,
        baselinePresent
      },
      evidence: baselinePresent ? [baselinePath] : undefined
    };
  }
};
