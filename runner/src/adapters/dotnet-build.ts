import { genericCommandAdapter } from "./generic.js";
import type { Adapter, AdapterContext } from "./types.js";
import { parseDotnetBuildLog } from "../evidence/build-log.js";

export const dotnetBuildAdapter: Adapter = {
  id: "dotnet-build",
  description: "dotnet build with structured warning/error extraction",
  async run(ctx: AdapterContext) {
    const base = await genericCommandAdapter.run(ctx);
    const text = `${base.excerpt ?? ""}\n${base.summary ?? ""}`;
    // Prefer full log when available
    let logText = text;
    if (base.logPath) {
      try {
        const { readFile } = await import("node:fs/promises");
        logText = await readFile(base.logPath, "utf8");
      } catch {
        /* use excerpt */
      }
    }
    const diag = parseDotnetBuildLog(logText);
    const structured = {
      capability: "build",
      warningCount: diag.warningCount,
      errorCount: diag.errorCount,
      diagnosticCodes: diag.codes
    };

    if (base.status === "PASS" && diag.errorCount > 0) {
      return {
        ...base,
        adapter: "dotnet-build",
        status: "FAIL",
        summary: `Build reported ${diag.errorCount} error(s) and ${diag.warningCount} warning(s) despite exit mapping. ${base.summary}`,
        structured
      };
    }

    const notes: string[] = [];
    if (diag.msb3277) notes.push("MSB3277 assembly-version conflict detected");
    if (diag.nu1510) notes.push("NU1510 redundant package reference detected");
    return {
      ...base,
      adapter: "dotnet-build",
      summary:
        notes.length || diag.warningCount || diag.errorCount
          ? `Build diagnostics: ${diag.errorCount} error(s), ${diag.warningCount} warning(s)${notes.length ? `; ${notes.join("; ")}` : ""}. ${base.summary}`
          : base.summary,
      structured
    };
  }
};
