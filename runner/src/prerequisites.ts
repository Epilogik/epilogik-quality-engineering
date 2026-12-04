import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { PrerequisiteResult } from "./types.js";

export type ToolProbe = { id: string; detected: string | null; version: string | null };

export type StructuredPrerequisite = {
  tool: string;
  version?: string;
  required?: boolean;
};

function probe(command: string, args: string[]): ToolProbe {
  try {
    const result = spawnSync(command, args, {
      encoding: "utf8",
      windowsHide: true,
      timeout: 8_000
    });
    if (result.error || result.signal || result.status !== 0) {
      return { id: command, detected: null, version: null };
    }
    const out = `${result.stdout || ""}${result.stderr || ""}`.trim().split(/\r?\n/)[0] || "";
    const ver = out.match(/(\d+\.\d+\.\d+(?:\.\d+)?|\d+\.\d+)/)?.[1] ?? (out || null);
    return { id: command, detected: out || command, version: ver };
  } catch {
    return { id: command, detected: null, version: null };
  }
}

function parseSemVer(v: string | null): { major: number; minor: number; patch: number; full: string } | null {
  if (!v) return null;
  const m = v.replace(/^v/, "").match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2] ?? 0),
    patch: Number(m[3] ?? 0),
    full: v.replace(/^v/, "")
  };
}

function compare(a: { major: number; minor: number; patch: number }, b: { major: number; minor: number; patch: number }): number {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  return a.patch - b.patch;
}

/** Evaluate a simple range like ">=10", ">=10.0.0 <11.0.0", "^10", "10". */
export function satisfiesVersion(detected: string, constraint: string): boolean {
  const d = parseSemVer(detected);
  if (!d) return false;
  const c = constraint.trim();
  if (/^\d+$/.test(c)) return d.major >= Number(c);
  if (/^\d+\.\d+/.test(c) && !/[<>=^~]/.test(c)) {
    const want = parseSemVer(c)!;
    return compare(d, want) >= 0;
  }
  const gte = c.match(/>=\s*(\d+(?:\.\d+){0,2})/);
  const lt = c.match(/<\s*(\d+(?:\.\d+){0,2})/);
  const caret = c.match(/^\^\s*(\d+(?:\.\d+){0,2})$/);
  if (caret) {
    const base = parseSemVer(caret[1])!;
    const nextMajor = { major: base.major + 1, minor: 0, patch: 0 };
    return compare(d, base) >= 0 && compare(d, nextMajor) < 0;
  }
  if (gte) {
    const min = parseSemVer(gte[1])!;
    if (compare(d, min) < 0) return false;
  }
  if (lt) {
    const max = parseSemVer(lt[1])!;
    if (compare(d, max) >= 0) return false;
  }
  if (gte || lt) return true;
  return false;
}

/**
 * Legacy shorthands:
 * - node20 / node22 → major >= N
 * - dotnet10 / dotnet8 → major >= N
 * - node>=20 / dotnet>=10 → range
 * - docker, python, playwright-chromium → presence
 */
export function normalizePrerequisiteDeclaration(
  declared: string | StructuredPrerequisite
): { tool: string; versionConstraint?: string; required: boolean; declared: string } {
  if (typeof declared !== "string") {
    return {
      tool: declared.tool.toLowerCase(),
      versionConstraint: declared.version,
      required: declared.required !== false,
      declared: `${declared.tool}${declared.version ? `@${declared.version}` : ""}`
    };
  }
  const raw = declared.trim();
  const lower = raw.toLowerCase();

  const majorOnly = lower.match(/^(node|dotnet|python)[@-]?(\d+)$/);
  if (majorOnly) {
    return {
      tool: majorOnly[1]!,
      versionConstraint: `>=${majorOnly[2]}`,
      required: true,
      declared: raw
    };
  }

  const ranged = lower.match(/^(node|dotnet|python)\s*(>=|<|\^)\s*(.+)$/);
  if (ranged) {
    return {
      tool: ranged[1]!,
      versionConstraint: `${ranged[2]}${ranged[3]}`.replace(/\s+/g, ""),
      required: true,
      declared: raw
    };
  }

  const gteCompact = lower.match(/^(node|dotnet|python)>=(.+)$/);
  if (gteCompact) {
    return {
      tool: gteCompact[1]!,
      versionConstraint: `>=${gteCompact[2]}`,
      required: true,
      declared: raw
    };
  }

  if (["docker", "dotnet", "python", "playwright", "playwright-chromium", "node"].includes(lower)) {
    return { tool: lower === "playwright-chromium" ? "playwright" : lower, required: true, declared: raw };
  }

  return { tool: lower, required: true, declared: raw, versionConstraint: undefined };
}

