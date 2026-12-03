import { genericCommandAdapter } from "./generic.js";
import type { Adapter, AdapterContext } from "./types.js";
import type { CheckResult } from "../types.js";
import { isPlaceholderCommand } from "../process.js";

/**
 * Named adapters document prerequisites and map to the same generic executor
 * when the project supplies a real command. They never invent PASS without execution.
 */
async function namedWrapper(adapterId: string, prerequisiteHint: string, ctx: AdapterContext): Promise<CheckResult> {
  if (isPlaceholderCommand(ctx.command)) {
    return {
      id: ctx.spec.id,
      dimension: ctx.spec.dimension,
      required: ctx.required,
      commandKey: ctx.spec.commandKey,
      command: ctx.command,
      adapter: adapterId,
      status: ctx.required ? "BLOCKED" : "SKIPPED",
      summary: ctx.required
        ? `Required ${adapterId} check is not configured. ${prerequisiteHint}`
        : `Optional ${adapterId} check is not configured.`,
      exitCode: null,
      durationMs: 0,
      reason: "missing_command"
    };
  }
  const result = await genericCommandAdapter.run({ ...ctx });
  return { ...result, adapter: adapterId };
}

export const adapters: Record<string, Adapter> = {
  "generic-command": genericCommandAdapter,
  playwright: {
    id: "playwright",
    description: "Playwright E2E / browser checks via project command",
    run: (ctx) =>
      namedWrapper(
        "playwright",
        "Provide commands.e2e that runs your Playwright suite (browsers must be installed).",
        ctx
      )
  },
  "axe-core": {
    id: "axe-core",
    description: "axe-core accessibility checks via project command",
    run: (ctx) =>
      namedWrapper(
        "axe-core",
        "Provide commands.accessibility (e.g. vitest a11y suite or playwright-axe).",
        ctx
      )
  },
  lighthouse: {
    id: "lighthouse",
    description: "Lighthouse / performance via project command",
    run: (ctx) =>
      namedWrapper(
        "lighthouse",
        "Provide commands.performance that runs Lighthouse or an equivalent lab measurement against a non-production URL.",
        ctx
      )
  },
  dotnet: {
    id: "dotnet",
    description: ".NET build/test via project command",
    run: (ctx) =>
      namedWrapper("dotnet", "Provide commands.unit / commands.integration using dotnet test.", ctx)
  }
};

export function resolveAdapter(id?: string): Adapter {
  if (id && adapters[id]) return adapters[id]!;
  return genericCommandAdapter;
}
