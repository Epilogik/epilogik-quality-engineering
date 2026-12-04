// Verify the published *local records* against their independent producers.
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,renameSync} from "node:fs";
import {dirname,join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {checkCandidate,sha,tally,tallyRequirements,validateEvidence} from "../../../scripts/closure-accounting.mjs";
import {readerTransition,unaffectedRegression} from "../../../scripts/closure-reader-impact.mjs";
import {runtimeFingerprint} from "../../../runner/dist/runtime-identity.js";
if(process.platform!=="linux")throw Error("Linux only");
const out=dirname(fileURLToPath(import.meta.url)),central=resolve(out,"../../.."),ws=resolve(process.argv[2]||join(central,".."));
const bytes=p=>readFileSync(p),json=p=>JSON.parse(bytes(p)),local=p=>json(join(out,p));
const d=local("dashboard.json"),inventory=local("02-workspace-inventory.json"),requirements=local("requirements.json");
const runtime=await runtimeFingerprint();
assert.equal(runtime,d.runtimeSha256);
assert.deepEqual(tally(inventory.repositories),d.repositories);assert.deepEqual(tallyRequirements(requirements),d.requirements);
assert.equal(d.publication,"NOT_AUTHORIZED");assert.equal(d.globalEnforcement,"NOT_AUTHORIZED");
const linux=local("final-runner-regression.json"),fault=local("fault-regression.json"),pilot=local("enforce-pilot-result.json");
for(const evidence of [linux,fault,pilot])assert.equal(evidence.runtimeSha256,runtime);
assert.equal(sha(bytes(join(out,linux.log))),linux.logSha256);
assert.ok(linux.complete && linux.tests===linux.passed && linux.failed===0 && linux.cancelled===0 && linux.skipped===0);
assert.ok(fault.summary.complete && fault.summary.originalVerified===22 && pilot.ok);
assert.equal(sha(bytes(join(out,fault.rawEvidence))),fault.rawSha256);
assert.equal(fault.summary.originalVerified,fault.scenarios.filter(s=>s.result==="PASS").length);
assert.equal(fault.summary.additionalVerified,fault.additionalNegativeCases.filter(s=>s.result==="PASS").length);
for(const c of pilot.cases){
  const dir=join(out,c.artifacts),raw=bytes(join(dir,"qe-results/report.json")),r=JSON.parse(raw);
  assert.equal(sha(raw),c.reportSha256);assert.equal(r.runId,c.runId);assert.equal(r.gate,c.gate);assert.equal(r.gatePassed,c.gatePassed);
  assert.equal(json(join(dir,"container-state.json")).exit,c.expectedExit);assert.equal(c.dockerRunExit,c.expectedExit);
}
const identity=local("local-candidate.json");
assert.ok(checkCandidate(identity,central,d.version,runtime).verified);
assert.equal(identity.commit,linux.sourceCommit);assert.equal(identity.gitTree,linux.sourceTree);
const transition=readerTransition(central,local("reader-baseline.json"),identity);
assert.deepEqual(transition,d.readerTransition);
const verified=[];
for(const r of inventory.repositories.filter(r=>r.role==="consumer"&&r.evidence)){
  const dir=dirname(join(ws,r.evidence.path)),raw=bytes(join(dir,"report.json")),report=JSON.parse(raw);
  validateEvidence(report,json(join(dir,"current.json")),bytes(join(dir,"gate.env")).toString(),r.name);
  assert.equal(sha(raw),r.evidence.sha256);assert.equal(report.runId,r.evidence.runId);
  if(r.evidence.candidateMatch || r.evidence.unchangedPath){
    const html=bytes(join(dir,"report.html"));
    assert.ok(html.includes(report.runId) && html.includes(`gatePassed=${report.gatePassed}`));
    if(r.evidence.candidateMatch){
      assert.equal(report.environment.runtimeSha256,runtime);
      const count=(...statuses)=>report.checks.filter(c=>statuses.includes(c.status)).length;
      assert.deepEqual([report.summary.executed,report.summary.blocked,report.summary.skipped,report.summary.notApplicable],
        [count("PASS","FAIL"),count("BLOCKED"),count("SKIPPED"),count("NOT_APPLICABLE")]);
      if(report.gate==="FAIL"){
        const ids=(...statuses)=>report.checks.filter(c=>c.required && statuses.includes(c.status)).map(c=>c.id);
        assert.deepEqual(report.summary.requiredFailed,ids("FAIL"));
        assert.deepEqual(report.summary.requiredBlocked,ids("BLOCKED","SKIPPED"));
        for(const id of report.summary.requiredBlocked)assert.ok(html.includes(id));
      }
    }
    assert.equal(report.environment.configSha256,sha(bytes(join(ws,r.path,"epilogik-quality.yml"))));
  }
  const unchangedPath=!!transition && !r.evidence.candidateMatch && report.environment.configSha256===r.configSha256 && unaffectedRegression(report,transition);
  assert.equal(unchangedPath,r.evidence.unchangedPath);
  verified.push({consumer:r.name,runId:report.runId,scope:report.scope,gate:report.gate,candidateMatch:r.evidence.candidateMatch,unchangedPath});
}
const life=verified.find(r=>r.consumer==="life-os-core"),native=local("lifeos-test-inventory.json");
assert.equal(verified.length,inventory.counts.consumers,"A consumer lacks a completed report/pointer/gate triplet");
assert.equal(new Set(verified.map(v=>v.consumer)).size,verified.length);
for(const name of Object.keys(d.applications)){
  const rep=verified.find(x=>x.consumer===name);
  assert.ok((rep?.candidateMatch||rep?.unchangedPath) && rep.scope==="regression",`Missing candidate-relevant representative regression: ${name}`);
}
assert.ok(life?.candidateMatch && life.scope==="regression");assert.equal(life.runId,native.runId);assert.equal(life.gate,native.gate);
const lifeRoot=join(ws,inventory.repositories.find(r=>r.name===life.consumer).path);
for(const artifact of native.files)assert.equal(sha(bytes(join(lifeRoot,artifact.path))),artifact.sha256);
assert.equal(native.totals.executed,native.totals.passed+native.totals.failed);
const launchers=local("consumer-launchers.json");
assert.equal(launchers.records.length,verified.length);
for(const row of inventory.repositories.filter(r=>r.role==="consumer")){
  const record=launchers.records.find(l=>l.consumer===row.name && l.path===row.path);
  assert.ok(record && record.actualVersion===d.version && record.configSha256===row.configSha256);
  assert.equal(sha(bytes(join(ws,row.path,"scripts/qe.mjs"))),record.launcherSha256);
}
const artifactHashes=Object.fromEntries(["dashboard.json","requirements.json","02-workspace-inventory.json","final-runner-regression.json","fault-regression.json","enforce-pilot-result.json","local-candidate.json","lifeos-test-inventory.json"].map(file=>[file,sha(bytes(join(out,file)))]));
const result={verifiedAt:new Date().toISOString(),commit:identity.commit,runtime,recordsConsistent:true,releaseReadiness:d.releaseReadiness,verified,artifactHashes};
const file=join(out,"final-record-integrity.json");writeFileSync(file+".tmp",JSON.stringify(result,null,2)+"\n");renameSync(file+".tmp",file);
console.log(`Matched ${verified.length} consumer records; ${linux.tests} runner tests; ${fault.summary.originalVerified} original faults; ${d.releaseReadiness}.`);
