import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collectToolProbes, evaluateRequirement, probeDockerApi, satisfiesVersion } from "../dist/prerequisites.js";

const node24 = {
  node: { id: "node", detected: "v24.13.1", version: "24.13.1" },
  docker: { id: "docker", detected: "29.5.2", version: "29.5.2" },
  dotnet: { id: "dotnet", detected: "10.0.401", version: "10.0.401" },
  playwright: { id: "playwright", detected: null, version: null },
  python: { id: "python", detected: null, version: null }
};

test("node20 means major >= 20, not exact 20", () => {
  const r = evaluateRequirement("node20", node24);
  assert.equal(r.status, "PASS");
  assert.equal(r.detected, "24.13.1");
});

test("dotnet10 is recognized and accepts SDK 10.0.401", () => {
  const r = evaluateRequirement("dotnet10", node24);
  assert.equal(r.status, "PASS");
  assert.match(r.summary, /10\.0\.401/);
});

test("dotnet>=10 range accepts 10.0.401", () => {
  assert.equal(evaluateRequirement("dotnet>=10", node24).status, "PASS");
});

test("satisfiesVersion ranges", () => {
  assert.equal(satisfiesVersion("10.0.401", ">=10"), true);
  assert.equal(satisfiesVersion("10.0.401", ">=10.0.0 <11.0.0"), true);
  assert.equal(satisfiesVersion("9.0.100", ">=10"), false);
});

test("unsupported node major fails", () => {
  const probes = {
    ...node24,
    node: { id: "node", detected: "v18.20.0", version: "18.20.0" }
  };
  assert.equal(evaluateRequirement("node20", probes).status, "FAIL");
});

test("missing Docker daemon blocks the environment", () => {
  const r = evaluateRequirement("docker", {
    ...node24,
    docker: { id: "docker", detected: null, version: null }
  });
  assert.equal(r.status, "BLOCKED");
});

test("mandatory missing Python or module blocks, optional missing tool skips", () => {
  for (const id of ["python", "pytest", "ruff", "pyright", "coverage"]) {
    assert.equal(evaluateRequirement(id, {}).status, "BLOCKED");
    assert.equal(evaluateRequirement({ tool: id, required: false }, {}).status, "SKIPPED");
  }
});

test("Docker CLI and Docker API are independent capabilities", () => {
  const cliOnly = { "docker-cli": { detected: "29.5.2", version: "29.5.2" } };
  assert.equal(evaluateRequirement("docker-cli", cliOnly).status, "PASS");
  assert.equal(evaluateRequirement("docker-api", cliOnly).status, "BLOCKED");
  const apiOnly = { "docker-api": { detected: "29.5.2", version: "29.5.2" } };
  assert.equal(evaluateRequirement("docker-api", apiOnly).status, "PASS");
  assert.equal(evaluateRequirement("docker-cli", apiOnly).status, "BLOCKED");
  assert.equal(probeDockerApi("unix:///no-such-eqes-test.sock").detected, null);
  assert.equal(probeDockerApi("tcp://untrusted:2375").detected, null);
});

test("probe only selected tools; never download tooling to detect it", () => {
  assert.deepEqual(Object.keys(collectToolProbes(["node"])), ["node"]);
});

test("Docker API preflight recognizes the real Engine version shape; no CLI needed", async () => {
  const socket = join(await mkdtemp(join(tmpdir(),"eqes-api-")), "engine.sock");
  const child = spawn(process.execPath, ["-e", `
    require("node:http").createServer((req,res)=>{
      if(req.method!=="GET"||req.url!=="/version")res.statusCode=404;
      res.end(JSON.stringify({Version:"29.5.2",ApiVersion:"1.54"}))
    }).listen(process.argv[1],()=>console.log("ready"))`,socket], {stdio:["ignore","pipe","inherit"]});
  try {
    await once(child.stdout, "data");
    assert.equal(probeDockerApi(`unix://${socket}`).version,"29.5.2");
  } finally { child.kill(); }
});

test("unrecognized mandatory prerequisite FAILs (never silent SKIP success)", () => {
  const r = evaluateRequirement("ruby3", node24);
  assert.equal(r.status, "FAIL");
  assert.match(r.summary, /Unrecognized/);
});

test("structured prerequisite object", () => {
  const r = evaluateRequirement({ tool: "dotnet", version: ">=10.0.0 <11.0.0", required: true }, node24);
  assert.equal(r.status, "PASS");
});
