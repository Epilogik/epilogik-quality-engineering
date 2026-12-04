#!/usr/bin/env node
// Host orchestration only. The runner itself is always launched through host-qe.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const central=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const project=resolve(process.argv[2]||"."), scope=process.argv[3]||"quick";
if(!existsSync(join(project,".git"))||!existsSync(join(project,"epilogik-quality.yml"))) throw Error("Expected a configured application checkout");
const {parse}=createRequire(join(central,"runner/package.json"))("yaml");
const name=parse(readFileSync(join(project,"epilogik-quality.yml"),"utf8")).application.name;
if(!/^[a-zA-Z0-9._-]+$/.test(name)) throw Error("Invalid application evidence name");
const root=join(central,"docs/certification/0.4.0-closure"), result=join(project,"qe-results");
const read=n=>JSON.parse(readFileSync(join(result,n),"utf8"));
const prior=existsSync(join(result,"current.json"))?read("current.json").runId:null;
if (existsSync(join(result,"report.json"))) {
  const previous=read("report.json");
  if (!/^[0-9a-f-]{36}$/i.test(previous.runId)) throw Error("Cannot archive previous report without a valid run ID");
  const archive=join(result,"history",previous.runId);
  mkdirSync(archive,{recursive:true});
  for(const file of ["report.json","report.html",...(prior===previous.runId?["gate.env","current.json"]:[])]) {
    const source=join(result,file),target=join(archive,file);
    if(!existsSync(source)) continue;
    if(!existsSync(target)) copyFileSync(source,target);
    else if(!readFileSync(target).equals(readFileSync(source))) throw Error(`Conflicting existing history: ${previous.runId}/${file}`);
  }
}
const startedAt=new Date().toISOString();
function invoke(phase,args){
  const task=spawnSync(process.execPath,[join(central,"scripts/host-qe.mjs"),"--project",project,...args],{
    cwd:project, encoding:"utf8", env:{...process.env,EQES_HOME:central}, maxBuffer:32*1024*1024,
    timeout:phase==="doctor"?20*60_000:3*3600_000
  });
  const log=`rc-${name}-${scope}-${phase}.log`;
  writeFileSync(join(root,log),`${task.stdout||""}${task.stderr||""}${task.error?.message||""}`);
  return {exit:task.status,signal:task.signal,log};
}
const doctor=invoke("doctor",["doctor"]);
const run=doctor.exit===0?invoke("test",["test","--scope",scope,"--require-gate-pass"]):null;
const record={startedAt,finishedAt:new Date().toISOString(),project:name,scope,doctor,run};
try{
  if(!run) throw Error("Doctor did not complete successfully; no new run");
  const r=read("report.json"), p=read("current.json");
  const fields=Object.fromEntries(readFileSync(join(result,"gate.env"),"utf8").trim().split(/\r?\n/).map(x=>x.split("=")));
  if (r.runId===prior || Date.parse(r.startedAt)<Date.parse(startedAt)-2000 || r.scope!==scope ||
      r.environment.platform!=="linux" || !r.environment.runtimeSha256 || p.runId!==r.runId ||
      p.gate!==r.gate || r.gatePassed!==p.gatePassed || r.gatePassed!==(r.gate==="PASS") ||
      fields.EQES_RUN_ID!==r.runId || fields.EQES_GATE!==r.gate ||
      fields.EQES_SCOPE!==scope || fields.EQES_GATE_PASSED!==String(r.gatePassed) ||
      run.exit!==(r.gatePassed?0:1)) throw Error("Run, runtime, CLI exit and gate triplet did not reconcile");
  const files={};
  for(const name of ["report.json","report.html","current.json","gate.env"]) {
    const bytes=readFileSync(join(result,name));
    if(name==="report.html" && (!bytes.includes(r.runId) || !bytes.includes(`gatePassed=${r.gatePassed}`)))
      throw Error("HTML disagrees with authoritative report");
    files[name]=createHash("sha256").update(bytes).digest("hex");
  }
  Object.assign(record,{runId:r.runId,runtimeSha256:r.environment.runtimeSha256,configSha256:r.environment.configSha256,
    gate:r.gate,gatePassed:r.gatePassed,checks:r.checks.map(c=>({id:c.id,required:c.required,status:c.status})),files});
}catch(error){record.error=error.message;process.exitCode=2;}
writeFileSync(join(root,`rc-${name}-${scope}.json`),JSON.stringify(record,null,2)+"\n");
console.log(JSON.stringify(record));
