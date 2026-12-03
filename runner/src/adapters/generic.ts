import { isPlaceholderCommand, runConfiguredCommand } from "../process.js";
import type { Adapter, AdapterContext } from "./types.js";
import type { CheckResult } from "../types.js";

function base(ctx: AdapterContext): Omit<CheckResult, "status" | "summary" | "exitCode" | "durationMs"> {
  return {
    id: ctx.spec.id,
    dimension: ctx.spec.dimension,
    required: ctx.required,
    commandKey: ctx.spec.commandKey,
    command: ctx.command,
    adapter: "generic-command"
  };
}

export const genericCommandAdapter: Adapter = {
  id: "generic-command",
  description: "Runs an explicitly configured project command and maps exit code to status.",
  async run(ctx) {
    const stub = base(ctx);
    if (isPlaceholderCommand(ctx.command)) {
      return {
        ...stub,
        status: ctx.required ? "BLOCKED" : "SKIPPED",
        summary: ctx.required
          ? `Required command "${ctx.spec.commandKey}" is missing or still a placeholder. Configure a real command in epilogik-quality.yml.`
          : `Optional command "${ctx.spec.commandKey}" is not configured.`,
        exitCode: null,
        durationMs: 0,
        reason: "missing_command"
      };
    }

    const result = await runConfiguredCommand(ctx.command!, ctx.projectRoot, ctx.timeoutMs);
    if (result.startError) {
      return {
        ...stub,
        status: ctx.required ? "BLOCKED" : "SKIPPED",
        summary: `Could not start command: ${result.startError}`,
        exitCode: null,
        durationMs: result.durationMs,
        reason: "start_error"
      };
    }
    if (result.timedOut) {
      return {
        ...stub,
        status: "FAIL",
        summary: `Command timed out after ${ctx.timeoutMs}ms.`,
        exitCode: result.exitCode ?? 1,
        durationMs: result.durationMs,
        reason: "timeout"
      };
    }

    const excerpt = [result.stderr, result.stdout].filter(Boolean).join("\n").trim().slice(-1800);
    const exitCode = result.exitCode ?? (result.signal ? 1 : null);
    if (exitCode === 0) {
      return {
        ...stub,
        status: "PASS",
        summary: excerpt ? `Command succeeded. Output excerpt: ${excerpt}` : "Command succeeded.",
        exitCode: 0,
        durationMs: result.durationMs
      };
    }
    return {
      ...stub,
      status: "FAIL",
      summary: `Command failed with exit code ${String(exitCode)}${excerpt ? `. Output excerpt: ${excerpt}` : ""}`,
      exitCode,
      durationMs: result.durationMs
    };
  }
};
