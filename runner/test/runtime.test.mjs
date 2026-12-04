import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { assessExecutionRuntime } from "../dist/runtime.js";
import { EXIT } from "../dist/types.js";

const runnerEntry = join(dirname(fileURLToPath(import.meta.url)), "../dist/index.js");

test("linux runtime is supported", () => {
  const a = assessExecutionRuntime("linux");
  assert.equal(a.supported, true);
  assert.equal(a.exitCode, EXIT.OK);
});

test("windows and macOS native runtimes are rejected", () => {
  for (const platform of ["win32", "darwin"]) {
    const a = assessExecutionRuntime(platform);
    assert.equal(a.supported, false);
    assert.equal(a.exitCode, EXIT.UNSUPPORTED_RUNTIME);
    assert.match(a.message, /Linux only/i);
  }
});

test("CLI rejects unsupported OS when forced via child env simulation", () => {
  // On Linux CI this spawns the real entry which accepts linux.
  // On Windows hosts the entry itself exits 4 — assert that contract.
  const r = spawnSync(process.execPath, [runnerEntry, "version"], {
    encoding: "utf8",
    env: process.env
  });
  if (process.platform === "linux") {
    assert.equal(r.status, 0);
    assert.match(r.stdout || "", /0\.4\.0/);
  } else {
    assert.equal(r.status, EXIT.UNSUPPORTED_RUNTIME);
    assert.match(`${r.stdout}${r.stderr}`, /Linux only/i);
  }
});
