#!/usr/bin/env node
/**
 * Idempotent EQES adoption for one project directory.
 * Usage: node scripts/adopt-project.mjs --project <path> [--write-config] [--force-config] [--config <file>]
 */
import { spawnSync } from "node:child_process";
import { access, copyFile, mkdir, readFile, writeFile, constants } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const eqesRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function argsOf(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const k = a.slice(2);
    const n = argv[i + 1];
    if (n && !n.startsWith("--")) {
      out[k] = n;
      i++;
    } else out[k] = true;
  }
  return out;
}

async function exists(p) {
  try {
    await access(p, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function ensureDir(p) {
  await mkdir(p, { recursive: true });
}

async function copyIfMissing(src, dest) {
  if (await exists(dest)) return "exists";
  await ensureDir(dirname(dest));
  await copyFile(src, dest);
  return "written";
}

const args = argsOf(process.argv.slice(2));
const project = resolve(args.project || process.cwd());
const writeConfig = Boolean(args["write-config"]);
const forceConfig = Boolean(args["force-config"]);

const runnerEntry = join(eqesRoot, "runner", "dist", "index.js");
if (!(await exists(runnerEntry))) {
  console.error("Build the runner first: cd runner && npm install && npm run build");
  process.exit(2);
}

const sync = spawnSync(process.execPath, [runnerEntry, "sync", "--project", project], {
  encoding: "utf8",
  cwd: eqesRoot
});
process.stdout.write(sync.stdout || "");
process.stderr.write(sync.stderr || "");

const install = spawnSync(process.execPath, [runnerEntry, "install", "--project", project], {
  encoding: "utf8",
  cwd: eqesRoot
});
process.stdout.write(install.stdout || "");
process.stderr.write(install.stderr || "");
if (install.status !== 0) process.exit(install.status ?? 2);

const launcherSrc = join(eqesRoot, "templates", "project", "scripts", "qe.mjs");
const launcherDest = join(project, "scripts", "qe.mjs");
console.log(`launcher: ${await copyIfMissing(launcherSrc, launcherDest)}`);

const docsDir = join(project, "docs");
await ensureDir(docsDir);
const docPath = join(docsDir, "eqes.md");
if (!(await exists(docPath))) {
  await copyFile(join(eqesRoot, "templates", "project", "docs", "eqes.md"), docPath);
  console.log("docs: written docs/eqes.md");
} else {
  console.log("docs: exists");
}

if (writeConfig || forceConfig) {
  const cfgPath = join(project, "epilogik-quality.yml");
  if ((await exists(cfgPath)) && !forceConfig) {
    console.log("config: exists (not overwritten; pass --force-config to replace)");
  } else if (args.config) {
    await copyFile(resolve(args.config), cfgPath);
    console.log("config: copied from --config");
  } else {
    console.log("config: provide --config <file> with a prepared epilogik-quality.yml");
  }
}

console.log(`Adoption complete for ${project}`);
