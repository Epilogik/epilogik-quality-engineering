import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, open, rm, writeFile } from "node:fs/promises";
import {createHash} from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pythonEvidenceAdapter } from "../dist/adapters/python.js";
import {readRunArtifact} from "../dist/adapters/run-evidence.js";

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
test("native evidence reader consumes short reads to the declared size and rejects premature EOF",async t=>{
  const root=await mkdtemp(join(tmpdir(),"eqes-short-read-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const raw=Buffer.from(`<testsuite>${'<testcase name="test"/>'.repeat(6000)}</testsuite>`),file=join(root,"junit.xml");
  await writeFile(file,raw);
  const handle=await open(file),proto=Object.getPrototypeOf(handle);await handle.close();
  const original=proto.read,chunk=65512;
  t.mock.method(proto,"readFile",async()=>raw.subarray(0,chunk));
  const read=t.mock.method(proto,"read",function(buf,off,len,pos){return original.call(this,buf,off,Math.min(chunk,len),pos);});
  const get=()=>readRunArtifact({projectRoot:root,evidenceDir:root},"junit.xml",0);
  const result=await get();
  assert.equal(result.identity.bytes,raw.length);assert.equal(result.identity.sha256,createHash("sha256").update(raw).digest("hex"));
  assert.equal(result.text,raw.toString());assert.ok(read.mock.callCount()>1);
  read.mock.mockImplementation(async()=>({bytesRead:0}));
  await assert.rejects(get,/Incomplete artifact/);
});
