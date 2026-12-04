#!/usr/bin/env node
import { resolve } from "node:path";
import { loadConfig, resolveConfigPath, projectRootFromConfig, ConfigValidationError, loadRunnerVersion } from "./config.js";
import { runScope } from "./runner.js";
import { syncProjectFiles, installRunnerIntoProject, verifyPinnedVersion } from "./sync.js";
import { analyzeConfiguration } from "./config-diagnostics.js";
import { knownAdapterIds } from "./adapters/index.js";
import { assertLinuxExecutionRuntime } from "./runtime.js";
import { EXIT } from "./types.js";
import type { GateMode, Scope } from "./types.js";

// Native runner is Linux-only. Host Windows/macOS must use scripts/host-qe.mjs (container/WSL).
assertLinuxExecutionRuntime();

const SCOPES: Scope[] = ["quick", "feature", "regression", "release"];

function argsOf(argv: string[]): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith("--")) {
      out[key] = next;
      i++;
    } else {
      out[key] = true;
    }
  }
  return out;
}

async function help(): Promise<void> {
  const version = await loadRunnerVersion();
  console.log(`EQES runner ${version}

Usage:
  qe doctor  --config <path>
  qe test    --config <path> --scope <quick|feature|regression|release> [--target <name>] [--gate-mode observe|enforce] [--require-gate-pass]
  qe sync    --project <path> [--force] [--include-config]
  qe install --project <path>
  qe version
  qe verify-pin --project <path> [--expect <version>]

Exit codes:
  0  Diagnostic completed (observe_compat) OR gatePassed under enforce / --require-gate-pass
  1  Gate did not pass under enforce / --require-gate-pass
  2  Runner/config/schema error
  3  Sync conflicts
  4  Unsupported native OS (EQES executes on Linux only)

Execution OS: Linux only (native, container, or WSL2). Host Windows/macOS: use scripts/host-qe.mjs.

Machine consumers MUST read report.gatePassed (and qe-results/gate.env), not assume exit 0 means the quality gate passed in observe mode.
Required checks that are missing or unconfigured are BLOCKED, never PASS.`);
}

async function cmdDoctor(configPath: string): Promise<number> {
  const config = await loadConfig(configPath);
  const issues: string[] = [];
  const warnings: string[] = [];

  if (!config.eqes?.version) {
    warnings.push("eqes.version is not pinned; add an explicit EQES version for reproducible installs.");
  } else {
    const pin = await verifyPinnedVersion(projectRootFromConfig(configPath), config.eqes.version);
    if (!pin.ok) warnings.push(pin.message);
  }

  for (const diag of analyzeConfiguration(config, knownAdapterIds(), "release")) {
    if (diag.severity === "error") issues.push(`${diag.code}: ${diag.message}`);
    if (diag.severity === "warning") warnings.push(`${diag.code}: ${diag.message}`);
  }

  console.log(`EQES doctor — ${config.application.name} (${config.application.type})`);
  console.log(`Profile: ${config.profile ?? config.application.type} · gate_mode: ${config.gate_mode ?? "observe"}`);
  if (config.eqes?.version) console.log(`Pinned EQES: ${config.eqes.version}`);
  if (warnings.length) {
    console.log(`Warnings (${warnings.length}):`);
    for (const w of warnings) console.log(`- ${w}`);
  }
  if (issues.length) {
    console.error(`Configuration has ${issues.length} issue(s):\n- ${issues.join("\n- ")}`);
    return 2;
  }
  console.log("Configuration readiness checks passed for required release-scope commands.");
  return 0;
}

