// Host orchestrator only: every compile, drill, doctor and test executes on Linux.
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { existsSync, copyFileSync, cpSync, mkdtempSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const closure = dirname(fileURLToPath(import.meta.url)), repo = resolve(closure, "../../..");
const key = randomUUID(), volume = `eqes-drills-${key}`, run = join(closure, "fault-pilot-runs", key);
mkdirSync(run, { recursive:true });
const save = (path, data) => writeFileSync(path, JSON.stringify(data,null,2)+"\n");
const read = path => JSON.parse(readFileSync(path,"utf8"));
const sha = path => createHash("sha256").update(readFileSync(path)).digest("hex");
const relativeRun = relative(closure,run).split("\\").join("/");
console.log(`Evidence: ${relativeRun}`);
function docker(args, { log, expected=0, timeout=120000 }={}) {
  const res = spawnSync("docker",args,{encoding:"utf8",timeout,maxBuffer:8*1024*1024});
  const text = `${res.stdout??""}${res.stderr??""}`;
  if(log) { writeFileSync(join(run,log),text); save(join(run,`${log}.command.json`),{argv:["docker",...args],exit:res.status,signal:res.signal}); }
  if(res.error) throw res.error;
  if(expected!==null) assert.equal(res.status,expected,`${args[0]}: ${text.slice(-3600)}`);
  return {exit:res.status,text};
}
const image = JSON.parse(docker(["image","inspect",process.env.EQES_LINUX_IMAGE || "epilogik/eqes-linux:0.4.0"]).text)[0];
assert.equal(image.Os,"linux");
const imageId=image.Id;
const mount = (source,target,ro=false,type="bind") => ["--mount",`type=${type},source=${source},target=${target}${ro?",readonly":""}`];
const engine = ro => mount(volume,"/engine",ro,"volume");
const cli = ["node","/engine/runner/dist/index.js"];
const cases = [];
const result = { startedAt:new Date().toISOString(),imageId,platform:image.Os,run:relativeRun,scope:"quick",cases,ok:false };
// Copy previous summary first; every execution has its own raw artifacts.
for(const name of ["fault-regression.json","enforce-pilot-result.json"])
  if(existsSync(join(closure,name))) copyFileSync(join(closure,name),join(run,`previous-${name}`));
function publish(name,data){
  const tmp=join(closure,`${name}.${key}.tmp`);
  save(tmp,data); renameSync(tmp,join(closure,name));
}
const cliCases = [
  // label, gate, config mode, CLI options, expected *actual* process/container exit
  ["observe-pass","PASS","observe",[],0], ["observe-fail","FAIL","observe",[],0],
  ["observe-blocked","BLOCKED","observe",[],0],
  ["require-pass","PASS","observe",["--require-gate-pass"],0],
  ["require-fail","FAIL","observe",["--require-gate-pass"],1],
  ["require-blocked","BLOCKED","observe",["--require-gate-pass"],1],
  ["enforce-pass","PASS","enforce",[],0], ["enforce-fail","FAIL","enforce",[],1],
  ["enforce-blocked","BLOCKED","enforce",[],1],
  ["override-enforce-fail","FAIL","observe",["--gate-mode","enforce"],1],
  ["invalid-evidence","BLOCKED","enforce",[],1], ["missing-toolchain","BLOCKED","enforce",[],1]
];
let drillReport;
const scratch=mkdtempSync(join(tmpdir(),"eqes-native-guard-"));
docker(["volume","create",volume]);
try {
  // Freeze one runner and one fresh Linux dependency tree for both drill and pilot.
  docker(["run","--rm","--user","0:0",...mount(repo,"/source",true),...mount(scratch,"/guard"),...engine(false),imageId,"sh","-ec",
    "mkdir -p /engine/runner/test /engine/scripts; cp -R /source/schemas /source/VERSION /engine/; cp /source/scripts/closure-accounting.mjs /engine/scripts/; cp -R /source/runner/src /source/runner/package*.json /source/runner/tsconfig.json /engine/runner/; cp /source/runner/test/fault-regression.test.mjs /engine/runner/test/; cd /engine/runner; npm ci --no-audit --no-fund --ignore-scripts; npm run build; cp -r dist package.json /guard/"],{log:"build.log",timeout:300000});
  docker(["run","--rm","--network","none","--user","0:0",...engine(true),...mount(run,"/evidence"),"-e","EQES_FAULT_EVIDENCE=/tmp/fault-drills","-e",`EQES_DRILL_IMAGE_ID=${imageId}`,imageId,"sh","-c",
    "node --test --test-reporter=tap /engine/runner/test/fault-regression.test.mjs; rc=$?; cp /tmp/fault-drills/fault-regression.json /evidence/ && tar -czf /evidence/fault-artifacts.tar.gz -C /tmp/fault-drills . || exit 2; exit \"$rc\""],{log:"fault.tap",expected:null,timeout:240000});
  drillReport=read(join(run,"fault-regression.json"));
  drillReport.run=relativeRun;
  drillReport.rawEvidence=`${relativeRun}/fault-artifacts.tar.gz`;
  drillReport.rawSha256=sha(join(run,"fault-artifacts.tar.gz"));
  drillReport.testProcessExit=read(join(run,"fault.tap.command.json")).exit;
  const additions=[
    [2,"Missing mandatory coverage file"],[2,"Missing mandatory reliability file"],
    [4,"python classified before product execution"],[4,"docker classified before product execution"],
    [10,"Unambiguous placeholder cannot pass"],[11,"Inflated repository records rejected"],
    [11,"Inflated requirement records rejected"],[11,"Overlapping source cannot double count coverage"],
    [19,"Unavailable required package fails clean offline restore; no downstream pass"]
  ];
  drillReport.additionalNegativeCases=additions.map(([scenario,assertion])=>{
    const observation=drillReport.scenarios.find(s=>s.id===scenario)?.assertions.find(a=>a.assertion===assertion);
    return {scenario,assertion,result:!observation?"NOT_RUN":JSON.stringify(observation.actual)===JSON.stringify(observation.expected)?"PASS":"FAIL"};
  });
  const verified=drillReport.additionalNegativeCases.filter(c=>c.result==="PASS").length;
  drillReport.summary={total:drillReport.total,originalVerified:drillReport.passed,additionalVerified:verified,additionalTotal:additions.length,
    complete:drillReport.testProcessExit===0&&drillReport.scenarios.map(s=>s.id).join(",")===Array.from({length:22},(_,i)=>i+1).join(",")&&drillReport.passed===22&&verified===additions.length};
  save(join(run,"fault-regression-index.json"),drillReport);
  console.log(`Controls: ${drillReport.passed}/${drillReport.total} (${drillReport.runtimeSha256})`);
  for(const [label,gate,mode,extra,expectedExit] of cliCases){
    const d=join(run,label); mkdirSync(d);
    const cfg={standard:"EQES",standard_version:"1.0",eqes:{version:"0.4.0"},application:{name:"controlled-enforcement-pilot",type:"library"},
      gate_mode:mode,commands:{unit:"node fixture.cjs"},checks:{unit:{adapter:gate==="BLOCKED"&&label!=="missing-toolchain"?"dotnet-test":"generic-command"}},
      ...(label==="missing-toolchain"?{environment:{requires:[{tool:"python",version:">=9999"}]}}:{}),
      quality:{functional:"not_applicable",unit:"required",lint:"not_applicable",typecheck:"not_applicable",boundaries:"not_applicable"},reporting:{formats:["json","html"]}};
    save(join(d,"epilogik-quality.yml"),cfg);
    save(join(d,"sample.json"),{measured:gate==="FAIL"?1:2});
    writeFileSync(join(d,"fixture.cjs"),"const fs=require('node:fs');require('node:assert/strict').equal(JSON.parse(fs.readFileSync('sample.json')).measured,2);\n"+
      (label==="invalid-evidence"?"fs.mkdirSync('qe-results/trx/unit',{recursive:true});fs.writeFileSync('qe-results/trx/unit/partial.trx','<TestRun><Results>');":""));
    const context=["--user","0:0","--network","none",...engine(true),...mount(d,"/fixture"),"-w","/fixture"];
    docker(["run","--rm",...context,imageId,...cli,"doctor"],{log:`${label}/doctor.log`});
    const name=`eqes-${key}-${label}`;
    const args=["run","--name",name,...context,imageId,...cli,"test","--scope","quick",...extra];
    let outer, state;
    try {
      outer=docker(args,{expected:null,log:`${label}/test.log`});
      const inspected=JSON.parse(docker(["inspect",name]).text)[0];
      state={id:inspected.Id,image:inspected.Image,pid1:[inspected.Path,...inspected.Args],status:inspected.State.Status,exit:inspected.State.ExitCode,oomKilled:inspected.State.OOMKilled};
      save(join(d,"container-state.json"),state);
    } finally { docker(["rm","-f",name], {expected:null}); }
    const p=join(d,"qe-results"), report=read(join(p,"report.json")), ptr=read(join(p,"current.json"));
    const env=Object.fromEntries(readFileSync(join(p,"gate.env"),"utf8").trim().split(/\r?\n/).map(x=>x.split("=")));
    const reportPolicyExit=expectedExit;
    const row={label,gate:report.gate,gatePassed:report.gatePassed,gateMode:report.gateMode,exitPolicy:report.processExitPolicy,cliPid1Exit:state.exit,dockerRunExit:outer.exit,expectedExit,reportPolicyExit:report.processExitCode,envPolicyExit:Number(env.EQES_PROCESS_EXIT_CODE),runId:report.runId,runtimeSha256:report.environment.runtimeSha256,configSha256:report.environment.configSha256,reportSha256:sha(join(p,"report.json")),artifacts:`${relativeRun}/${label}`};
    cases.push(row);
    assert.deepEqual([state.image,state.pid1,state.status,state.oomKilled],[imageId,[...cli,"test","--scope","quick",...extra],"exited",false]);
    assert.deepEqual([row.cliPid1Exit,row.dockerRunExit,row.gate,row.gatePassed,row.reportPolicyExit,row.envPolicyExit],[expectedExit,expectedExit,gate,gate==="PASS",reportPolicyExit,reportPolicyExit]);
    const effectiveMode=extra.includes("enforce")?"enforce":mode, policy=effectiveMode==="enforce"||extra.includes("--require-gate-pass")?"enforce":"observe_compat";
    assert.deepEqual([row.gateMode,row.exitPolicy,env.EQES_PROCESS_EXIT_POLICY],[effectiveMode,policy,policy]);
    assert.deepEqual([env.EQES_GATE,env.EQES_GATE_PASSED,env.EQES_RUN_ID,ptr.gate,ptr.gatePassed,ptr.runId],[gate,String(gate==="PASS"),report.runId,gate,gate==="PASS",report.runId]);
    assert.equal(report.environment.platform,"linux");
    assert.equal(row.configSha256,sha(join(d,"epilogik-quality.yml")));
    assert.equal(row.runtimeSha256,drillReport.runtimeSha256);
    assert.ok(readFileSync(join(p,"report.html"),"utf8").includes(`Gate: ${gate} · gatePassed=${gate==="PASS"}`));
    if(gate==="BLOCKED"){
      const unit=report.checks.find(c=>c.id==="unit");
      assert.equal(unit.reason,label==="missing-toolchain"?"prerequisite":"malformed_output");
      assert.equal(unit.exitCode,label==="missing-toolchain"?null:0);
      if(label==="invalid-evidence") assert.match(unit.summary,/malformed TRX/i);
    }
    console.log(`${label}: gate=${gate}; CLI PID1=${state.exit}; docker run=${outer.exit}`);
  }
  // Error before a scoped run starts: no fresh gate or report in a clean fixture.
  const invalid=join(run,"invalid-config"); mkdirSync(invalid);
  save(join(invalid,"epilogik-quality.yml"),{standard:"INVALID",quality:{}});
  const invalidArgs=["--network","none",...engine(true),...mount(invalid,"/fixture"),"-w","/fixture"];
  docker(["run","--rm",...invalidArgs,imageId,...cli,"doctor"],{expected:2,log:"invalid-config/doctor.log"});
  const invalidName=`eqes-${key}-invalid`;
  try{
    const r=docker(["run","--name",invalidName,...invalidArgs,imageId,...cli,"test"],{expected:2,log:"invalid-config/test.log"});
    const state=JSON.parse(docker(["inspect",invalidName]).text)[0].State;
    assert.equal(state.ExitCode,2); assert.equal(existsSync(join(invalid,"qe-results")),false);
    result.invalidConfig={cliPid1Exit:state.ExitCode,dockerRunExit:r.exit,reportProduced:false,gateProduced:false};
  }finally{docker(["rm","-f",invalidName],{expected:null});}
  // Interrupt a real attached docker run with the runner as PID 1; old report is historical.
  const halt=join(run,"interrupted"); cpSync(join(run,"observe-pass"),halt,{recursive:true});
  writeFileSync(join(halt,"fixture.cjs"),"const fs=require('node:fs');fs.writeFileSync('entered','1');setTimeout(()=>{},60000);");
  const haltName=`eqes-${key}-interrupted`;
  const haltArgs=["run","--name",haltName,"--network","none","--user","0:0",...engine(true),...mount(halt,"/fixture"),"-w","/fixture",imageId,...cli,"test","--scope","quick"];
  const old=read(join(halt,"qe-results/report.json"));
  const inspectPending=()=>{
    const env=Object.fromEntries(readFileSync(join(halt,"qe-results/gate.env"),"utf8").trim().split(/\r?\n/).map(x=>x.split("=")));
    const ptr=read(join(halt,"qe-results/current.json"));
    assert.deepEqual([env.EQES_GATE,env.EQES_GATE_PASSED,ptr.gate,ptr.gatePassed,ptr.runId!==old.runId,env.EQES_RUN_ID===ptr.runId],["IN_PROGRESS","false","IN_PROGRESS",false,true,true]);
    return ptr;
  };
  const child=spawn("docker",haltArgs,{stdio:["ignore","pipe","pipe"]}), closed=once(child,"close");
  let log="";child.stdout.on("data",b=>{log+=b;});child.stderr.on("data",b=>{log+=b;});
  try{
    const until=Date.now()+60000;
    while(!existsSync(join(halt,"entered"))&&child.exitCode===null&&Date.now()<until) await delay(50);
    assert.ok(existsSync(join(halt,"entered")),"CLI must reach replacement command");
    const during=inspectPending();
    docker(["kill","--signal","KILL",haltName]);
    const [exit]=await closed, state=JSON.parse(docker(["inspect",haltName]).text)[0].State;
    assert.deepEqual([exit,state.ExitCode,state.OOMKilled],[137,137,false]);
    assert.equal(inspectPending().runId,during.runId);
    assert.equal(read(join(halt,"qe-results/report.json")).runId,old.runId);
    result.interrupted={cliPid1Exit:state.ExitCode,dockerRunExit:exit,signal:"SIGKILL",priorRunId:old.runId,interruptedRunId:during.runId,currentGate:during.gate,currentGatePassed:during.gatePassed};
  }finally{docker(["rm","-f",haltName],{expected:null});writeFileSync(join(halt,"test.log"),log);save(join(halt,"test.log.command.json"),{argv:["docker",...haltArgs],exit:child.exitCode});}
  // This is a startup rejection, not an attempt to run quality checks natively.
  if(process.platform==="win32"||process.platform==="darwin"){
    symlinkSync(join(repo,"runner/node_modules"),join(scratch,"node_modules"),process.platform==="win32"?"junction":"dir");
    const native=spawnSync(process.execPath,[join(scratch,"dist/index.js"),"version"],{encoding:"utf8",timeout:30000});
    writeFileSync(join(run,"native-runtime-guard.log"),`${native.stdout??""}${native.stderr??""}`);
    assert.equal(native.status,4); assert.match(native.stderr,/does not support native execution/);
    result.nativeGuard={platform:process.platform,actualCliExit:native.status,qualityCommandsExecuted:false};
  }
  result.ok=cases.length===cliCases.length;
  result.observePassExit=cases.find(x=>x.label==="observe-pass").cliPid1Exit;
  result.requireGatePassExit=cases.find(x=>x.label==="require-pass").cliPid1Exit;
  result.enforceFailExit=cases.find(x=>x.label==="enforce-fail").cliPid1Exit;
  result.runtimeSha256=drillReport.runtimeSha256;
  assert.deepEqual(drillReport.scenarios.map(s=>s.id),Array.from({length:22},(_,i)=>i+1));
  assert.deepEqual([drillReport.total,drillReport.passed,drillReport.testProcessExit],[22,22,0]);
} catch(e) { result.error=String(e); console.error(e); process.exitCode=1; }
finally {
  docker(["volume","rm",volume],{expected:null});
  rmSync(scratch,{recursive:true,force:true});
  result.finishedAt=new Date().toISOString();
  save(join(run,"enforce-pilot-result.json"),result);
  if(drillReport) publish("fault-regression.json",drillReport);
  publish("enforce-pilot-result.json",result);
}
