import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Identify the executable, not an unverified tag or a possibly dirty Git HEAD. */
export async function runtimeFingerprint(): Promise<string> {
  const dist = dirname(fileURLToPath(import.meta.url));
  const root = resolve(dist, "../..");
  const paths = ["VERSION", "runner/package.json", "runner/package-lock.json"];
  async function collect(dir: string, suffix: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) await collect(path, suffix);
      else if (entry.isFile() && path.endsWith(suffix)) paths.push(relative(root, path));
    }
  }
  await collect(dist, ".js");
  await collect(join(root, "schemas"), ".json");
  const hash = createHash("sha256");
  for (const path of paths.sort()) {
    const digest = createHash("sha256").update(await readFile(join(root, path))).digest("hex");
    hash.update(`${path}\0${digest}\n`);
  }
  return hash.digest("hex");
}
