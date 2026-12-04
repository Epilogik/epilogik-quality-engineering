#!/usr/bin/env node
/**
 * Project-local EQES launcher (Linux execution).
 * On Linux: native runner. On Windows/macOS: delegates to EQES host-qe (Linux container).
 */
import { access, readFile } from "node:fs/promises";
import { constants } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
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

async function resolveEqesRoot() {
  if (process.env.EQES_HOME && (await exists(join(process.env.EQES_HOME, "runner", "dist", "index.js")))) {
    return process.env.EQES_HOME;
  }
  let dir = projectRoot;
  for (let i = 0; i < 8; i++) {
    const candidate = join(dir, "epilogik-quality-engineering");
    if (await exists(join(candidate, "runner", "dist", "index.js"))) return candidate;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

const eqesRoot = await resolveEqesRoot();
if (!eqesRoot) {
  console.error(
    "EQES runner not found. Build epilogik-quality-engineering/runner, set EQES_HOME, then retry."
  );
  process.exit(2);
}

let pin = null;
try {
  pin = JSON.parse(await readFile(join(projectRoot, ".eqes", "pin.json"), "utf8")).version;
} catch {
  /* optional */
}

if (process.platform === "linux") {
  const runner = join(eqesRoot, "runner", "dist", "index.js");
  console.error(`EQES launcher → ${runner} (pin ${pin ?? "unknown"}; execution OS=linux)`);
  const child = spawn(process.execPath, [runner, ...process.argv.slice(2)], {
    cwd: projectRoot,
    stdio: "inherit",
    env: { ...process.env, EQES_HOME: eqesRoot, EQES_PROJECT_ROOT: projectRoot }
  });
  child.on("exit", (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    process.exit(code ?? 1);
  });
} else {
  const host = join(eqesRoot, "scripts", "host-qe.mjs");
  console.error(
    `EQES launcher → host-qe (pin ${pin ?? "unknown"}; host=${process.platform} → Linux container)`
  );
  const child = spawn(process.execPath, [host, "--project", projectRoot, ...process.argv.slice(2)], {
    cwd: projectRoot,
    stdio: "inherit",
    env: { ...process.env, EQES_HOME: eqesRoot }
  });
  child.on("exit", (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    process.exit(code ?? 1);
  });
}
