#!/usr/bin/env node
import { resolve } from "node:path";
import { loadConfig, resolveConfigPath, projectRootFromConfig, ConfigValidationError, loadRunnerVersion } from "./config.js";
import { exitCodeForGate } from "./gates.js";
import { runScope } from "./runner.js";
import { syncProjectFiles, installRunnerIntoProject, verifyPinnedVersion } from "./sync.js";
import { isPlaceholderCommand } from "./process.js";
import { checksForScope } from "./checks.js";
import { qualityModeForCheck } from "./config.js";
import type { GateMode, Scope } from "./types.js";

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
  qe test    --config <path> --scope <quick|feature|regression|release> [--target <name>] [--gate-mode observe|enforce]
  qe sync    --project <path> [--force] [--include-config]
  qe install --project <path>
  qe version
  qe verify-pin --project <path> [--expect <version>]

Reports are written to qe-results/ by default.
Required checks that are missing or unconfigured are BLOCKED, never PASS.
Invalid configuration yields a nonzero exit code.`);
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

  for (const spec of checksForScope("release")) {
    const mode = qualityModeForCheck(config, spec.id, spec.dimension);
    if (mode !== "required") continue;
    const cmd = config.commands?.[spec.commandKey];
    if (isPlaceholderCommand(cmd)) {
      issues.push(`${spec.id}: required command "${spec.commandKey}" is missing or placeholder`);
    }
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
    gateModeOverride
  });

  console.log(`EQES gate: ${report.gate} (${report.gateMode})`);
  console.log(`Reason: ${report.gateReason}`);
  if (report.score !== null) console.log(`Informational score: ${report.score}`);
  console.log(`Report JSON: ${jsonPath}`);
  if (htmlPath) console.log(`Report HTML: ${htmlPath}`);
  if (schemaIssues.length) {
    console.error(`Report schema validation issues:\n- ${schemaIssues.join("\n- ")}`);
  }
  for (const c of report.checks) {
    const tag = c.required ? "required" : "optional";
    console.log(`${c.status.padEnd(16)} ${c.id} [${tag}] (${c.adapter})`);
  }
  if (schemaIssues.length) return 2;
  return exitCodeForGate(report.gate, report.gateMode);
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
      // Install runtime deps for the copied runner
      const { spawnSync } = await import("node:child_process");
      const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
      const npm = spawnSync(npmCmd, ["install", "--omit=dev"], {
        cwd: resolve(project, ".eqes", "runner"),
        encoding: "utf8",
        shell: false,
        windowsHide: true
      });
      if (npm.status !== 0) {
        console.error(npm.stderr || npm.stdout);
        throw new Error("npm install failed for .eqes/runner");
      }
      console.log(`Installed EQES ${installed.version}`);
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
