import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { mkdir, mkdtemp, open, realpath } from "node:fs/promises";
import { isAbsolute, join, relative } from "node:path";
import { resolveSafeArtifactPath } from "../artifacts.js";
import { isPlaceholderCommand } from "../process.js";
import type { CheckResult } from "../types.js";
import { genericCommandAdapter } from "./generic.js";
import type { AdapterContext } from "./types.js";

export async function readRunArtifact(ctx: AdapterContext, name: string, startMs: number) {
  const root = ctx.evidenceDir!;
  if (isAbsolute(name) || name.includes("\\") || name.split("/").includes("..")) throw Error(`Invalid artifact path: ${name}`);
  const path = resolveSafeArtifactPath(root, name);
  if (await realpath(path) !== path) throw Error(`Linked artifact: ${name}`);
  const fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await fd.stat();
    if (!stat.isFile() || stat.nlink !== 1) throw Error(`Not an independent file: ${name}`);
    // Empty unique run directory is the primary freshness boundary. Also reject backdated copies.
    if (stat.mtimeMs < startMs - 1000 || stat.mtimeMs > Date.now() + 1000) throw Error(`Stale or future artifact: ${name}`);
    // Docker Desktop bind mounts can return a short successful pread (65,512
    // bytes in the AI JUnit regression). Only a zero-byte read means EOF.
    const bytes = Buffer.alloc(stat.size);
    for (let offset = 0; offset < bytes.length;) {
      const { bytesRead } = await fd.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) throw Error(`Incomplete artifact: ${name}`);
      offset += bytesRead;
    }
    const end = await fd.stat();
    if (end.size !== stat.size || end.mtimeMs !== stat.mtimeMs || end.ctimeMs !== stat.ctimeMs || end.nlink !== 1)
      throw Error(`Artifact changed during read: ${name}`);
    return {
      text: bytes.toString("utf8"),
      identity: { path: relative(ctx.projectRoot, path), sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length }
    };
  } finally { await fd.close(); }
}

export async function runWithEvidence(ctx: AdapterContext, inspect: (ctx: AdapterContext, base: CheckResult, start: number) => Promise<CheckResult>) {
  if (isPlaceholderCommand(ctx.command)) return genericCommandAdapter.run(ctx);
  await mkdir(ctx.artifactDir, { recursive: true });
  const evidenceDir = await mkdtemp(join(ctx.artifactDir, `${ctx.spec.id}-`));
  const scoped = { ...ctx, evidenceDir };
  const started = Date.now();
  const base = await genericCommandAdapter.run(scoped);
  if (base.status !== "PASS" && base.status !== "FAIL") return base;
  try {
    return await inspect(scoped, base, started);
  } catch (error) {
    return {
      ...base, status: base.status === "FAIL" ? "FAIL" as const : "BLOCKED" as const,
      reason: base.reason ?? "malformed_output", failureCategory: base.failureCategory ?? "malformed_output",
      summary: `${ctx.spec.id} evidence rejected: ${error instanceof Error ? error.message : String(error)}. ${base.summary}`,
      structured: { capability: ctx.spec.id, runId: ctx.runId, scope: ctx.scope, evidenceValid: false }
    };
  }
}
