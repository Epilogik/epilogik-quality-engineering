// Offline validators for repository-owned inputs. No workflow steps or Compose
// commands execute; the only subprocess parses Bash on stdin with -n.
import { spawnSync } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, join } from "node:path";
import { parse } from "yaml";
import type { ValidateFunction } from "ajv";

type Mapping = Record<string, unknown>;
function mapping(value: unknown, label: string): Mapping {
  if (!value || Array.isArray(value) || typeof value !== "object") throw Error(`${label}: expected mapping`);
  return value as Mapping;
}

function text(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) throw Error(`${label}: expected nonempty string`);
  return value;
}

async function* files(dir: string, match: RegExp): AsyncGenerator<string> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* files(path, match);
    else if (entry.isFile() && match.test(entry.name)) yield path;
  }
}

async function validateFixtures(schemaPath: string, dir: string): Promise<number> {
  const require = createRequire(import.meta.url);
  const ajv = new (require("ajv/dist/2020.js"))({ strict: true });
  require("ajv-formats")(ajv);
  const validate: ValidateFunction = ajv.compile(JSON.parse(await readFile(schemaPath, "utf8")));
  let count = 0;
  for await (const path of files(dir, /\.json$/i)) {
    const data: unknown = JSON.parse(await readFile(path, "utf8"));
    if (!validate(data)) throw Error(`${path}: ${ajv.errorsText(validate.errors)}`);
    console.log(`Validated ${path} against ${schemaPath}`);
    count++;
  }
  return count;
}

function validateCompose(doc: Mapping, path: string): number {
  const services = mapping(doc.services, `${path}: services`);
  const names = Object.keys(services);
  if (!names.length) throw Error(`${path}: empty services`);
  for (const [name, raw] of Object.entries(services)) {
    const service = mapping(raw, `${path}: services.${name}`);
    if (service.image === undefined && service.build === undefined && service.extends === undefined) {
      throw Error(`${path}: ${name} has no image, build or extends`);
    }
    if (service.image !== undefined) text(service.image, `${path}: ${name}.image`);
    if (service.depends_on !== undefined) {
      const deps = Array.isArray(service.depends_on) ? service.depends_on : Object.keys(mapping(service.depends_on, "depends_on"));
      for (const dep of deps) if (!names.includes(dep)) throw Error(`${path}: ${name} depends on undeclared service ${dep}`);
    }
  }
  return names.length;
}

function validateComposite(doc: Mapping, path: string): number {
  text(doc.name, `${path}: name`);
  const runs = mapping(doc.runs, `${path}: runs`);
  if (runs.using !== "composite" || !Array.isArray(runs.steps) || !runs.steps.length) {
    throw Error(`${path}: expected nonempty composite runs.steps`);
  }
  const inputs = mapping(doc.inputs ?? {}, "inputs");
  const ids = new Set<string>();
  for (const [index, raw] of runs.steps.entries()) {
    const where = `${path}: step ${index + 1}`;
    const step = mapping(raw, where);
    if (step.id !== undefined) {
      const id = text(step.id, `${where}.id`);
      if (ids.has(id)) throw Error(`${where}: duplicate step id ${id}`);
      ids.add(id);
    }
    if ((step.run === undefined) === (step.uses === undefined)) throw Error(`${where}: specify exactly one of run/uses`);
    if (step.uses !== undefined) { text(step.uses, `${where}.uses`); continue; }
    const shell = text(step.shell, `${where}.shell`);
    const body = text(step.run, `${where}.run`);
    for (const [, input] of body.matchAll(/\$\{\{\s*inputs\.([\w-]+)/g)) {
      if (!Object.hasOwn(inputs, input)) throw Error(`${where}: undeclared input ${input}`);
    }
    if (shell !== "bash") throw Error(`${where}: unsupported shell for syntax validation: ${shell}`);
    // Replace actions expressions with literal inert text for syntax parsing only.
    const result = spawnSync("bash", ["--noprofile", "--norc", "-n"], {
      input: body.replace(/\$\{\{[^}]*\}\}/g, "EQES_EXPRESSION"), encoding: "utf8", timeout: 5000
    });
    if (result.error || result.status !== 0) throw Error(`${where}: Bash syntax validation failed`);
  }
  for (const [name, raw] of Object.entries(mapping(doc.outputs ?? {}, `${path}: outputs`))) {
    const value = text(mapping(raw, name).value, `${path}: outputs.${name}.value`);
    for (const [, id] of value.matchAll(/\bsteps\.([\w-]+)\.outputs\b/g)) {
      if (!ids.has(id)) throw Error(`${path}: output ${name} refers to unknown step ${id}`);
    }
  }
  return runs.steps.length;
}

async function main([mode, source, fixtures]: string[]): Promise<void> {
  let count = 0;
  if (mode === "json-schema-fixtures" && source && fixtures) {
    count = await validateFixtures(source, fixtures);
  } else if ((mode === "compose-services" || mode === "composite-actions") && source) {
    for await (const path of files(source, mode === "compose-services" ? /\.ya?ml$/i : /^action\.ya?ml$/i)) {
      let doc: Mapping;
      try { doc = mapping(parse(await readFile(path, "utf8"), { merge: true }), path); }
      catch { throw Error(`${path}: invalid YAML mapping`); }
      const n = mode === "compose-services" ? validateCompose(doc, path) : validateComposite(doc, path);
      console.log(`Validated ${path}: ${n} ${mode === "compose-services" ? "services" : "composite steps"}`);
      count++;
    }
  } else throw Error(`Usage: ${basename(process.argv[1]!)} json-schema-fixtures <schema> <dir> | compose-services|composite-actions <dir>`);
  if (!count) throw Error(`${mode}: no applicable inputs; refusing to pass`);
  console.log(`${mode}: validated ${count} input file(s)`);
}

main(process.argv.slice(2)).catch((error: Error) => { console.error(error.message); process.exitCode = 1; });
