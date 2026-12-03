import { randomUUID } from "node:crypto";
import type { CheckResult, GateMode, ProjectConfig, RunReport, Scope } from "./types.js";
import { checksForScope } from "./checks.js";
import { qualityModeForCheck, loadRunnerVersion } from "./config.js";
import { decideGate, informationalScore } from "./gates.js";
import { resolveAdapter } from "./adapters/index.js";
import { collectGitMeta, detectTools } from "./git-meta.js";
import { writeReports } from "./report.js";

export async function runScope(options: {
  config: ProjectConfig;
  configPath: string;
  projectRoot: string;
  scope: Scope;
  target?: string | null;
  gateModeOverride?: GateMode;
}): Promise<{ report: RunReport; jsonPath: string; htmlPath?: string; schemaIssues: string[] }> {
  const { config, projectRoot, scope } = options;
  const gateMode = options.gateModeOverride ?? config.gate_mode ?? "observe";
  const startedAt = new Date().toISOString();
  const runnerVersion = await loadRunnerVersion();
  const checks: CheckResult[] = [];
  const limitations: string[] = [];

  for (const spec of checksForScope(scope)) {
    const mode = qualityModeForCheck(config, spec.id, spec.dimension);
    const override = config.checks?.[spec.id];
    const required =
      override?.required ??
      (mode === "required");

    if (mode === "not_applicable") {
      checks.push({
        id: spec.id,
        dimension: spec.dimension,
        required: false,
        commandKey: spec.commandKey,
        command: config.commands?.[spec.commandKey],
        adapter: override?.adapter ?? spec.adapter ?? "generic-command",
        status: "NOT_APPLICABLE",
        summary: `Dimension "${spec.dimension}" marked not_applicable for this project profile.`,
        exitCode: null,
        durationMs: 0,
        reason: "not_applicable"
      });
      continue;
    }

    // If a check's dimension is optional and no command is configured, SKIPPED is fine.
    const command = config.commands?.[spec.commandKey];
    const adapterId = override?.adapter ?? spec.adapter ?? "generic-command";
    const adapter = resolveAdapter(adapterId);
    const timeoutMs = override?.timeout_ms ?? spec.timeoutMs ?? 15 * 60 * 1000;

    const result = await adapter.run({
      config,
      projectRoot,
      spec,
      required: mode === "required" ? required : false,
      command,
      timeoutMs
    });

    // Optional dimensions with missing commands stay SKIPPED/optional failure semantics.
    if (mode === "optional" && result.reason === "missing_command") {
      checks.push({ ...result, required: false, status: "SKIPPED" });
    } else {
      checks.push({
        ...result,
        required: mode === "required"
      });
    }
  }

  if (config.environment?.requires?.length) {
    limitations.push(
      `Environment prerequisites declared: ${config.environment.requires.join(", ")}. Verify locally before treating BLOCKED checks as defects.`
    );
  }
  if (gateMode === "observe") {
    limitations.push(
      "gate_mode=observe: process exit code stays 0 even when the quality gate is FAIL/BLOCKED. Promote to enforce after calibration."
    );
  }

  const finishedAt = new Date().toISOString();
  const { gate, reason } = decideGate(checks);
  const report: RunReport = {
    standard: "EQES",
    standardVersion: config.standard_version,
    runnerVersion,
    runId: randomUUID(),
    application: config.application.name,
    applicationType: config.application.type,
    profile: config.profile ?? config.application.type,
    scope,
    target: options.target ?? null,
    gateMode,
    startedAt,
    finishedAt,
    repository: collectGitMeta(projectRoot),
    environment: {
      platform: process.platform,
      node: process.version,
      cwd: projectRoot,
      detectedTools: await detectTools()
    },
    checks,
    gate,
    gateReason: reason,
    score: informationalScore(checks),
    caveats: [
      "Informational score never overrides a failed or blocked mandatory gate.",
      "A PASS is meaningful only for checks that were actually executed."
    ],
    limitations
  };

  const outDir = config.reporting?.directory ?? "qe-results";
  const formats = config.reporting?.formats ?? ["json", "html"];
  const written = await writeReports(report, `${projectRoot}/${outDir}`, formats);
  return { report, ...written };
}
