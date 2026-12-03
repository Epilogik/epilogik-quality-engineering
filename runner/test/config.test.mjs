import test from "node:test";
import assert from "node:assert/strict";
import { writeFile, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadConfig, ConfigValidationError } from "../dist/config.js";

const dir = join(tmpdir(), `eqes-config-${process.pid}`);

test("valid config loads with yaml parser", async () => {
  await mkdir(dir, { recursive: true });
  const path = join(dir, "epilogik-quality.yml");
  await writeFile(
    path,
    `standard: EQES
standard_version: "1.0"
eqes:
  version: "0.2.0"
application:
  name: sample
  type: api
commands:
  lint: "echo lint"
  unit: "echo unit"
quality:
  functional: required
  accessibility: not_applicable
`
  );
  const cfg = await loadConfig(path);
  assert.equal(cfg.application.name, "sample");
  assert.equal(cfg.eqes.version, "0.2.0");
  assert.equal(cfg.gate_mode, "observe");
});

test("invalid config fails schema with actionable errors", async () => {
  const path = join(dir, "bad.yml");
  await writeFile(
    path,
    `standard: NOT_EQES
standard_version: "1.0"
application:
  name: x
  type: no-such-type
commands: {}
quality: {}
`
  );
  await assert.rejects(() => loadConfig(path), (err) => err instanceof ConfigValidationError);
});

test("cleanup", async () => {
  await rm(dir, { recursive: true, force: true });
});
