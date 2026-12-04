import { lstatSync, realpathSync } from "node:fs";
import { resolve, normalize, relative, isAbsolute, sep, dirname } from "node:path";

/**
 * Resolve an artifact path under a run root. Rejects traversal, absolute escapes, UNC,
 * and (when the path exists) symlink escapes outside the run root.
 */
export function resolveSafeArtifactPath(runRoot: string, candidate: string): string {
  if (!candidate || typeof candidate !== "string") {
    throw new Error("Empty artifact path");
  }
  const trimmed = candidate.trim();
  if (/^[a-zA-Z]:[\\/]/.test(trimmed) || trimmed.startsWith("\\\\") || trimmed.startsWith("//")) {
    throw new Error(`Absolute/UNC artifact path rejected: ${trimmed}`);
  }
  if (trimmed.includes("\0")) {
    throw new Error("NUL byte in artifact path");
  }
  const root = resolve(runRoot);
  const target = resolve(root, trimmed);
  const rel = relative(root, target);
  if (rel.startsWith("..") || isAbsolute(rel)) {
    throw new Error(`Path traversal rejected: ${trimmed}`);
  }

  // Walk existing ancestors; reject if any symlink resolves outside the run root.
  let cursor = target;
  while (isSameOrInside(root, cursor)) {
    try {
      const st = lstatSync(cursor);
      if (st.isSymbolicLink()) {
        const real = realpathSync(cursor);
        if (!isSameOrInside(root, real)) {
          throw new Error(`Symlink escape rejected: ${trimmed}`);
        }
      }
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code && code !== "ENOENT") {
        if (err instanceof Error && /Symlink escape/.test(err.message)) throw err;
        if (code !== "ENOENT") {
          /* ignore other lstat noise for missing parents */
        }
      }
      if (err instanceof Error && /Symlink escape/.test(err.message)) throw err;
    }
    const parent = dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }

  return normalize(target);
}

function isSameOrInside(parent: string, child: string): boolean {
  const p = resolve(parent);
  const c = resolve(child);
  if (p === c) return true;
  const rel = relative(p, c);
  return Boolean(rel) && !rel.startsWith("..") && !isAbsolute(rel);
}

export function isInsideDirectory(parent: string, child: string): boolean {
  const p = resolve(parent);
  const c = resolve(child);
  const rel = relative(p, c);
  return Boolean(rel) && !rel.startsWith("..") && !isAbsolute(rel);
}

export function toPortableRelative(fromDir: string, absolutePath: string): string {
  return relative(fromDir, absolutePath).split(sep).join("/");
}
