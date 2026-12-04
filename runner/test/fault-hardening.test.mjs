import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, writeFile, readFile, symlink, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { resolveSafeArtifactPath } from "../dist/artifacts.js";
import { aggregateUniqueTests } from "../dist/unique-tests.js";
import { assertCompatibleBuildReuse, hashPayload } from "../dist/build-reuse.js";
import { loadConfig } from "../dist/config.js";
import { runScope } from "../dist/runner.js";

async function fixture(name, yml, scripts = {}) {
  const root = join(tmpdir(), `eqes-fault-${name}-${process.pid}-${Date.now()}`);
  await mkdir(root, { recursive: true });
  for (const [file, body] of Object.entries(scripts)) {
    await writeFile(join(root, file), body, "utf8");
  }
  await writeFile(join(root, "epilogik-quality.yml"), yml, "utf8");
  return root;
}

const quickYml = (lintCmd, unitCmd) => `standard: EQES
standard_version: "1.0"
eqes:
  version: "0.4.0"
application:
  name: fault-fixture
  type: api
gate_mode: observe
commands:
  lint: "${lintCmd}"
  unit: "${unitCmd}"
quality:
  functional: required
  accessibility: not_applicable
  visual: not_applicable
  responsive: not_applicable
  performance: not_applicable
  security: not_applicable
  contracts: not_applicable
  reliability: not_applicable
  typecheck: not_applicable
  boundaries: not_applicable
reporting:
  directory: qe-results
  formats: [json]
`;

test("HARD-11: intentional shared_evidence overlaps do not inflate unique counts; unintended overlaps are reported", () => {
  const intentional = aggregateUniqueTests(
    [
      { checkId: "architecture", testKey: "t1|LayerA" },
      { checkId: "boundaries", testKey: "t1|LayerA" },
      { checkId: "unit", testKey: "t2|UnitOnly" }
    ],
    {
      architecture: ["boundaries"],
      boundaries: ["architecture"]
    }
  );
  assert.equal(intentional.uniqueCount, 2);
  assert.equal(intentional.intentionalShared, 1);
  assert.equal(intentional.unintendedOverlaps.length, 0);

  const bad = aggregateUniqueTests(
    [
      { checkId: "unit", testKey: "dup|Same" },
      { checkId: "lint", testKey: "dup|Same" }
    ],
    {}
  );
  assert.equal(bad.uniqueCount, 1);
  assert.equal(bad.unintendedOverlaps.length, 1);
  assert.deepEqual(bad.unintendedOverlaps[0].checks, ["lint", "unit"]);
});

test("HARD-16: symlink escape outside artifact root is rejected", async () => {
  if (process.platform === "win32") {
    // Symlink creation on Windows often requires elevation; Linux runner is authoritative.
    return;
  }
  const root = join(tmpdir(), `eqes-sym-${process.pid}-${Date.now()}`);
  const outside = join(tmpdir(), `eqes-sym-out-${process.pid}-${Date.now()}`);
  await mkdir(join(root, "logs"), { recursive: true });
  await mkdir(outside, { recursive: true });
  await writeFile(join(outside, "secret.txt"), "nope", "utf8");
  await symlink(outside, join(root, "logs", "escape"), "dir");
  assert.throws(() => resolveSafeArtifactPath(root, "logs/escape/secret.txt"), /Symlink escape|Path traversal/);
  await rm(root, { recursive: true, force: true });
  await rm(outside, { recursive: true, force: true });
});

test("HARD-18: incompatible build fingerprints cannot be reused", () => {
  const expected = {
    sourceHash: hashPayload({ a: "1" }),
    configHash: "cfg",
    sdk: "9.0.100",
    targetFramework: "net9.0",
    lockfileHash: "lock1"
  };
  const actual = { ...expected, lockfileHash: "lock2" };
  assert.throws(() => assertCompatibleBuildReuse(expected, actual), /fingerprint incompatible/);
  assert.doesNotThrow(() => assertCompatibleBuildReuse(expected, expected));
});

test("HARD-20: new run invalidates prior PASS current.json before checks finish", async () => {
  const root = await fixture(
    "interrupt",
    quickYml("node ok.js", "node probe.js"),
    {
      "ok.js": "process.exit(0);\n",
      "probe.js": `import { readFileSync, writeFileSync } from "node:fs";
const cur = JSON.parse(readFileSync("qe-results/current.json", "utf8"));
writeFileSync("seen-during-unit.json", JSON.stringify(cur));
process.exit(1);
`
    }
  );

  const qe = join(root, "qe-results");
  await mkdir(qe, { recursive: true });
  await writeFile(
    join(qe, "current.json"),
    JSON.stringify({ runId: "old", gate: "PASS", gatePassed: true }, null, 2),
    "utf8"
  );

  const config = await loadConfig(join(root, "epilogik-quality.yml"));
  const { report } = await runScope({
    config,
    configPath: join(root, "epilogik-quality.yml"),
    projectRoot: root,
    scope: "quick"
  });

  assert.equal(report.gatePassed, false);
  const during = JSON.parse(await readFile(join(root, "seen-during-unit.json"), "utf8"));
  assert.equal(during.gatePassed, false);
  assert.notEqual(during.gate, "PASS");
  const after = JSON.parse(await readFile(join(qe, "current.json"), "utf8"));
  assert.equal(after.gatePassed, false);
  assert.notEqual(after.runId, "old");
});
