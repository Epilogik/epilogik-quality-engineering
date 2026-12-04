import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { runtimeFingerprint } from "./runtime-identity.js";
import { join, resolve } from "node:path";
import type { CheckResult, GateMode, ProjectConfig, RunReport, Scope } from "./types.js";
import { EXIT } from "./types.js";
import { checksForScope, DEFAULT_CHECKS } from "./checks.js";
import { qualityModeForCheck, loadRunnerVersion } from "./config.js";
import { decideGate, informationalScore, SCORE_MEANING, exitCodeForGate } from "./gates.js";
import { knownAdapterIds, resolveAdapter } from "./adapters/index.js";
import { collectGitMeta, detectTools } from "./git-meta.js";
import { writeReports } from "./report.js";
import { evaluatePrerequisites } from "./prerequisites.js";
import { ensureArtifactDir } from "./process.js";
import { analyzeConfiguration, hasBlockingConfigDiagnostics } from "./config-diagnostics.js";
import { correlateRootCauses } from "./correlation.js";
import { buildDependencyGraph, shouldSkipDueToDependencyFailure } from "./orchestration.js";

export const REPORT_SCHEMA_VERSION = "1.2.0";

export async function runScope(options: {
  config: ProjectConfig;
  configPath: string;
  projectRoot: string;
  scope: Scope;
  target?: string | null;
  gateModeOverride?: GateMode;
  requireGatePass?: boolean;
}): Promise<{ report: RunReport; jsonPath: string; htmlPath?: string; schemaIssues: string[] }> {
  const { config, projectRoot, scope } = options;
  const gateMode = options.gateModeOverride ?? config.gate_mode ?? "observe";
  const exitMode = options.requireGatePass ? "enforce" : gateMode;
  const startedAt = new Date().toISOString();
  const startedMs = Date.now();
  const runId = randomUUID();
  const checks: CheckResult[] = [];
  const limitations: string[] = [];

  const outDirRel = config.reporting?.directory ?? "qe-results";
  const outDirAbs = resolve(projectRoot, outDirRel);
  await mkdir(outDirAbs, { recursive: true });

  // Publish gate.env first on invalidation and last on completion. Readers using
  // both files must also match run IDs; two paths cannot be renamed as one transaction.
  const gateFinal = join(outDirAbs, "gate.env");
  const gateTmp = join(outDirAbs, `gate.${runId}.tmp.env`);
  await writeFile(gateTmp, `EQES_GATE=IN_PROGRESS\nEQES_GATE_PASSED=false\nEQES_RUN_ID=${runId}\nEQES_SCOPE=${scope}\nEQES_SCHEMA_VERSION=${REPORT_SCHEMA_VERSION}\n`, "utf8");
  await rename(gateTmp, gateFinal);
  const currentFinal = join(outDirAbs, "current.json");
  const currentInvalidateTmp = join(outDirAbs, `current.${runId}.in-progress.tmp.json`);
  await writeFile(
    currentInvalidateTmp,
    JSON.stringify(
      {
        runId,
        gate: "IN_PROGRESS",
        gatePassed: false,
        startedAt,
        schemaVersion: REPORT_SCHEMA_VERSION
      },
      null,
      2
    ),
    "utf8"
  );
  await rename(currentInvalidateTmp, currentFinal);

  const runnerVersion = await loadRunnerVersion();
  const [runtimeSha256, configBytes] = await Promise.all([
    runtimeFingerprint(),
    readFile(options.configPath).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== "ENOENT") throw err;
      return null; // programmatic callers may supply a config without a backing YAML file
    })
  ]);
  const configSha256 = configBytes ? createHash("sha256").update(configBytes).digest("hex") : undefined;
  const effectiveConfigSha256 = createHash("sha256").update(JSON.stringify(config)).digest("hex");
  const artifactDir = ensureArtifactDir(outDirAbs, runId);
  await mkdir(artifactDir, { recursive: true });
  const excerptChars = config.reporting?.excerpt_chars ?? 8_000;
  const maxLogBytes = config.reporting?.max_log_bytes ?? 5_000_000;

  const configDiagnostics = analyzeConfiguration(config, knownAdapterIds(), scope);
  if (hasBlockingConfigDiagnostics(configDiagnostics)) {
    limitations.push(
      `Blocking configuration diagnostics: ${configDiagnostics
        .filter((d) => d.severity === "error")
        .map((d) => d.message)
        .join(" | ")}`
    );
  }

  const prerequisites = evaluatePrerequisites(config.environment?.requires, { projectRoot });
  const failedPrereqs = prerequisites.filter((p) => p.status === "FAIL" || p.status === "BLOCKED");
  if (failedPrereqs.length) {
    limitations.push(
      `Prerequisite failures: ${failedPrereqs.map((p) => `${p.declared} (${p.summary})`).join("; ")}`
    );
  }

  const scopeSpecs = checksForScope(scope);
  const dependsOn: Record<string, string[] | undefined> = {};
  for (const s of scopeSpecs) {
    dependsOn[s.id] = config.checks?.[s.id]?.depends_on;
  }
  // Default: unit/integration/architecture depend on build when build is in scope.
  if (scopeSpecs.some((s) => s.id === "build")) {
    for (const id of ["unit", "integration", "architecture", "boundaries", "e2e"]) {
      if (scopeSpecs.some((s) => s.id === id) && !dependsOn[id]?.length) {
        dependsOn[id] = ["build"];
      }
    }
  }
  const graph = buildDependencyGraph(scopeSpecs, dependsOn);
  if (graph.cycles.length) {
    limitations.push(`Check dependency cycles detected: ${graph.cycles.map((c) => c.join("->")).join("; ")}`);
  }
  const failedOrBlocked = new Set<string>();
  const byId = new Map(scopeSpecs.map((s) => [s.id, s]));

  // Dependency-aware deterministic order
  for (const checkId of graph.order) {
    const spec = byId.get(checkId);
    if (!spec) continue;
    const mode = qualityModeForCheck(config, spec.id, spec.dimension);
    const override = config.checks?.[spec.id];

    if (mode === "not_applicable") {
      checks.push({
        id: spec.id,
        dimension: spec.dimension,
        required: false,
        commandKey: spec.commandKey,
        command: config.commands?.[spec.commandKey],
        adapter: override?.adapter ?? spec.adapter ?? "generic-command",
        status: "NOT_APPLICABLE",
        summary: `Check "${spec.id}" marked not_applicable for this project profile/scope.`,
        exitCode: null,
        durationMs: 0,
        reason: "not_applicable"
      });
      continue;
    }

    const command = config.commands?.[spec.commandKey];
    const adapterId = override?.adapter ?? spec.adapter ?? "generic-command";
    const adapter = resolveAdapter(adapterId);
    const timeoutMs = override?.timeout_ms ?? spec.timeoutMs ?? 15 * 60 * 1000;
    const required = mode === "required";

    if ((spec.id === "coverage" || spec.id === "reliability") && adapterId !== spec.adapter && (required || command)) {
      checks.push({
        id: spec.id, dimension: spec.dimension, commandKey: spec.commandKey, adapter: adapterId, command, required,
        status: "BLOCKED", reason: "malformed_output", failureCategory: "malformed_output",
        exitCode: null, durationMs: 0,
        summary: `${spec.id} requires ${spec.adapter} evidence; a successful command alone cannot certify this check.`
      });
      failedOrBlocked.add(spec.id);
      continue;
    }

    const blockedBy = shouldSkipDueToDependencyFailure(spec.id, graph.edges, failedOrBlocked);
    if (blockedBy) {
      checks.push({
        id: spec.id,
        dimension: spec.dimension,
        required,
        commandKey: spec.commandKey,
        command,
        adapter: adapterId,
        status: required ? "BLOCKED" : "SKIPPED",
        summary: `Not executed because dependency "${blockedBy}" failed or was blocked.`,
        exitCode: null,
        durationMs: 0,
        reason: "prerequisite",
        failureCategory: "prerequisite"
      });
      if (required) failedOrBlocked.add(spec.id);
      continue;
    }

    // environment.requires is project-wide. Do not execute a product command in
    // an invalid environment and then report its missing interpreter as a product defect.
    if (command && failedPrereqs.length) {
        checks.push({
          id: spec.id,
          dimension: spec.dimension,
          required,
          commandKey: spec.commandKey,
          command,
          adapter: adapterId,
          status: required ? "BLOCKED" : "SKIPPED",
          summary: `Blocked by prerequisites: ${failedPrereqs.map((h) => h.summary).join("; ")}`,
          exitCode: null,
          durationMs: 0,
          reason: "prerequisite",
          failureCategory: "prerequisite"
        });
        if (required) failedOrBlocked.add(spec.id);
        continue;
    }

    const result = await adapter.run({
      config,
      projectRoot,
      spec,
      runId,
      scope,
      required,
      command,
      timeoutMs,
      artifactDir,
      excerptChars,
      maxLogBytes
    });

    if (mode === "optional" && result.reason === "missing_command") {
      checks.push({ ...result, required: false, status: "SKIPPED", adapter: adapterId });
    } else {
      checks.push({ ...result, required, adapter: adapterId });
      if (result.status === "FAIL" || result.status === "BLOCKED") failedOrBlocked.add(spec.id);
    }
  }

  if (exitMode === "observe") {
    limitations.push(
      "gate_mode=observe (processExitPolicy=observe_compat): process exit code is 0 when the diagnostic run completes, even if gatePassed=false. Machine consumers MUST read gatePassed / EQES_GATE_PASSED — not the process exit code — to know whether the quality gate passed."
    );
  }

  limitations.push(
    `Scope "${scope}" is not full certification. Only listed checks ran; omitted profile checks are not implied PASS.`
  );

  // Duplicate semantic commands (e.g. build===lint) cannot claim independent PASS without shared_evidence.
  for (const diag of configDiagnostics.filter((d) => d.code === "EQES_DUPLICATE_COMMAND" && d.severity === "error")) {
    for (const id of diag.checkIds ?? []) {
      const idx = checks.findIndex((c) => c.id === id);
      if (idx < 0) continue;
      const c = checks[idx]!;
      if (c.status === "PASS" && c.required) {
        checks[idx] = {
          ...c,
          status: "BLOCKED",
          reason: "malformed_output",
          failureCategory: "malformed_output",
          summary: `${diag.message} ${c.summary}`
        };
      }
    }
  }

  const finishedAt = new Date().toISOString();
  let evaluation = decideGate(checks);
  // Blocking config errors prevent a passing gate even if checks somehow passed.
  if (hasBlockingConfigDiagnostics(configDiagnostics) && evaluation.gatePassed) {
    evaluation = {
      gate: "BLOCKED",
      gatePassed: false,
      reason: `Configuration integrity blocked the gate: ${configDiagnostics
        .filter((d) => d.severity === "error")
        .map((d) => d.code)
        .join(", ")}`,
      requiredFailed: [],
      requiredBlocked: configDiagnostics.flatMap((d) => d.checkIds ?? []),
      optionalFailed: evaluation.optionalFailed
    };
  }
  // Failed mandatory prerequisites also block the gate.
  if (failedPrereqs.length && evaluation.gatePassed) {
    evaluation = {
      gate: "BLOCKED",
      gatePassed: false,
      reason: `Mandatory prerequisites failed: ${failedPrereqs.map((p) => p.declared).join(", ")}`,
      requiredFailed: [],
      requiredBlocked: failedPrereqs.map((p) => p.id),
      optionalFailed: evaluation.optionalFailed
    };
  }

  const processExitCode = exitCodeForGate(evaluation.gatePassed, exitMode);
  const processExitPolicy = exitMode === "observe" ? "observe_compat" : "enforce";
  const correlatedFailures = correlateRootCauses(checks);
  const scopeCheckIds = new Set(checksForScope(scope).map((c) => c.id));
  const omittedCheckIds = DEFAULT_CHECKS.map((c) => c.id).filter((id) => !scopeCheckIds.has(id));

  const summary = {
    requiredFailed: evaluation.requiredFailed,
    requiredBlocked: evaluation.requiredBlocked,
    optionalFailed: evaluation.optionalFailed,
    executed: checks.filter((c) => c.status === "PASS" || c.status === "FAIL").length,
    skipped: checks.filter((c) => c.status === "SKIPPED").length,
    blocked: checks.filter((c) => c.status === "BLOCKED").length,
    notApplicable: checks.filter((c) => c.status === "NOT_APPLICABLE").length
  };

  const report: RunReport = {
    standard: "EQES",
    schemaVersion: REPORT_SCHEMA_VERSION,
    standardVersion: config.standard_version,
    runnerVersion,
    runId,
    application: config.application.name,
    applicationType: config.application.type,
    profile: config.profile ?? config.application.type,
    scope,
    target: options.target ?? null,
    gateMode,
    gatePassed: evaluation.gatePassed,
    processExitPolicy,
    processExitCode,
    startedAt,
    finishedAt,
    durationMs: Date.now() - startedMs,
    repository: collectGitMeta(projectRoot),
    environment: {
      platform: process.platform,
      runtimeSha256,
      configSha256,
      effectiveConfigSha256,
      node: process.version,
      cwd: projectRoot,
      detectedTools: await detectTools(),
      prerequisites
    },
    checks,
    gate: evaluation.gate,
    gateReason: evaluation.reason,
    summary,
    score: informationalScore(checks),
    scoreMeaning: SCORE_MEANING,
    caveats: [
      SCORE_MEANING,
      "A PASS is meaningful only for checks that were actually executed with valid evidence.",
      "observe_compat exit 0 means the diagnostic process completed — not that the gate passed."
    ],
    limitations,
    configDiagnostics,
    correlatedFailures,
    executionCompleteness: {
      scopeIsFullCertification: scope === "release",
      omittedCheckIds
    }
  };

  const formats = config.reporting?.formats ?? ["json", "html"];
  const written = await writeReports(report, outDirAbs, formats);
  await mkdir(outDirAbs, { recursive: true });
  await writeFile(
    gateTmp,
    [
      `EQES_GATE=${report.gate}`,
      `EQES_GATE_PASSED=${report.gatePassed}`,
      `EQES_PROCESS_EXIT_POLICY=${report.processExitPolicy}`,
      `EQES_PROCESS_EXIT_CODE=${report.processExitCode}`,
      `EQES_RUN_ID=${report.runId}`,
      `EQES_SCOPE=${report.scope}`,
      `EQES_SCHEMA_VERSION=${report.schemaVersion}`
    ].join("\n") + "\n",
    "utf8"
  );

  // Atomic current-run pointer — never leave a half-written current.json claiming PASS.
  const currentTmp = join(outDirAbs, `current.${runId}.tmp.json`);
  await writeFile(
    currentTmp,
    JSON.stringify(
      {
        runId: report.runId,
        gate: report.gate,
        gatePassed: report.gatePassed,
        finishedAt: report.finishedAt,
        reportJson: "report.json",
        schemaVersion: report.schemaVersion
      },
      null,
      2
    ),
    "utf8"
  );
  await rename(currentTmp, currentFinal);
  await rename(gateTmp, gateFinal);

  return { report, ...written };
}

export { EXIT };
