import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import type { ErrorObject } from "ajv";
import type { ProjectConfig, QualityMode } from "./types.js";
import { PROFILE_QUALITY, profileForType } from "./checks.js";

const require = createRequire(import.meta.url);
type ValidateFn = ((data: unknown) => boolean) & { errors?: ErrorObject[] | null };
const Ajv2020 = require("ajv/dist/2020.js") as new (opts?: object) => { compile(schema: object): ValidateFn };
const addFormats = require("ajv-formats") as (ajv: InstanceType<typeof Ajv2020>) => void;

function schemaPath(): string {
  // dist/config.js -> ../../schemas
  const here = dirname(fileURLToPath(import.meta.url));
  return resolve(here, "..", "..", "schemas", "epilogik-quality.schema.json");
}

export class ConfigValidationError extends Error {
  issues: string[];
  constructor(issues: string[]) {
    super(`EQES configuration invalid:\n- ${issues.join("\n- ")}`);
    this.issues = issues;
  }
}

export async function loadConfig(path: string): Promise<ProjectConfig> {
  const absolute = resolve(path);
  let raw: string;
  try {
    raw = await readFile(absolute, "utf8");
  } catch (err) {
    throw new Error(`Cannot read config at ${absolute}: ${err instanceof Error ? err.message : String(err)}`);
  }

  let parsed: unknown;
  try {
    parsed = parseYaml(raw, { merge: true });
  } catch (err) {
    throw new ConfigValidationError([
      `YAML parse error: ${err instanceof Error ? err.message : String(err)}`
    ]);
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ConfigValidationError(["Configuration root must be a YAML mapping/object."]);
  }

  const schemaRaw = await readFile(schemaPath(), "utf8");
  const schema = JSON.parse(schemaRaw);
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  const validate = ajv.compile(schema);
  if (!validate(parsed)) {
    const issues = (validate.errors ?? []).map((e: ErrorObject) => {
      const path = e.instancePath || "(root)";
      return `${path} ${e.message ?? "invalid"}`.trim();
    });
    throw new ConfigValidationError(issues.length ? issues : ["Schema validation failed."]);
  }

  const cfg = parsed as ProjectConfig;
  if (!cfg.commands) cfg.commands = {};
  if (!cfg.quality) cfg.quality = {};
  if (!cfg.gate_mode) cfg.gate_mode = "observe";
  if (!cfg.profile) cfg.profile = profileForType(cfg.application.type);

  // Merge profile defaults without overriding explicit project quality settings.
  const defaults = PROFILE_QUALITY[cfg.application.type] ?? PROFILE_QUALITY["backend"];
  cfg.quality = { ...defaults, ...cfg.quality };

  return cfg;
}

export function qualityModeForDimension(config: ProjectConfig, dimension: string): QualityMode {
  return config.quality?.[dimension] ?? "optional";
}

/**
 * Prefer per-check override, then dimension, then optional.
 * Missing keys must not silently become mandatory — profiles and project quality
 * declare requiredness explicitly (avoids library/web BLOCKED on NetArchTest).
 */
export function qualityModeForCheck(
  config: ProjectConfig,
  checkId: string,
  dimension: string
): QualityMode {
  const override = config.checks?.[checkId]?.required;
  if (override !== undefined) return override ? "required" : "optional";
  return config.quality?.[checkId] ?? config.quality?.[dimension] ?? "optional";
}

export function resolveConfigPath(arg?: string): string {
  return resolve(arg ?? "epilogik-quality.yml");
}

export function projectRootFromConfig(configPath: string): string {
  return dirname(resolve(configPath));
}

export async function loadRunnerVersion(): Promise<string> {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(here, "..", "..", "VERSION"),
    resolve(here, "..", "package.json")
  ];
  for (const candidate of candidates) {
    try {
      const text = await readFile(candidate, "utf8");
      if (candidate.endsWith("VERSION")) return text.trim();
      const pkg = JSON.parse(text) as { version?: string };
      if (pkg.version) return pkg.version;
    } catch {
      // try next
    }
  }
  return "0.0.0-dev";
}

export function eqesHomeCandidates(fromDir: string): string[] {
  const out: string[] = [];
  if (process.env.EQES_HOME) out.push(resolve(process.env.EQES_HOME));
  let dir = resolve(fromDir);
  for (let i = 0; i < 8; i++) {
    out.push(join(dir, "epilogik-quality-engineering"));
    out.push(join(dir, ".eqes", "runner-src"));
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return out;
}
