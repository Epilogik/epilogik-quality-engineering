import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pythonEvidenceAdapter } from "../dist/adapters/python.js";

async function run(tool, body, filename, exit = 0) {
  const projectRoot = await mkdtemp(join(tmpdir(), "eqes-python-evidence-"));
  await writeFile(join(projectRoot,"produce.cjs"),`require('fs').writeFileSync(require('path').join(process.env.EQES_EVIDENCE_DIR,${JSON.stringify(filename)}),${JSON.stringify(body)});process.exitCode=${exit};`);
  return pythonEvidenceAdapter(tool).run({ projectRoot, artifactDir:join(projectRoot,"logs"), required:true,
    spec:{ id:"unit", commandKey:"unit", dimension:"functional" }, command:"node produce.cjs",
    timeoutMs:15_000, runId:"fixture", scope:"quick", config:{} });
}
test("pytest distinguishes passed, skipped, failed and zero executed",async()=>{
  const suite = cases => `<testsuite>${cases}</testsuite>`;
  const passed = '<testcase classname="suite" name="p"/>';
  const skipped = '<testcase name="s"><skipped/></testcase>';
  const failed = '<testcase name="f"><failure message="assertion"/></testcase>';
  const p = await run("pytest",suite(passed+skipped),"junit.xml");
  assert.equal(p.status,"PASS"); assert.equal(p.structured.executedTests,1); assert.equal(p.structured.skippedTests,1);
  assert.equal((await run("pytest",suite(skipped),"junit.xml")).status,"BLOCKED");
  assert.equal((await run("pytest",suite(""),"junit.xml")).status,"BLOCKED");
  assert.equal((await run("pytest",`<other>${passed}</other>`,"junit.xml")).status,"BLOCKED");
  assert.equal((await run("pytest",suite(failed),"junit.xml")).status,"FAIL");
  assert.equal((await run("pytest",suite(passed),"junit.xml",1)).status,"FAIL");
});
test("ruff and pyright require current valid machine output; errors cannot pass",async()=>{
  assert.equal((await run("ruff","[]","ruff.json")).status,"PASS");
  assert.equal((await run("ruff",'[{"filename":"x.py","message":"unused"}]',"ruff.json")).status,"FAIL");
  assert.equal((await run("ruff","{}", "ruff.json")).status,"BLOCKED");
  assert.equal((await run("pyright",'{"summary":{"filesAnalyzed":1,"errorCount":0},"generalDiagnostics":[]}',"pyright.json")).status,"PASS");
  assert.equal((await run("pyright",'{}',"pyright.json")).status,"BLOCKED");
  assert.equal((await run("pytest","ignored","other.xml")).status,"BLOCKED");
});