export function evaluateRequirement(
  declared: string | StructuredPrerequisite,
  probes: Record<string, ToolProbe>,
  options?: { projectRoot?: string }
): PrerequisiteResult {
  const norm = normalizePrerequisiteDeclaration(declared);
  const knownTools = new Set(["node", "dotnet", "docker", "docker-api", "docker-cli", "python", "pytest", "pyright", "coverage", "ruff", "pip", "playwright", "npm"]);

  if (!knownTools.has(norm.tool)) {
    // Mandatory unrecognized prerequisite must NOT silently SKIP as success.
    return {
      id: norm.tool,
      declared: norm.declared,
      status: norm.required ? "FAIL" : "SKIPPED",
      expected: "recognized tool constraint",
      summary: `Unrecognized mandatory prerequisite "${norm.declared}". Use node20, node>=20, dotnet10, dotnet>=10, docker, python, playwright-chromium, or structured {tool,version}.`
    };
  }

  if (norm.tool === "dotnet" && options?.projectRoot) {
    const effective = resolveEffectiveDotnetSdk(options.projectRoot, probes.dotnet);
    if (!effective.version) {
      return {
        id: "dotnet",
        declared: norm.declared,
        status: norm.required ? "BLOCKED" : "SKIPPED",
        expected: norm.versionConstraint ?? "dotnet present",
        summary: `NET SDK not detected from ${options.projectRoot}. ${effective.detail}`
      };
    }
    if (norm.versionConstraint && !satisfiesVersion(effective.version, norm.versionConstraint)) {
      return {
        id: "dotnet",
        declared: norm.declared,
        status: norm.required ? "FAIL" : "SKIPPED",
        expected: norm.versionConstraint,
        detected: effective.version,
        summary: `Effective .NET SDK ${effective.version} does not satisfy ${norm.versionConstraint}. ${effective.detail}`
      };
    }
    return {
      id: "dotnet",
      declared: norm.declared,
      status: "PASS",
      expected: norm.versionConstraint ?? "dotnet present",
      detected: effective.version,
      summary: `Effective .NET SDK ${effective.version} satisfies "${norm.declared}". ${effective.detail}`
    };
  }

  const probeKey = norm.tool === "node" ? "node" : norm.tool;
  const p = probes[probeKey];
  const version = norm.tool === "node" ? (p?.version ?? process.version.replace(/^v/, "")) : p?.version;

  if (!p?.detected && norm.tool !== "node") {
    return {
      id: norm.tool,
      declared: norm.declared,
      status: norm.required ? "BLOCKED" : "SKIPPED",
      expected: norm.versionConstraint ?? `${norm.tool} present`,
      summary: norm.tool === "docker-api" || norm.tool === "docker"
        ? `Docker Engine API did not answer GET /version on an accessible Unix socket. CLI presence alone is insufficient.`
        : `Tool "${norm.tool}" was not detected.`
    };
  }

  if (norm.versionConstraint) {
    const detected = version ?? (norm.tool === "node" ? process.version.replace(/^v/, "") : null);
    if (!detected || !satisfiesVersion(detected, norm.versionConstraint)) {
      return {
        id: norm.tool,
        declared: norm.declared,
        status: norm.required ? "FAIL" : "SKIPPED",
        expected: norm.versionConstraint,
        detected: detected ?? undefined,
        summary: `${norm.tool} ${detected ?? "(missing)"} does not satisfy ${norm.versionConstraint} (declaration "${norm.declared}").`
      };
    }
    return {
      id: norm.tool,
      declared: norm.declared,
      status: "PASS",
      expected: norm.versionConstraint,
      detected,
      summary: `${norm.tool} ${detected} satisfies "${norm.declared}".`
    };
  }

  return {
    id: norm.tool,
    declared: norm.declared,
    status: "PASS",
    expected: `${norm.tool} present`,
    detected: version ?? p?.detected ?? undefined,
    summary: `Detected ${norm.tool}: ${version ?? p?.detected}.`
  };
}

