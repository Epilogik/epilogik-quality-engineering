#!/usr/bin/env node
/**
 * Project-local EQES launcher.
 * Resolves the pinned runner without hardcoding developer machine paths.
 *
 * Resolution order:
 * 1. EQES_HOME/runner/dist/index.js
 * 2. .eqes/runner/dist/index.js (installed pin)
 * 3. Walk parents for epilogik-quality-engineering/runner/dist/index.js (workspace)
 */
import { access, readFile } from "node:fs/promises";
import { constants } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawn } from "node:child_process";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

async function exists(path) {
  try {
    await access(path, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function resolveRunner() {
  const candidates = [];
  if (process.env.EQES_HOME) {
    candidates.push(join(process.env.EQES_HOME, "runner", "dist", "index.js"));
  }
  candidates.push(join(projectRoot, ".eqes", "runner", "dist", "index.js"));

  let dir = projectRoot;
  for (let i = 0; i < 8; i++) {
    candidates.push(join(dir, "epilogik-quality-engineering", "runner", "dist", "index.js"));
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }

  for (const candidate of candidates) {
    if (await exists(candidate)) return candidate;
  }
  return null;
}

async function expectedPin() {
  try {
    const pin = JSON.parse(await readFile(join(projectRoot, ".eqes", "pin.json"), "utf8"));
    return pin.version ?? null;
  } catch {
    try {
      const { parse } = await import("yaml");
      const raw = await readFile(join(projectRoot, "epilogik-quality.yml"), "utf8");
      const cfg = parse(raw);
      return cfg?.eqes?.version ?? null;
    } catch {
      return null;
    }
  }
}

const runner = await resolveRunner();
if (!runner) {
  console.error(
    "EQES runner not found. From the workspace: build epilogik-quality-engineering/runner, then run:\n" +
      "  node <eqes>/runner/dist/index.js install --project .\n" +
      "Or set EQES_HOME to the central repository path."
  );
  process.exit(2);
}

const pin = await expectedPin();
if (pin) {
  // Best-effort version echo; full verify happens inside the runner.
  console.error(`EQES launcher → ${runner} (pin ${pin})`);
} else {
  console.error(`EQES launcher → ${runner}`);
}

const child = spawn(process.execPath, [runner, ...process.argv.slice(2)], {
  cwd: projectRoot,
  stdio: "inherit",
  env: {
    ...process.env,
    EQES_PROJECT_ROOT: projectRoot
  }
});

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
