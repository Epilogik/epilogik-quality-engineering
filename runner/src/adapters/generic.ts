import { isPlaceholderCommand, runConfiguredCommand } from "../process.js";
import { incompatibleCapability, knownNoEvidenceReason } from "../semantic-command.js";
import { buildFailureSummary, parseFailureDiagnostics } from "../diagnostics.js";
import type { Adapter, AdapterContext } from "./types.js";
import type { CheckResult } from "../types.js";

function base(
  ctx: AdapterContext
): Omit<CheckResult, "status" | "summary" | "exitCode" | "durationMs"> {
  return {
    id: ctx.spec.id,
    dimension: ctx.spec.dimension,
    required: ctx.required,
    commandKey: ctx.spec.commandKey,
    command: ctx.command,
    adapter: "generic-command"
  };
}

function excerptOf(stdout: string, stderr: string, limit: number): string {
  const combined = [stderr, stdout].filter(Boolean).join("\n").trim();
  if (combined.length <= limit) return combined;
  return combined.slice(-limit);
}

export const genericCommandAdapter: Adapter = {
  id: "generic-command",
  description: "Runs an explicitly configured project command and maps exit code to status.",
  async run(ctx) {
    const stub = base(ctx);
    const startedAt = new Date().toISOString();
    const mismatch = incompatibleCapability(ctx.spec.id, ctx.command, ctx.config.checks?.[ctx.spec.id]?.adapter);
    if (isPlaceholderCommand(ctx.command) || mismatch) {
      return {
        ...stub,
        status: ctx.required ? "BLOCKED" : "SKIPPED",
        summary: `${ctx.required ? "Required" : "Optional"} ${ctx.spec.commandKey}: ${mismatch ?? knownNoEvidenceReason(ctx.command)}.`,
        exitCode: null,
        durationMs: 0,
        startedAt,
        finishedAt: new Date().toISOString(),
        reason: "missing_command",
        failureCategory: "missing_command"
      };
    }

    const result = await runConfiguredCommand(ctx.command!, {
      cwd: ctx.projectRoot,
      timeoutMs: ctx.timeoutMs,
      excerptChars: ctx.excerptChars,
      maxLogBytes: ctx.maxLogBytes,
      artifactDir: ctx.artifactDir,
      evidenceDir: ctx.evidenceDir,
      checkId: ctx.spec.id
    });
    const finishedAt = new Date().toISOString();
    const excerpt = excerptOf(result.stdout, result.stderr, ctx.excerptChars);

    if (result.startError) {
      const notFound = /ENOENT|not found|not recognized/i.test(result.startError);
      return {
        ...stub,
        status: ctx.required ? "BLOCKED" : "SKIPPED",
        summary: `Could not start command: ${result.startError}${result.logPath ? ` Full log: ${result.logPath}` : ""}`,
        exitCode: null,
        durationMs: result.durationMs,
        startedAt,
        finishedAt,
        reason: notFound ? "command_not_found" : "start_error",
        failureCategory: notFound ? "command_not_found" : "start_error",
        logPath: result.logPath,
        excerpt: excerpt || undefined,
        truncated: result.truncated,
        evidence: result.logPath ? [result.logPath] : undefined
      };
    }

    if (result.timedOut) {
      return {
        ...stub,
        status: "FAIL",
        summary: `Command timed out after ${ctx.timeoutMs}ms.${result.logPath ? ` Full log: ${result.logPath}` : ""}`,
        exitCode: result.exitCode ?? 1,
        durationMs: result.durationMs,
        startedAt,
        finishedAt,
        reason: "timeout",
        failureCategory: "timeout",
        logPath: result.logPath,
        excerpt: excerpt || undefined,
        truncated: result.truncated,
        evidence: result.logPath ? [result.logPath] : undefined
      };
    }

    const exitCode = result.exitCode ?? (result.signal ? 1 : null);
    if (exitCode === 0) {
      // Some existing offline scripts return 0 for an explicitly skipped tool.
      // Only a whole-command skip counts: an individual skipped test or a skip
      // followed by genuine assertion output must not erase the other evidence.
      const output = excerpt.split(/\r?\n/).map((line) => line.trim())
        .filter((line) => line && !line.startsWith("> "));
      if (output.length === 1 && (/^SKIP:\s+\S/i.test(output[0]!) ||
          (ctx.spec.id === "visual" && /^Skipping visual regression:\s+/i.test(output[0]!)))) {
        return {
          ...stub, status: ctx.required ? "BLOCKED" : "SKIPPED", summary: output[0]!,
          exitCode, durationMs: result.durationMs, startedAt, finishedAt,
          reason: "prerequisite", failureCategory: "prerequisite", logPath: result.logPath,
          evidence: result.logPath ? [result.logPath] : undefined
        };
      }
      return {
        ...stub,
        status: "PASS",
        summary: excerpt
          ? `Command succeeded.${result.truncated ? " (log truncated)" : ""} Output excerpt: ${excerpt}`
          : "Command succeeded.",
        exitCode: 0,
        durationMs: result.durationMs,
        startedAt,
        finishedAt,
        logPath: result.logPath,
        excerpt: excerpt || undefined,
        truncated: result.truncated,
        evidence: result.logPath ? [result.logPath] : undefined
      };
    }

    const parsed = parseFailureDiagnostics(`${result.stderr}\n${result.stdout}`);
    if (result.signal) parsed.category = "signal";
    return {
      ...stub,
      status: "FAIL",
      summary: buildFailureSummary({
        exitCode,
        excerpt,
        parsed,
        logPath: result.logPath
      }),
      exitCode,
      durationMs: result.durationMs,
      startedAt,
      finishedAt,
      reason: parsed.category,
      failureCategory: parsed.category,
      logPath: result.logPath,
      excerpt: excerpt || undefined,
      truncated: result.truncated,
      evidence: result.logPath ? [result.logPath] : undefined,
      diagnostics: {
        failingTest: parsed.failingTest,
        failingFile: parsed.failingFile,
        assertion: parsed.assertion,
        signal: result.signal
      }
    };
  }
};
