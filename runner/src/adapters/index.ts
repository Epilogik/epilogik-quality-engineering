import { genericCommandAdapter } from "./generic.js";
import { dotnetTestAdapter } from "./dotnet-test.js";
import { dotnetBuildAdapter } from "./dotnet-build.js";
import { typescriptAdapter } from "./typescript.js";
import { eslintAdapter } from "./eslint.js";
import { vitestAdapter } from "./vitest.js";
import { playwrightStructuredAdapter } from "./playwright-structured.js";
import { depcruiseAdapter } from "./depcruise.js";
import { npmAuditAdapter } from "./npm-audit.js";
import { openApiAdapter } from "./openapi.js";
import { warningBaselineAdapter } from "./warning-baseline.js";
import { performanceAdapter } from "./performance.js";
import { coverageAdapter } from "./coverage.js";
import { pythonEvidenceAdapter } from "./python.js";
import type { Adapter, AdapterContext } from "./types.js";
import type { CheckResult } from "../types.js";
import { isPlaceholderCommand } from "../process.js";

async function namedWrapper(
  adapterId: string,
  prerequisiteHint: string,
  ctx: AdapterContext
): Promise<CheckResult> {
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
      reason: "missing_command",
      failureCategory: "missing_command"
    };
  }
  const result = await genericCommandAdapter.run(ctx);
  return { ...result, adapter: adapterId };
}

export const adapters: Record<string, Adapter> = {
  "generic-command": genericCommandAdapter,
  "dotnet-test": dotnetTestAdapter,
  "dotnet-build": dotnetBuildAdapter,
  typescript: typescriptAdapter,
  eslint: eslintAdapter,
  vitest: vitestAdapter,
  playwright: playwrightStructuredAdapter,
  "dependency-cruiser": depcruiseAdapter,
  "npm-audit": npmAuditAdapter,
  openapi: openApiAdapter,
  "warning-baseline": warningBaselineAdapter,
  performance: performanceAdapter,
  coverage: coverageAdapter,
  pytest: pythonEvidenceAdapter("pytest"),
  ruff: pythonEvidenceAdapter("ruff"),
  pyright: pythonEvidenceAdapter("pyright"),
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
    description: "Lighthouse / frontend performance via project command (not API load)",
    run: (ctx) =>
      namedWrapper(
        "lighthouse",
        "Provide commands.performance against a non-production URL. Use adapter performance for API load (k6/NBomber JSON).",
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

export function knownAdapterIds(): Set<string> {
  return new Set(Object.keys(adapters));
}
