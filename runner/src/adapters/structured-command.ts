import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { genericCommandAdapter } from "./generic.js";
import type { Adapter, AdapterContext } from "./types.js";
import type { CheckResult } from "../types.js";

export type StructuredValidation = {
  ok: boolean;
  status?: CheckResult["status"];
  summary: string;
  structured?: CheckResult["structured"];
  diagnostics?: CheckResult["diagnostics"];
  failureCategory?: CheckResult["failureCategory"];
  evidence?: string[];
};

async function fileVersion(path: string) {
  try {
    const s = await stat(path, { bigint: true });
    return `${s.dev}:${s.ino}:${s.size}:${s.mtimeNs}:${s.ctimeNs}`;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return "absent";
    return "unreadable";
  }
}

/**
 * Run configured command then validate structured evidence from stdout/stderr/log/artifact file.
 */
export function createStructuredAdapter(opts: {
  id: string;
  description: string;
  capability: string;
  /** Relative path under projectRoot for optional JSON/report artifact. */
  artifactKeys?: string[];
  /** These paths are outputs of the command, not checked-in inputs. */
  requireCurrentOutput?: boolean;
  validate: (ctx: {
    base: CheckResult;
    combinedText: string;
    artifactText?: string;
    artifactPath?: string;
    required: boolean;
  }) => StructuredValidation;
}): Adapter {
  return {
    id: opts.id,
    description: opts.description,
    async run(ctx: AdapterContext) {
      const candidates = (opts.artifactKeys ?? []).map(key => resolve(ctx.projectRoot, key));
      const before = new Map<string,string>();
      if (opts.requireCurrentOutput)
        for (const candidate of candidates) before.set(candidate, await fileVersion(candidate));
      const base = await genericCommandAdapter.run(ctx);
      let artifactText: string | undefined;
      let artifactPath: string | undefined;
      for (const candidate of candidates) {
        try {
          if (opts.requireCurrentOutput && (before.get(candidate) === "unreadable" ||
            before.get(candidate) === await fileVersion(candidate))) continue;
          artifactText = await readFile(candidate, "utf8");
          artifactPath = candidate;
          break;
        } catch {
          /* try next */
        }
      }
      let logText = "";
      if (base.logPath) {
        try {
          logText = await readFile(base.logPath, "utf8");
        } catch {
          /* ignore */
        }
      }
      // The summary and log repeat stdout. Concatenating three copies makes
      // a valid stdout JSON document malformed when no artifact was written.
      const combinedText = opts.requireCurrentOutput ? (base.excerpt ?? "") : [base.excerpt ?? "", base.summary ?? "", logText, artifactText ?? ""].join(
        "\n"
      );
      const v = opts.validate({
        base,
        combinedText,
        artifactText,
        artifactPath,
        required: ctx.required
      });

      if (base.status === "BLOCKED" || base.status === "SKIPPED" || base.status === "NOT_APPLICABLE") {
        return { ...base, adapter: opts.id, semanticCapability: opts.capability };
      }

      return {
        ...base,
        adapter: opts.id,
        semanticCapability: opts.capability,
        status: v.status ?? (v.ok ? base.status : "FAIL"),
        summary: `${v.summary} ${base.summary}`,
        structured: { capability: opts.capability, ...v.structured },
        diagnostics: v.diagnostics ?? base.diagnostics,
        failureCategory: v.failureCategory ?? base.failureCategory,
        evidence: [...(base.evidence ?? []), ...(v.evidence ?? [])]
      };
    }
  };
}
