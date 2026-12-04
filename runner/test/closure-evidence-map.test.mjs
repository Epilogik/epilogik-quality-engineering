import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname,join} from "node:path";
import {sha} from "../../scripts/closure-accounting.mjs";
import {evidenceMap} from "../../scripts/closure-evidence-map.mjs";
import {advancedReceipts,failedDependencyRun,store} from "../../scripts/closure-proof.mjs";
import {capabilityControls,classifiedCurrent,cleanProof} from "../../scripts/closure-workstreams.mjs";
import {unaffectedRegression} from "../../scripts/closure-reader-impact.mjs";

const runtime="a".repeat(64),version="0.4.0",revision="b".repeat(40);
function fixture(t){
  const root=mkdtempSync(join(tmpdir(),"eqes-map-"));t.after(()=>rmSync(root,{recursive:true,force:true}));
  const put=(f,v)=>{mkdirSync(dirname(join(root,f)),{recursive:true});writeFileSync(join(root,f),typeof v==="string"?v:JSON.stringify(v));};
  return {root,put,d:store(root),params:{rows:[],out:root,central:root,workspace:root,runtime,version}};
}
function triplet(put,path,r){
  const p={runId:r.runId,gate:r.gate,gatePassed:r.gatePassed};
  put(`${path}/report.json`,r);put(`${path}/current.json`,p);
  put(`${path}/gate.env`,`EQES_SCOPE=${r.scope}\nEQES_RUN_ID=${r.runId}\nEQES_GATE=${r.gate}\nEQES_GATE_PASSED=${r.gatePassed}\n`);
}
function run(name){
  return {application:name,runId:"id-1",runnerVersion:version,scope:"regression",gate:"PASS",gatePassed:true,finishedAt:"2026-01-02T00:00:00Z",
    environment:{platform:"linux",cwd:"/project",runtimeSha256:runtime,configSha256:sha("config")},
    checks:[{id:"lint",required:true,status:"PASS",exitCode:0,command:"npm run lint",logPath:"/project/qe-results/logs/id-1/lint.log"}]};
}
test("closure evidence: frozen restore manifest, not checkout line endings or a substituted receipt",t=>{
  const {root,put,d}=fixture(t),repo=join(root,"consumer"),manifest='{"lockfileVersion":3}\n';
  put("consumer/package-lock.json",manifest);
  const git=(...args)=>execFileSync("git",["-C",repo,"-c","user.email=test@invalid","-c","user.name=fixture","-c","core.autocrlf=false",...args],{encoding:"utf8"}).trim();
  git("init","-q");git("add","package-lock.json");git("commit","-qm","fixture");
  const receipt={kind:"npm",isolated:true,cacheEntriesBefore:0,cacheEntriesAfter:1,tlsVerification:true,
    restoreIgnoreFailedSources:false,commit:git("rev-parse","HEAD"),manifestSha256:sha(manifest),outcome:"PASS",exit:0,diagnostics:["added 1 packages"]};
  put("consumer/package-lock.json",manifest.replace("\n","\r\n"));
  const check=r=>cleanProof(r,{path:"consumer"},d);
  assert.equal(check(receipt),"PASS");assert.equal(check({...receipt,manifestSha256:sha(d.bytes("consumer/package-lock.json"))}),null);
  assert.equal(check({...receipt,commit:"0".repeat(40)}),null);
});
test("reader-only patch cannot carry an affected, unknown, quick, or different-runtime execution",()=>{
  const r=run("sample"),tr={previous:runtime,current:"e".repeat(64)};
  r.checks[0].adapter="generic-command";
  assert.ok(unaffectedRegression(r,tr));
  for(const adapter of ["pytest","ruff","pyright","coverage","unproven"])
    assert.equal(unaffectedRegression({...r,checks:[{...r.checks[0],adapter}]},tr),false);
  assert.equal(unaffectedRegression({...r,checks:[{...r.checks[0],id:"reliability",adapter:"dotnet-test"}]},tr),false);
  assert.equal(unaffectedRegression({...r,scope:"quick"},tr),false);
  assert.equal(unaffectedRegression(r,{...tr,previous:tr.current}),false);
});
test("changed gate module requires equivalent summaries from the reviewed native rows",()=>{
  const r=run("sample"),tr={previous:runtime,current:"e".repeat(64),changedExecutableMembers:["runner/dist/gates.js"]};
  r.checks[0].adapter="generic-command";
  Object.assign(r,{gate:"FAIL",gatePassed:false,gateReason:"Required check(s) failed: lint",score:0});
  Object.assign(r.checks[0],{status:"FAIL",exitCode:1});
  r.checks.push({...r.checks[0],id:"unit",status:"BLOCKED",exitCode:null});
  r.summary={requiredFailed:["lint"],requiredBlocked:[],optionalFailed:[]};
  assert.equal(unaffectedRegression(r,tr),false);
  r.summary.requiredBlocked.push("unit");
  assert.equal(unaffectedRegression(r,tr),true);
});
test("a logged failing upstream proves its dependent was refused, not that dependent tests ran",()=>{
  const r=run("web"),up={...r.checks[0],id:"build",command:"npm run build",status:"FAIL",reason:"nonzero_exit",exitCode:1};
  const down={id:"e2e",required:true,status:"BLOCKED",reason:"prerequisite",exitCode:null,summary:'Not executed because dependency "build" failed or was blocked.'};
  Object.assign(r,{gate:"FAIL",gatePassed:false,checks:[up,down]});r.environment.prerequisites=[{status:"PASS"}];
  const read=()=>Buffer.from("# command: npm run build\n# started: 2026-01-01\n# finished: 2026-01-01");
  assert.ok(failedDependencyRun(r,read));assert.equal(down.exitCode,null);
  assert.equal(failedDependencyRun(r,()=>null),false);
  assert.equal(failedDependencyRun({...r,checks:[{...up,reason:"timeout"},down]},read),false);
  const timed={...up,reason:"timeout",summary:"Command timed out after 3000ms.",durationMs:3100,
    startedAt:"2026-01-01T00:00:00Z",finishedAt:"2026-01-01T00:00:03.200Z"};
  const timedReport={...r,checks:[timed,down]};
  const log=end=>()=>Buffer.from(`# command: npm run build\n# started: 2026-01-01T00:00:00.010Z\n# finished: ${end}\n`);
  assert.ok(failedDependencyRun(timedReport,log("2026-01-01T00:00:03.110Z")));
  assert.equal(failedDependencyRun(timedReport,log("2026-01-01T00:00:02.500Z")),false);
  assert.equal(failedDependencyRun(timedReport,log("2026-01-02T00:00:03.110Z")),false);
  assert.equal(failedDependencyRun({...r,checks:[up,{...down,summary:down.summary.replace("build","other")}]},read),false);
  assert.equal(failedDependencyRun({...r,environment:{prerequisites:[{status:"BLOCKED"}]}},read),false);
});
test("closure evidence: empty inventories and free-standing PASS markers certify nothing",t=>{
  const {params,put}=fixture(t);put("product-defects.json",{outcome:"PASS"});put("execution-optimization-benchmark.md","PASS");
  const m=evidenceMap({...params,linux:{complete:true,runtimeSha256:runtime},faults:{runtimeSha256:runtime,summary:{complete:true}},pilot:{runtimeSha256:runtime,ok:true}});
  assert.equal(Object.keys(m).length,93);assert.equal(Object.values(m).filter(r=>r.status==="VERIFIED").length,0);
});
test("closure evidence: require named TAP results; full final regression also requires both immutable source identities",t=>{
  const {put,params}=fixture(t),tap="TAP version 13\nok 1 - TypeScript parser extracts errors\n1..1\n# tests 1\n# pass 1\n# fail 0\n# skipped 0\n# cancelled 0\n# todo 0\n";
  put("suite.tap",tap);put("runner/test/adapter.test.mjs","// fixture");
  const linux={complete:true,os:"linux",runtimeSha256:runtime,files:["adapter.test.mjs"],tests:1,passed:1,failed:0,skipped:0,cancelled:0,exitCode:0,log:"suite.tap",logSha256:sha(tap)};
  const check=()=>evidenceMap({...params,linux,candidate:{commit:revision,gitTree:revision,runtimeSha256:runtime,images:[]}});
  let m=check();assert.equal(m["FE-01"].status,"VERIFIED");assert.notEqual(m["FE-02"].status,"VERIFIED");assert.notEqual(m["FINAL-PATCH-29"].status,"VERIFIED");
  linux.sourceCommit=revision;linux.sourceTree="c".repeat(40);assert.notEqual(check()["FINAL-PATCH-29"].status,"VERIFIED");
  linux.sourceTree=revision;assert.equal(check()["FINAL-PATCH-29"].status,"VERIFIED");
  put("suite.tap",tap.replace("TypeScript","Other"));assert.notEqual(check()["FE-01"].status,"VERIFIED");
});
test("closure evidence: a selected consumer must match raw archived bytes, config, pointer and runtime",t=>{
  const {put,d,params}=fixture(t),name="epilogik-web",dir=`${name}/saved/from-run`,r=run(name);
  put(`${name}/epilogik-quality.yml`,"config");triplet(put,dir,r);
  put(`${dir}/logs/id-1/lint.log`,"# command: npm run lint\n# started: 2026-01-01\nChecked 2 modules\n# finished: 2026-01-01\n");
  const row={role:"consumer",name,path:name,outcome:"PASS_REGRESSION",configPin:version,manifestPin:version,configSha256:sha("config"),gitRevision:revision,
    evidence:{path:`${dir}/report.json`,sha256:sha(d.bytes(`${dir}/report.json`)),runId:r.runId,scope:r.scope,gate:r.gate,gatePassed:true,candidateMatch:true,applicationChecksCompleted:true}};
  const check=rt=>evidenceMap({...params,rows:[row],runtime:rt})["FE-08"];
  assert.equal(check(runtime).status,"VERIFIED");assert.deepEqual(check(runtime).evidence,[`${dir}/report.json`]);
  assert.notEqual(check("c".repeat(64)).status,"VERIFIED");
  put(`${dir}/current.json`,{runId:"other"});assert.notEqual(check(runtime).status,"VERIFIED");
});
test("closure evidence: Docker API pass cannot substitute for missing CLI/daemon negative controls",()=>{
  const c=(id,gate,id2,status)=>({id,gate,runId:id,exit:gate==="PASS"?0:1,runtimeSha256:runtime,prerequisites:[{id:id2,status,detected:status==="PASS"?"1.0":undefined}]});
  const api=c("api-without-cli","PASS","docker-api","PASS"),no=c("missing-daemon","BLOCKED","docker-api","BLOCKED");
  const cli=c("cli-absent-even-with-daemon","BLOCKED","docker-cli","BLOCKED");cli.prerequisites.push(api.prerequisites[0]);
  assert.equal(capabilityControls([api,no,cli],runtime).docker,true);
  assert.equal(capabilityControls([api,{...no,runtimeSha256:undefined},cli],runtime).docker,false);
  assert.equal(capabilityControls([api,no,cli,{id:"undeclared-socket-denied",exit:2,error:"opt-in requires declaration"}],runtime).socket,false);
});
test("closure evidence: advanced measurements resolve archive-relative native bytes and reject a different runtime or edited receipt",t=>{
  const {root,put,d}=fixture(t),r=run("epilogik-ui"),file=`advanced-evidence/ui/${r.runId}`,archive=`ui/${r.runId}.tar.gz`;
  r.scope="feature";const native=`qe-results/logs/${r.runId}/result.json`,body='{"measured":123}';
  const structured={capability:"coverage",scope:r.scope,runId:r.runId,consumer:r.application,sourceCount:1,
    evidenceValid:true,projects:[{name:"sample",metrics:{lines:{covered:1,total:2}}}],workspaces:[{name:"pkg",metrics:{lines:{covered:1,total:2}}}],
    metrics:{lines:{covered:1,total:2}},policies:[],thresholdCertified:false,artifacts:[{path:native,sha256:sha(body),bytes:body.length}]};
  r.checks=[{id:"coverage",required:true,status:"PASS",structured}];put(`scratch/${native}`,body);triplet(put,"scratch/qe-results",r);
  mkdirSync(join(root,"advanced-evidence/ui"),{recursive:true});execFileSync("tar",["-czf",join(root,`${file}.tar.gz`),"-C",join(root,"scratch"),"qe-results"]);
  const a={consumer:r.application,scope:r.scope,runId:r.runId,sourceCommit:revision,configSha256:r.environment.configSha256,
    gate:r.gate,gatePassed:true,runtimeSha256:runtime,archive,archiveSha256:sha(readFileSync(join(root,`${file}.tar.gz`))),measured:r.checks};
  put(`${file}.json`,a);assert.deepEqual(advancedReceipts(d,runtime)[0]?.evidence,[`${file}.json`,`${file}.tar.gz`]);
  assert.deepEqual(advancedReceipts(d,"c".repeat(64)),[]);
  a.measured[0].structured.metrics.lines.covered=2;put(`${file}.json`,a);assert.deepEqual(advancedReceipts(d,runtime),[]);
});
test("closure evidence: findings match report digest, raw diagnostic and all native failed cases",t=>{
  const {d,put}=fixture(t),r=run("sample"),bytes="failed case A\nfailed case B",row={name:"sample",evidence:{sha256:sha("report")}};
  r.gate="FAIL";r.gatePassed=false;const cases=[{id:"a",name:"A"},{id:"b",name:"B"}];r.checks=[{id:"unit",required:true,status:"FAIL",structured:{failedTests:cases}}];
  put("archive/unit.log",bytes);const f={repository:row.name,runId:r.runId,scope:r.scope,gate:"FAIL",reportSha256:row.evidence.sha256,check:"unit",
    severity:"high",remediation:"rerun",owner:"fixture maintainers",diagnosis:"fixture failed",category:5,evidence:"archive/unit.log",evidenceSha256:sha(bytes),cases};
  const ok=f=>classifiedCurrent(r,row,[f],null,d);assert.equal(ok(f),true);assert.equal(ok({...f,reportSha256:sha("prior")}),false);
  assert.equal(ok({...f,cases:cases.slice(0,1)}),false);put(f.evidence,"different log");assert.equal(ok(f),false);
});
