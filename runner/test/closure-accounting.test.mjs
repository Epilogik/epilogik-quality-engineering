import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import { checkCandidate, sha, tally, tallyRequirements, validateEvidence } from "../../scripts/closure-accounting.mjs";
import { requirements } from "../../scripts/closure-requirements.mjs";

test("closure accounting separates consumer evidence, scope and non-consumer roots",()=>{
  const rows=["PASS_QUICK","PASS_REGRESSION","FAIL","BLOCKED","UNEXECUTED"].map((outcome,i)=>({
    path:`app/${i}`, name:`app${i}`,role:"consumer",outcome,evidence:i===4?null:{candidateMatch:i===1}
  }));
  rows.push({path:"eqes",role:"platform-runner"});
  const r=tally(rows);
  assert.equal(r.consumers,5); assert.equal(r.nonConsumers,1); assert.equal(r.evaluated,4);
  assert.equal(r.matchingCandidate,1);
  assert.throws(()=>tally([...rows,rows[0]]),/Duplicate/);
  assert.throws(()=>tally([{...rows[0], evidence:null}]),/reconcile/);
  assert.throws(()=>tally([{...rows[0],outcome:"MAYBE"}]),/Invalid/);
});
test("a stale pointer, omitted scope, or conflicting env cannot certify a run",()=>{
  const r={application:"a",scope:"quick",gate:"FAIL",gatePassed:false,runId:"x",finishedAt:"now",checks:[],environment:{platform:"linux"}};
  const env="EQES_RUN_ID=x\nEQES_SCOPE=quick\nEQES_GATE=FAIL\nEQES_GATE_PASSED=false";
  validateEvidence(r,r,env,"a");
  assert.throws(()=>validateEvidence(r,{...r,gate:"IN_PROGRESS"},env,"a"));
  assert.throws(()=>validateEvidence(r,r,env.replace("false","true"),"a"));
  assert.throws(()=>validateEvidence({...r,scope:undefined},r,env,"a"));
});
test("requirements have unique atomic IDs and only native execution can be superseded",()=>{
  const records=requirements.map(r=>({...r,status:r.id==="CORE-10-NATIVE"?"SUPERSEDED_BY_APPROVED_DECISION":"NOT_STARTED"}));
  const totals=tallyRequirements(records);
  assert.equal(totals.applicable,records.length-1); assert.equal(totals.finalPatch,37);
  assert.throws(()=>tallyRequirements([...records,records[0]]));
  assert.throws(()=>tallyRequirements([{...records[0],status:"SUPERSEDED_BY_APPROVED_DECISION"}]));
  assert.throws(()=>tallyRequirements([{...records[0],status:"VERIFIED",evidence:[]}]));
});
test("closure rejects a stale commit, missing distribution or altered local archive",t=>{
  const root=mkdtempSync(join(tmpdir(),"eqes-immutable-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const git=(...args)=>execFileSync("git",args,{cwd:root,encoding:"utf8"}).trim();
  git("init","-q");git("-c","user.name=EQES","-c","user.email=eqes@localhost","-c","commit.gpgsign=false","commit","-qm","fixture","--allow-empty");
  mkdirSync(join(root,"local-dist"));
  const files=["source","runtime"].map(kind=>{
    const path=`local-dist/${kind}.tgz`;writeFileSync(join(root,path),kind);
    return {path,sha256:sha(kind)};
  });
  const c={commit:git("rev-parse","HEAD"),gitTree:git("rev-parse","HEAD^{tree}"),runtimeSha256:sha("runtime"),version:"0.4.0",artifacts:files};
  const check=record=>checkCandidate(record,root,c.version,c.runtimeSha256).verified;
  assert.equal(check(c),true);assert.equal(check({...c,gitTree:"0".repeat(40)}),false);
  assert.equal(check({...c,artifacts:[files[0],files[0]]}),false);
  writeFileSync(join(root,files[1].path),"changed");assert.equal(check(c),false);
  rmSync(join(root,files[0].path));assert.equal(check(c),false);
});
