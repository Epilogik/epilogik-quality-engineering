#!/usr/bin/env node
// Static inventory only. This never runs a consumer command or certifies its evidence.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { loadConfig, qualityModeForCheck } from "../runner/dist/config.js";
import { DEFAULT_CHECKS } from "../runner/dist/checks.js";
import { analyzeConfiguration } from "../runner/dist/config-diagnostics.js";
import { knownAdapterIds } from "../runner/dist/adapters/index.js";
import { incompatibleCapability, knownNoEvidenceReason } from "../runner/dist/semantic-command.js";

if (process.platform !== "linux") throw Error("Run the command audit with Linux EQES.");
const paths = process.argv.slice(2);
if (!paths.length) throw Error("Supply one epilogik-quality.yml per consumer.");
const consumers = [];
for (const path of paths.sort()) {
  const raw = await readFile(path);
  const c = await loadConfig(path);
  let scripts = {};
  try { scripts = JSON.parse(await readFile(join(dirname(path), "package.json"), "utf8")).scripts ?? {}; }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  const commands = Object.entries(c.commands).map(([id, command]) => {
    const spec = DEFAULT_CHECKS.find((s) => s.commandKey === id);
    const adapter = c.checks?.[id]?.adapter ?? spec?.adapter ?? "generic-command";
    const mode = spec ? qualityModeForCheck(c, spec.id, spec.dimension) : null;
    const npm = /^npm (?:run ([\w:-]+)|(test))(?:\s|$)/.exec(command);
    const npmScript = npm ? scripts[npm[1] ?? npm[2]] : undefined;
    return {
      id, mode, adapter, command, npmScript,
      knownInvalid: incompatibleCapability(id, command, adapter) ?? knownNoEvidenceReason(command) ??
        (npmScript && (incompatibleCapability(id, npmScript, adapter) ?? knownNoEvidenceReason(npmScript))) ?? null
    };
  });
  consumers.push({
    name: c.application.name, config: path, configSha256: createHash("sha256").update(raw).digest("hex"),
    commands, diagnostics: analyzeConfiguration(c, knownAdapterIds(), "release").filter((d) => d.code !== "EQES_NOT_APPLICABLE_REASON")
  });
}
if (new Set(consumers.map((c) => c.name)).size !== consumers.length) throw Error("Duplicate consumer");
console.log(JSON.stringify({
  inspected: consumers.length,
  mandatoryKnownInvalid: consumers.flatMap((c) => c.commands.filter((k) => k.mode === "required" && k.knownInvalid).map((k) => `${c.name}:${k.id}`)),
  consumers
}, null, 2));
