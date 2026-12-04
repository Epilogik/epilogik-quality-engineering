import { createStructuredAdapter } from "./structured-command.js";
import { parseTypeScriptOutput } from "../evidence/typescript.js";

export const typescriptAdapter = createStructuredAdapter({
  id: "typescript",
  description: "TypeScript compiler diagnostics from tsc output",
  capability: "typecheck",
  validate: ({ base, combinedText, required }) => {
    const summary = parseTypeScriptOutput(combinedText);
    if (base.status === "PASS" && summary.errorCount > 0) {
      return {
        ok: false,
        status: "FAIL",
        summary: `TypeScript reported ${summary.errorCount} error(s). First: ${summary.diagnostics[0]?.code} ${summary.diagnostics[0]?.message ?? ""}`,
        structured: {
          errorCount: summary.errorCount,
          diagnosticCodes: summary.diagnostics.reduce<Record<string, number>>((acc, d) => {
            acc[d.code] = (acc[d.code] ?? 0) + 1;
            return acc;
          }, {})
        },
        diagnostics: {
          failingFile: summary.diagnostics[0]?.file,
          assertion: summary.diagnostics[0]?.message
        }
      };
    }
    if (base.status === "PASS" && !/error TS\d+|Found \d+ error/i.test(combinedText) && /tsc|typecheck/i.test(base.command ?? "")) {
      // Successful tsc typically prints nothing or "Found 0 errors"
      return {
        ok: true,
        summary: `TypeScript typecheck OK (${summary.errorCount} errors).`,
        structured: { errorCount: 0 }
      };
    }
    if (base.status === "FAIL") {
      return {
        ok: false,
        status: "FAIL",
        summary: `TypeScript failed with ${summary.errorCount} parsed error(s).`,
        structured: { errorCount: summary.errorCount },
        diagnostics: {
          failingFile: summary.diagnostics[0]?.file,
          assertion: summary.diagnostics[0]?.message
        }
      };
    }
    if (required && base.status === "PASS" && /eslint|vitest|dotnet build/i.test(base.command ?? "")) {
      return {
        ok: false,
        status: "BLOCKED",
        summary: "Command does not look like a TypeScript typecheck; refusing to claim typecheck capability.",
        failureCategory: "malformed_output"
      };
    }
    return { ok: base.status === "PASS", summary: `TypeScript adapter: ${summary.errorCount} error(s).`, structured: { errorCount: summary.errorCount } };
  }
});
