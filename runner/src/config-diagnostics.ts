import type { ProjectConfig, Scope } from "./types.js";
import { DEFAULT_CHECKS, checksForScope } from "./checks.js";
import { qualityModeForCheck } from "./config.js";
import { isPlaceholderCommand } from "./process.js";
import { incompatibleCapability, knownNoEvidenceReason } from "./semantic-command.js";

export type ConfigDiagnostic = {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  checkIds?: string[];
};

function normalizeCommand(cmd: string): string {
  // Two dotnet test invocations are not independent just because they write
  // reports in different directories. Preserve filters, target projects and case.
  return (/^dotnet\s+test\b/.test(cmd.trim())
    ? cmd.replace(/\s+--results-directory(?:=|\s+)(?:"[^"]*"|'[^']*'|[^\s;&|]+)/g, "")
    : cmd).trim().replace(/\s+/g, " ");
}

/**
 * Detect checks that claim different capabilities but run equivalent commands
 * without an explicit shared-evidence declaration.
 */
export function detectDuplicateCommands(config: ProjectConfig, scope?: Scope): ConfigDiagnostic[] {
  const out: ConfigDiagnostic[] = [];
  const byNorm = new Map<string, string[]>();
  const specs = scope ? checksForScope(scope) : DEFAULT_CHECKS;

  for (const spec of specs) {
    const mode = qualityModeForCheck(config, spec.id, spec.dimension);
    if (mode === "not_applicable") continue;
    const cmd = config.commands?.[spec.commandKey];
    if (isPlaceholderCommand(cmd)) continue;
    const norm = normalizeCommand(cmd!);
    const list = byNorm.get(norm) ?? [];
    list.push(spec.id);
    byNorm.set(norm, list);
  }

  for (const [, ids] of byNorm) {
    if (ids.length < 2) continue;
    const sharedOk = ids.every((id) => {
      const peers = config.checks?.[id]?.shared_evidence_with ?? [];
      return ids.filter((x) => x !== id).every((other) => peers.includes(other));
    });
    if (sharedOk) {
      out.push({
        severity: "info",
        code: "EQES_SHARED_EVIDENCE",
        message: `Checks [${ids.join(", ")}] share an equivalent command with explicit shared_evidence_with.`,
        checkIds: ids
      });
      continue;
    }
    const severity =
      ids.includes("build") && ids.includes("lint")
        ? "error"
        : ids.includes("unit") && ids.includes("integration")
          ? "error"
          : "warning";
    out.push({
      severity,
      code: "EQES_DUPLICATE_COMMAND",
      message: `Checks [${ids.join(", ")}] execute equivalent commands while claiming different capabilities. Declare shared_evidence_with or give each check a distinct command.`,
      checkIds: ids
    });
  }
  return out;
}

export function detectUnknownAdapters(config: ProjectConfig, known: Set<string>): ConfigDiagnostic[] {
  const out: ConfigDiagnostic[] = [];
  for (const [id, override] of Object.entries(config.checks ?? {})) {
    if (override?.adapter && !known.has(override.adapter)) {
      out.push({
        severity: "error",
        code: "EQES_UNKNOWN_ADAPTER",
        message: `Check "${id}" references unknown adapter "${override.adapter}".`,
        checkIds: [id]
      });
    }
  }
  return out;
}

export function detectMissingRequiredCommands(config: ProjectConfig, scope?: Scope): ConfigDiagnostic[] {
  const out: ConfigDiagnostic[] = [];
  const specs = scope ? checksForScope(scope) : DEFAULT_CHECKS;
  for (const spec of specs) {
    const mode = qualityModeForCheck(config, spec.id, spec.dimension);
    if (mode === "not_applicable") continue;
    const cmd = config.commands?.[spec.commandKey];
    if (!cmd && mode !== "required") continue;
    const issue = incompatibleCapability(spec.id, cmd, config.checks?.[spec.id]?.adapter) ?? knownNoEvidenceReason(cmd);
    if (issue) {
      out.push({
        severity: "error",
        code: mode === "required" && (!cmd || /\bREPLACE_ME\b/i.test(cmd))
          ? "EQES_MISSING_REQUIRED_COMMAND" : "EQES_INVALID_SEMANTIC_COMMAND",
        message: `Check "${spec.id}" (${mode}): ${issue}. Configure a validator with evidence for "${spec.commandKey}".`,
        checkIds: [spec.id]
      });
    }
  }
  return out;
}

// Environment is an extensible schema section. A reason can cover a dimension
// (e.g. all architecture checks) or a narrower individual check.
function explainNotApplicable(config: ProjectConfig, scope?: Scope): ConfigDiagnostic[] {
  const declared: unknown = (config.environment as Record<string, unknown> | undefined)?.not_applicable_reasons;
  if (declared === undefined) return []; // Existing application profiles remain compatible.
  if (!declared || typeof declared !== "object" || Array.isArray(declared)) {
    return [{ severity: "error", code: "EQES_INVALID_NA_REASON", message: "environment.not_applicable_reasons must map check IDs or dimensions to explanations." }];
  }
  const reasons = declared as Record<string, unknown>;
  return (scope ? checksForScope(scope) : DEFAULT_CHECKS)
    .filter((spec) => qualityModeForCheck(config, spec.id, spec.dimension) === "not_applicable")
    .map((spec) => {
      const reason = reasons[spec.id] ?? reasons[spec.dimension];
      if (typeof reason !== "string" || !reason.trim() || /^(?:n\/?a|none|not[ _]applicable|todo|replace_me)[.!]?$/i.test(reason.trim())) {
        return { severity: "error", code: "EQES_INVALID_NA_REASON", message: `Explain why "${spec.id}" is not applicable.`, checkIds: [spec.id] };
      }
      return { severity: "info", code: "EQES_NOT_APPLICABLE_REASON", message: `${spec.id}: ${reason.trim()}`, checkIds: [spec.id] };
    });
}

export function analyzeConfiguration(
  config: ProjectConfig,
  knownAdapters: Set<string>,
  scope?: Scope
): ConfigDiagnostic[] {
  return [
    ...detectDuplicateCommands(config, scope),
    ...detectUnknownAdapters(config, knownAdapters),
    ...detectMissingRequiredCommands(config, scope),
    ...explainNotApplicable(config, scope)
  ];
}

export function hasBlockingConfigDiagnostics(diags: ConfigDiagnostic[]): boolean {
  return diags.some((d) => d.severity === "error");
}
