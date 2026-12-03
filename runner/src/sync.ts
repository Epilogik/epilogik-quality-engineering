import {
  copyFile,
  mkdir,
  readFile,
  writeFile,
  access,
  constants,
  readdir,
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

async function listFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  async function walk(current: string) {
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) await walk(full);
      else out.push(full);
    }
  }
  if (await exists(dir)) await walk(dir);
  return out;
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
  const destRoot = join(projectRoot, ".eqes", "runner");
  await ensureDir(destRoot);

  // Copy built runner dist + package metadata + schemas needed at runtime
  const runnerSrc = join(root, "runner");
  const distSrc = join(runnerSrc, "dist");
  if (!(await exists(distSrc))) {
    throw new Error("Runner dist/ missing. Build with: cd runner && npm install && npm run build");
  }

  // Copy dist files
  const distFiles = await listFiles(distSrc);
  for (const file of distFiles) {
    const rel = relative(distSrc, file);
    const dest = join(destRoot, "dist", rel);
    await ensureDir(dirname(dest));
    await copyFile(file, dest);
  }

  // package.json for local execution metadata
  await copyFile(join(runnerSrc, "package.json"), join(destRoot, "package.json"));
  // node_modules: prefer npm install --omit=dev in dest for portability
  // For workspace installs we also copy schemas next to runner
  const schemaSrc = join(root, "schemas");
  for (const file of await listFiles(schemaSrc)) {
    const rel = relative(schemaSrc, file);
    const dest = join(destRoot, "schemas", rel);
    await ensureDir(dirname(dest));
    await copyFile(file, dest);
  }
  await copyFile(join(root, "VERSION"), join(destRoot, "VERSION"));

  // Rewrite schema path expectation: when running from .eqes/runner/dist, schemas are at ../schemas
  // Our config.ts looks at ../../schemas from dist — adjust by also placing schemas two levels up pattern.
  // dist/config.js -> .. = runner, ../.. = .eqes — so put schemas under .eqes/schemas as well? 
  // Better: place schemas at .eqes/schemas AND keep a shim.
  // Simplest fix: also copy schemas to join(destRoot, '..', 'schemas') wait.
  // config path: resolve(here, "..", "..", "schemas") from dist/config.js:
  //   here = .eqes/runner/dist
  //   ../.. = .eqes
  // so schemas must live at .eqes/schemas
  const eqesSchemas = join(projectRoot, ".eqes", "schemas");
  for (const file of await listFiles(schemaSrc)) {
    const rel = relative(schemaSrc, file);
    const dest = join(eqesSchemas, rel);
    await ensureDir(dirname(dest));
    await copyFile(file, dest);
  }
  // And VERSION at .eqes/VERSION for loadRunnerVersion candidates
  await copyFile(join(root, "VERSION"), join(projectRoot, ".eqes", "VERSION"));

  const marker = {
    version,
    installedAt: new Date().toISOString(),
    source: root
  };
  await writeFile(join(projectRoot, ".eqes", "install.json"), JSON.stringify(marker, null, 2) + "\n");

  return { version, runnerPath: join(destRoot, "dist", "index.js") };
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
  const installedPath = join(projectRoot, ".eqes", "VERSION");
  let installed: string | undefined;
  if (await exists(installedPath)) {
    installed = (await readFile(installedPath, "utf8")).trim();
  }
  const want = expected ?? pin.version;
  if (!want) return { ok: false, message: "Pin file missing version." };
  if (installed && installed !== want) {
    return {
      ok: false,
      pinned: want,
      installed,
      message: `Installed EQES ${installed} does not match pin ${want}. Re-run install.`
    };
  }
  // Also compare against central VERSION when running from source
  const central = join(eqesRoot(), "VERSION");
  if (await exists(central)) {
    const centralVersion = (await readFile(central, "utf8")).trim();
    if (expected && centralVersion !== expected) {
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
    installed: installed ?? want,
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
