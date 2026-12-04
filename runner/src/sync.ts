import {
  copyFile,
  mkdir,
  readFile,
  writeFile,
  access,
  constants,
  stat
} from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export type SyncResult = {
  written: string[];
  skippedUnchanged: string[];
  conflicts: string[];
  preserved: string[];
};

function eqesRoot(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  return resolve(here, "..", "..");
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function sha256(path: string): Promise<string> {
  const buf = await readFile(path);
  return createHash("sha256").update(buf).digest("hex");
}

async function ensureDir(path: string): Promise<void> {
  await mkdir(path, { recursive: true });
}

/**
 * Idempotent sync of EQES-managed template files into a project.
 * - Identical content → skip
 * - Missing → write
 * - Different content without force → conflict (preserve local)
 * - force=true → overwrite after writing .eqes-backup sibling
 */
export async function syncProjectFiles(
  projectRoot: string,
  options: { force?: boolean; includeConfig?: boolean } = {}
): Promise<SyncResult> {
  const root = eqesRoot();
  const templateRoot = join(root, "templates", "project");
  const managedRelative = [
    ".cursor/rules/epilogik-quality.mdc",
    ".cursor/skills/epilogik-quality-engineering/SKILL.md",
    "scripts/qe.mjs",
    "tests/quality/README.md"
  ];
  if (options.includeConfig) managedRelative.push("epilogik-quality.yml");

  const result: SyncResult = {
    written: [],
    skippedUnchanged: [],
    conflicts: [],
    preserved: []
  };

  for (const rel of managedRelative) {
    const src = join(templateRoot, rel);
    const dest = join(projectRoot, rel);
    if (!(await exists(src))) continue;
    await ensureDir(dirname(dest));
    if (!(await exists(dest))) {
      await copyFile(src, dest);
      result.written.push(rel);
      continue;
    }
    const same = (await sha256(src)) === (await sha256(dest));
    if (same) {
      result.skippedUnchanged.push(rel);
      continue;
    }
    if (options.force) {
      const backupDir = join(projectRoot, ".eqes", "backups");
      await ensureDir(backupDir);
      const backup = join(backupDir, rel.replace(/[\\/]/g, "__"));
      await copyFile(dest, backup);
      await copyFile(src, dest);
      result.written.push(rel);
      result.preserved.push(relative(projectRoot, backup));
      continue;
    }
    result.conflicts.push(rel);
  }

  // Write pin manifest
  const version = (await readFile(join(root, "VERSION"), "utf8")).trim();
  const pinDir = join(projectRoot, ".eqes");
  await ensureDir(pinDir);
  const pinPath = join(pinDir, "pin.json");
  const pin = {
    version,
    syncedAt: new Date().toISOString(),
    source: root,
    managedFiles: managedRelative
  };
  await writeFile(pinPath, JSON.stringify(pin, null, 2) + "\n", "utf8");
  result.written.push(".eqes/pin.json");

  // Ignore generated EQES artifacts; pin.json remains committable.
  const gi = join(projectRoot, ".gitignore");
  if (await exists(gi)) {
    const text = await readFile(gi, "utf8");
    const lines = text.split(/\r?\n/).map((l) => l.trim());
    const needed = ["qe-results/", ".eqes/runner/", ".eqes/schemas/", ".eqes/VERSION", ".eqes/install.json"];
    const missing = needed.filter((n) => !lines.includes(n) && !lines.includes(n.replace(/\/$/, "")));
    if (missing.length) {
      const suffix = missing.join("\n") + "\n";
      await writeFile(gi, text.endsWith("\n") ? `${text}${suffix}` : `${text}\n${suffix}`, "utf8");
      result.written.push(`.gitignore (${missing.join(", ")})`);
    }
  }

  return result;
}

export async function installRunnerIntoProject(projectRoot: string): Promise<{
  version: string;
  runnerPath: string;
}> {
  const root = eqesRoot();
  const version = (await readFile(join(root, "VERSION"), "utf8")).trim();
  const runnerPath = join(root, "runner", "dist", "index.js");
  if (!(await exists(runnerPath))) throw new Error("Build the central Linux runner before installing the launcher.");
  await ensureDir(join(projectRoot, ".eqes"));
  await writeFile(join(projectRoot, ".eqes", "install.json"),
    JSON.stringify({ version, installedAt: new Date().toISOString(), resolution: "central" }, null, 2) + "\n");
  return { version, runnerPath };
}

export async function verifyPinnedVersion(projectRoot: string, expected?: string): Promise<{
  ok: boolean;
  pinned?: string;
  installed?: string;
  message: string;
}> {
  const pinPath = join(projectRoot, ".eqes", "pin.json");
  if (!(await exists(pinPath))) {
    return { ok: false, message: "No .eqes/pin.json — run `qe sync` or `qe install`." };
  }
  const pin = JSON.parse(await readFile(pinPath, "utf8")) as { version?: string };
  const want = expected ?? pin.version;
  if (!want || pin.version !== want) return { ok: false, pinned: pin.version, message: `Manifest pin ${pin.version ?? "(absent)"} differs from expected ${want ?? "(absent)"}.` };
  // Also compare against central VERSION when running from source
  const central = join(eqesRoot(), "VERSION");
  if (await exists(central)) {
    const centralVersion = (await readFile(central, "utf8")).trim();
    if (centralVersion !== want) {
      return {
        ok: false,
        pinned: expected,
        installed: centralVersion,
        message: `Workspace EQES ${centralVersion} does not match required pin ${expected}.`
      };
    }
  }
  return {
    ok: true,
    pinned: want,
    installed: want,
    message: `EQES ${want} pin verified.`
  };
}

export async function pathIsFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}