export function resolveEffectiveDotnetSdk(
  projectRoot: string,
  globalProbe?: ToolProbe
): { version: string | null; detail: string } {
  const root = resolve(projectRoot);
  const globalJson = join(root, "global.json");
  let pinned: string | null = null;
  if (existsSync(globalJson)) {
    try {
      const raw = JSON.parse(readFileSync(globalJson, "utf8")) as { sdk?: { version?: string } };
      pinned = raw.sdk?.version ?? null;
    } catch {
      return { version: null, detail: "global.json present but unreadable." };
    }
  }

  const listed = spawnSync("dotnet", ["--list-sdks"], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
    timeout: 8_000
  });
  const sdks = (listed.stdout || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.match(/^(\d+\.\d+\.\d+)/)?.[1])
    .filter((v): v is string => Boolean(v));

  const effective = spawnSync("dotnet", ["--version"], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
    timeout: 8_000
  });
  const fromCwd = effective.status === 0 ? (effective.stdout || "").trim() || null : null;

  const detailParts = [
    pinned ? `global.json pins ${pinned}` : "no global.json pin",
    sdks.length ? `installed SDKs: ${sdks.slice(0, 8).join(", ")}${sdks.length > 8 ? "…" : ""}` : "no SDKs listed",
    fromCwd ? `dotnet --version (cwd) = ${fromCwd}` : "dotnet --version failed"
  ];
  return { version: fromCwd, detail: detailParts.join("; ") };
}

export function probeDockerApi(host = process.env.DOCKER_HOST ?? "unix:///var/run/docker.sock"): ToolProbe {
  const missing = { id: "docker-api", detected: null, version: null };
  if (!host.startsWith("unix:///")) return missing;
  // Query the same API as Testcontainers without requiring a docker binary. Bounds
  // response size, socket time and total child runtime; classifies permission errors as absent.
  const result = probe(process.execPath, ["-e", `
    const req = require("node:http").get({agent:false,socketPath:process.argv[1],path:"/version",timeout:3000}, r=>{
      let body="";
      r.on("data",chunk=>{body+=chunk;if(body.length>65536)process.exit(1)});
      r.on("end",()=>{try{const v=JSON.parse(body);
        const version = /^[0-9]+[.][0-9]+/;
        if(r.statusCode!==200 || !version.test(v.ApiVersion) || !version.test(v.Version))process.exit(1);
        console.log(v.Version+" (Engine API "+v.ApiVersion+")")
      }catch{process.exit(1)}});
    });
    req.on("error",()=>process.exit(1));req.on("timeout",()=>process.exit(1));`,
    host.slice("unix://".length)]);
  return { ...result, id: "docker-api" };
}

export function collectToolProbes(ids: string[] = ["node", "npm", "dotnet", "docker-cli", "docker-api", "python", "playwright"], projectRoot = process.cwd()): Record<string, ToolProbe> {
  const probes: Record<string, ToolProbe> = {};
  for (const id of new Set(ids)) {
    if (id === "node") probes[id] = { id, detected: process.version, version: process.versions.node };
    else if (id === "docker-api" || id === "docker") probes[id] = probeDockerApi();
    else if (id === "docker-cli") probes[id] = probe("docker", ["--version"]);
    else if (id === "playwright") probes[id] = probe(process.execPath, ["-e", `
      const {createRequire}=require("node:module"),r=createRequire(process.argv[1]);
      require("node:fs").accessSync(r("playwright").chromium.executablePath(),require("node:fs").constants.X_OK);
      console.log(r("playwright/package.json").version);`, join(projectRoot, "package.json")]);
    else if (["pytest", "ruff", "pyright", "coverage", "pip"].includes(id)) {
      probes[id] = probe("python", ["-c", "import importlib.metadata as m,sys; print(m.version(sys.argv[1]))", id]);
    } else if (["npm", "dotnet", "python"].includes(id)) probes[id] = probe(id, ["--version"]);
  }
  return probes;
}

export function evaluatePrerequisites(
  requires: Array<string | StructuredPrerequisite> | undefined,
  options?: { projectRoot?: string }
): PrerequisiteResult[] {
  const declared = requires ?? [];
  const probes = collectToolProbes(declared.map((r) => normalizePrerequisiteDeclaration(r).tool), options?.projectRoot);
  const results = declared.map((r) => evaluateRequirement(r, probes, options));
  if (process.env.EQES_RESTORE_FAILED) {
    results.push({ id: "restore", declared: "isolated dependency restore", status: "BLOCKED", summary: "Dependency restoration failed before checks. Inspect the host launcher restore output." });
  }
  return results;
}