async function cmdTest(args: Record<string, string | boolean>): Promise<number> {
  const configPath = resolveConfigPath(typeof args.config === "string" ? args.config : undefined);
  const config = await loadConfig(configPath);
  const scope = String(args.scope ?? "quick") as Scope;
  if (!SCOPES.includes(scope)) {
    console.error(`Invalid scope "${scope}". Valid: ${SCOPES.join(", ")}`);
    return 2;
  }
  let gateModeOverride: GateMode | undefined;
  if (typeof args["gate-mode"] === "string") {
    if (args["gate-mode"] !== "observe" && args["gate-mode"] !== "enforce") {
      console.error(`Invalid --gate-mode. Use observe|enforce.`);
      return 2;
    }
    gateModeOverride = args["gate-mode"];
  }

  if (config.eqes?.version) {
    const pin = await verifyPinnedVersion(projectRootFromConfig(configPath), config.eqes.version);
    if (!pin.ok) {
      console.warn(`EQES pin warning: ${pin.message}`);
    }
  }

  const { report, jsonPath, htmlPath, schemaIssues } = await runScope({
    config,
    configPath,
    projectRoot: projectRootFromConfig(configPath),
    scope,
    target: typeof args.target === "string" ? args.target : null,
    gateModeOverride,
    requireGatePass: Boolean(args["require-gate-pass"])
  });

  console.log(`EQES gate: ${report.gate} (gatePassed=${report.gatePassed}, mode=${report.gateMode}, exitPolicy=${report.processExitPolicy})`);
  console.log(`Reason: ${report.gateReason}`);
  if (report.score !== null) {
    console.log(`Informational score: ${report.score} — ${report.scoreMeaning}`);
  }
  console.log(`Report JSON: ${jsonPath}`);
  if (htmlPath) console.log(`Report HTML: ${htmlPath}`);
  if (schemaIssues.length) {
    console.error(`Report schema validation issues:\n- ${schemaIssues.join("\n- ")}`);
  }
  for (const c of report.checks) {
    const tag = c.required ? "required" : "optional";
    console.log(`${c.status.padEnd(16)} ${c.id} [${tag}] (${c.adapter})`);
  }
  if (schemaIssues.length) return EXIT.RUNNER_ERROR;

  return report.processExitCode;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const command = argv[0];
  const args = argsOf(argv.slice(1));

  if (!command || command === "help" || args.help) {
    await help();
    return;
  }

  if (command === "version") {
    console.log(await loadRunnerVersion());
    return;
  }

  try {
    if (command === "doctor") {
      const code = await cmdDoctor(resolveConfigPath(typeof args.config === "string" ? args.config : undefined));
      process.exitCode = code;
      return;
    }

    if (command === "test") {
      process.exitCode = await cmdTest(args);
      return;
    }

    if (command === "sync") {
      const project = resolve(typeof args.project === "string" ? args.project : process.cwd());
      const result = await syncProjectFiles(project, {
        force: Boolean(args.force),
        includeConfig: Boolean(args["include-config"])
      });
      console.log(`EQES sync → ${project}`);
      console.log(`Written: ${result.written.join(", ") || "(none)"}`);
      console.log(`Unchanged: ${result.skippedUnchanged.join(", ") || "(none)"}`);
      if (result.conflicts.length) {
        console.error(`Conflicts (local preserved): ${result.conflicts.join(", ")}`);
        console.error("Re-run with --force to overwrite (creates .eqes-backup).");
        process.exitCode = 3;
      }
      return;
    }

    if (command === "install") {
      const project = resolve(typeof args.project === "string" ? args.project : process.cwd());
      const sync = await syncProjectFiles(project, { force: false, includeConfig: false });
      const installed = await installRunnerIntoProject(project);
      console.log(`Linked central EQES ${installed.version}`);
      console.log(`Runner: ${installed.runnerPath}`);
      console.log(`Synced: ${sync.written.join(", ") || "(no new files)"}`);
      if (sync.conflicts.length) {
        console.warn(`Conflicts preserved: ${sync.conflicts.join(", ")}`);
      }
      return;
    }

    if (command === "verify-pin") {
      const project = resolve(typeof args.project === "string" ? args.project : process.cwd());
      const expect = typeof args.expect === "string" ? args.expect : undefined;
      const result = await verifyPinnedVersion(project, expect);
      console.log(result.message);
      process.exitCode = result.ok ? 0 : 2;
      return;
    }

    await help();
    process.exitCode = 2;
  } catch (err) {
    if (err instanceof ConfigValidationError) {
      console.error(err.message);
      process.exitCode = 2;
      return;
    }
    console.error(`EQES error: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 2;
  }
}

main();
