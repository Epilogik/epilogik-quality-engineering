import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performanceAdapter } from "../dist/adapters/performance.js";
import { knownAdapterIds } from "../dist/adapters/index.js";
test("performance measurements require fresh real counts and honor tool budget results",async t=>{
  const root=await mkdtemp(join(tmpdir(),"eqes-budget-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const output=join(root,"qe-results");
  await mkdir(output);
  const ctx={config:{},projectRoot:root,spec:{id:"performance",commandKey:"performance",dimension:"performance"},
    command:"node measure.cjs",required:true,artifactDir:join(output,"logs"),timeoutMs:10000,excerptChars:2048,maxLogBytes:8192};
  async function check(doc,status){
    await writeFile(join(root,"measure.cjs"),`require('fs').writeFileSync('qe-results/performance.json',${JSON.stringify(JSON.stringify(doc))});`);
    const r=await performanceAdapter.run(ctx);
    assert.equal(r.status,status,r.summary);
    return r;
  }
  const positive=await check({metrics:{http_reqs:{values:{count:5}},http_req_duration:{values:{"p(95)":17},thresholds:{"p(95)<50":{ok:true}}}}},"PASS");
  assert.equal(positive.structured.requestCount,5); assert.equal(positive.structured.p95Ms,17);
  await writeFile(join(root,"measure.cjs"),"require('assert').equal(1,1)");
  assert.equal((await performanceAdapter.run(ctx)).status,"BLOCKED");
  await check({},"BLOCKED"); await check({requestCount:0},"BLOCKED");
  await check({metrics:{http_reqs:{count:5},http_req_duration:{thresholds:{"p(95)<50":{ok:false}}}}},"FAIL");
});
test("security inventory identifies native npm-audit and does not advertise unimplemented scanners",()=>{
  assert.ok(knownAdapterIds().has("npm-audit"));
  for(const name of ["snyk","trivy","pip-audit"]) assert.ok(!knownAdapterIds().has(name));
});
