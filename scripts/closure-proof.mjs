// Read-only evidence access. A receipt can name a different root (consumer,
// closure, or advanced archive); never reinterpret that name as a basename.
import {execFileSync} from "node:child_process";
import {readFileSync,readdirSync,realpathSync} from "node:fs";
import {dirname,isAbsolute,join,relative,resolve} from "node:path";
import {isDeepStrictEqual as equal} from "node:util";
import {sha,validateEvidence} from "./closure-accounting.mjs";
import {unaffectedRegression} from "./closure-reader-impact.mjs";

export const digest=s=>typeof s==="string" && /^[a-f0-9]{64}$/.test(s);
export const commit=s=>typeof s==="string" && /^[a-f0-9]{40}$/.test(s);
export const all=(a,p)=>Array.isArray(a) && a.length>0 && a.every(p);
export const positive=n=>Number.isSafeInteger(n) && n>0;
const safe=f=>typeof f==="string" && f.length>0 && !isAbsolute(f) && !f.startsWith("-") &&
  !/[\\:\0]/.test(f) && !f.split("/").some(part=>["",".",".."].includes(part));
export function store(root) {
  const real=realpathSync.native(root);
  const path=f=>{
    if(!safe(f))return null;
    try {const p=realpathSync.native(resolve(real,f)),r=relative(real,p);return r&&!r.startsWith("..")&&!isAbsolute(r)?p:null;} catch{return null;}
  };
  const bytes=f=>{try {const p=path(f);return p && readFileSync(p);} catch{return null;}};
  const text=f=>bytes(f)?.toString("utf8").replace(/^\uFEFF/,"")??"";
  return {root,path,bytes,text,json:f=>{try{return JSON.parse(text(f));}catch{return null;}},
    names:f=>{try{return readdirSync(f===undefined?real:path(f)).sort();}catch{return [];}},
    matches:(f,h)=>{if(!digest(h))return false;const b=bytes(f);return b!==null && sha(b)===h;}};
}

export function tapCases(linux,runtime,disk) {
  if(!digest(runtime)||linux?.os!=="linux" || linux.runtimeSha256!==runtime || linux.complete!==true || linux.exitCode!==0 ||
      !positive(linux.tests) || linux.tests!==linux.passed || [linux.failed,linux.skipped,linux.cancelled].some(n=>n!==0) ||
      !disk.matches(linux.log,linux.logSha256))return [];
  const tap=disk.text(linux.log), entries=[...tap.matchAll(/^ok (\d+) - (.+?)\r?$/gm)];
  if(entries.length!==linux.tests || entries.some(([_,n,name],i)=>Number(n)!==i+1 || /# (?:SKIP|TODO)/i.test(name)) ||
     /^not ok /m.test(tap) || !["tests","pass","fail","skipped","cancelled","todo"].every(k=>
       Number(tap.match(new RegExp(`^# ${k} (\\d+)\\r?$`,"m"))?.[1])===(["tests","pass"].includes(k)?linux.tests:0)))return [];
  return entries.map(x=>x[2]);
}

export function reportAt(files,path,expected,name) {
  if(!files.matches(path,expected))return null;
  const r=files.json(path),dir=dirname(path),at=n=>join(dir,n);
  try {validateEvidence(r,files.json(at("current.json")),files.text(at("gate.env")),name);return r;}catch{return null;}
}
export function currentConsumer(row,runtime,files,transition) {
  const e=row?.evidence;
  if(!digest(runtime)||row?.role!=="consumer" || !e || !files.matches(`${row.path}/epilogik-quality.yml`,row.configSha256))return null;
  const r=reportAt(files,e.path,e.sha256,row.name);
  const identity=r && ((e.candidateMatch && r.environment.runtimeSha256===runtime) ||
    (transition?.current===runtime && unaffectedRegression(r,transition)));
  return identity && r.environment.configSha256===row.configSha256 &&
    r.runnerVersion===row.configPin && r.runnerVersion===row.manifestPin && r.runId===e.runId && r.scope===e.scope &&
    r.gate===e.gate && e.gatePassed===r.gatePassed ? r:null;
}
export function consumerBytes(ws,row,r,producerPath,expected){
  if(typeof producerPath!=="string" || !r?.environment?.cwd)return null;
  const key=isAbsolute(producerPath)?relative(r.environment.cwd,producerPath):producerPath;
  if(!safe(key) || !key.startsWith(`qe-results/logs/${r.runId}/`))return null;
  const archived=join(dirname(row.evidence.path),key.slice("qe-results/".length));
  for(const path of new Set([archived,join(row.path,key)])){
    const b=ws.bytes(path);
    if(b && (expected===undefined || (digest(expected) && sha(b)===expected)))return b;
  }
  return null;
}

// A regression can prove the platform stopped at a failed dependency without
// proving the downstream consumer tests ran. Require the actual upstream log.
export function failedDependencyRun(r,read){
  if(r?.scope!=="regression" || r.gate!=="FAIL" || r.gatePassed!==false ||
     !r.environment?.prerequisites?.every(p=>p.status==="PASS"))return false;
  const required=r.checks.filter(c=>c.required),failed=required.filter(c=>c.status==="FAIL");
  if(!failed.length || !required.some(c=>c.status==="BLOCKED"))return false;
  const causes=new Set();
  for(const c of failed){
    if(!Number.isInteger(c.exitCode)||c.exitCode===0 || !c.command || !c.logPath)return false;
    const log=read(c.logPath)?.toString()??"";
    if(!log.includes(`# command: ${c.command}`)||!log.includes("# started:")||!log.includes("# finished:"))return false;
    const budget = /^Command timed out after (\d+)ms\./.exec(c.summary ?? "");
    const logStart=Date.parse(/^# started: ([^\r\n]+)$/m.exec(log)?.[1]??"");
    const logEnd=Date.parse(/^# finished: ([^\r\n]+)$/m.exec(log)?.[1]??"");
    const confirmedTimeout = c.reason==="timeout" && budget && Number(budget[1])>0 &&
      logEnd-logStart>=Number(budget[1]) && c.durationMs>=Number(budget[1]) &&
      logStart>=Date.parse(c.startedAt) && logEnd<=Date.parse(c.finishedAt);
    if(!confirmedTimeout && !["nonzero_exit","assertion","compilation"].includes(c.reason))return false;
    causes.add(c.id);
  }
  return required.every(c=>["PASS","FAIL"].includes(c.status) || (c.status==="BLOCKED" && c.reason==="prerequisite" &&
    c.exitCode===null && causes.has(/^Not executed because dependency "([^"]+)" failed or was blocked\.$/.exec(c.summary)?.[1])));
}

// Keep member names relative to the producing checkout. Stream a single
// declared member to stdout; never unpack an evidence archive onto the host.
function member(path,key) {
  if(!safe(key))return null;
  try{return execFileSync("tar",["-xzOf",path,"--",key],{timeout:15000,maxBuffer:40*1024*1024,stdio:["ignore","pipe","pipe"]});}catch{return null;}
}
export function measuredCapability(c,r,read) {
  const s=c?.structured;
  if(c?.status!=="PASS" || !s || s.consumer!==r.application || s.scope!==r.scope || s.runId!==r.runId ||
     s.capability!==c.id)return false;
  const native=a=>a?.path?.startsWith(`qe-results/logs/${r.runId}/`) && safe(a.path) && positive(a.bytes) && digest(a.sha256) &&
    ((b)=>b?.length===a.bytes && sha(b)===a.sha256)(read(a.path));
  if(c.id==="reliability")return native(s.artifact) && !!s.nativeRunId && all(s.scenarios,x=>x.id && x.testId && x.test && x.category &&
    x.fault && x.expected && x.observed && x.outcome==="Passed") && new Set(s.scenarios.map(x=>x.testId)).size===s.scenarios.length &&
    s.uniqueScenarioTests===s.scenarios.length && s.passedTests>=s.scenarios.length && s.executedTests>=s.passedTests;
  const lines=s.metrics?.lines;
  return c.id==="coverage" && s.evidenceValid===true && positive(lines?.total) && Number.isInteger(lines.covered) &&
    lines.covered>=0 && lines.covered<=lines.total && positive(s.sourceCount) && all(s.artifacts,native) &&
    all(s.projects,x=>x.name && x.metrics?.lines) && all(s.workspaces,x=>x.name && x.metrics?.lines) &&
    Array.isArray(s.policies) && (s.policies.length>0 || s.thresholdCertified===false);
}
export function advancedReceipts(disk,runtime) {
  const found=[];
  for(const [slug,name] of [["lifeos","life-os-core"],["ui","epilogik-ui"]]){
    const dir=`advanced-evidence/${slug}`;
    for(const f of disk.names(dir).filter(f=>f.endsWith(".json"))){
      const file=`${dir}/${f}`,a=disk.json(file);
      if(!a || a.consumer!==name || a.runtimeSha256!==runtime || !commit(a.sourceCommit) || !digest(a.configSha256) ||
         f!==`${a.runId}.json` || a.archive!==`${slug}/${a.runId}.tar.gz`)continue;
      const archive=`advanced-evidence/${a.archive}`;
      if(!disk.matches(archive,a.archiveSha256))continue;
      const read=k=>member(disk.path(archive),k);
      try{
        const r=JSON.parse(read("qe-results/report.json"));
        validateEvidence(r,JSON.parse(read("qe-results/current.json")),read("qe-results/gate.env").toString(),name);
        if(r.environment.runtimeSha256!==runtime || r.environment.configSha256!==a.configSha256 || r.runId!==a.runId ||
           r.scope!==a.scope || r.gate!==a.gate || r.gatePassed!==a.gatePassed)continue;
        for(const c of r.checks.filter(c=>c.required && ["coverage","reliability"].includes(c.id))){
          if(a.measured?.some(m=>m.id===c.id && m.status===c.status && equal(m.structured,c.structured)) &&
            measuredCapability(c,r,read))found.push({name,id:c.id,evidence:[file,archive]});
        }
      }catch{ /* Corrupt or incomplete archive is not an execution receipt. */ }
    }
  }
  return found;
}

const extraCases=["Missing mandatory coverage file","Missing mandatory reliability file","python classified before product execution",
  "docker classified before product execution","Unambiguous placeholder cannot pass","Inflated repository records rejected",
  "Inflated requirement records rejected","Overlapping source cannot double count coverage","Unavailable required package fails clean offline restore; no downstream pass"];
export function faultControls(f,runtime,disk,central){
  const original=digest(runtime) && f?.platform==="linux" && f.runtimeSha256===runtime && f.testProcessExit===0 &&
    central.matches("runner/test/fault-regression.test.mjs",f.testSha256) && disk.matches(f.rawEvidence,f.rawSha256) &&
    f.scenarios?.length===22 && f.scenarios.every((s,i)=>s.id===i+1 && s.result==="PASS" &&
      all(s.assertions,a=>a.assertion && Object.hasOwn(a,"expected") && equal(a.actual,a.expected)));
  return {original,additional:original && extraCases.every(name=>f.additionalNegativeCases?.some(c=>c.assertion===name && c.result==="PASS" &&
    f.scenarios.some(s=>s.id===c.scenario && s.assertions.some(a=>a.assertion===name && equal(a.actual,a.expected)))))};
}
export function pilotControls(p,runtime,disk){
  if(!digest(runtime)||p?.runtimeSha256!==runtime || p.platform!=="linux" || !p.ok || !Array.isArray(p.cases))return false;
  const expected={};
  for(const mode of ["observe","require","enforce"])for(const gate of ["PASS","FAIL","BLOCKED"])
    expected[`${mode}-${gate.toLowerCase()}`]=[gate,mode==="observe"||gate==="PASS"?0:1];
  Object.assign(expected,{"override-enforce-fail":["FAIL",1],"invalid-evidence":["BLOCKED",1],"missing-toolchain":["BLOCKED",1]});
  const gateFields=key=>Object.fromEntries(disk.text(key).trim().split(/\r?\n/).map(x=>x.split("=")));
  const stopped=`${p.run}/interrupted`,ptr=disk.json(`${stopped}/qe-results/current.json`),interruptEnv=gateFields(`${stopped}/qe-results/gate.env`);
  return Object.entries(expected).every(([label,[gate,exit]])=>{
    const c=p.cases.find(x=>x.label===label);
    if(!c || c.artifacts!==`${p.run}/${label}` || c.gate!==gate || c.gatePassed!==(gate==="PASS") ||
       c.runtimeSha256!==runtime || ![c.cliPid1Exit,c.dockerRunExit,c.envPolicyExit,c.reportPolicyExit].every(x=>x===exit))return false;
    const root=c.artifacts,state=disk.json(`${root}/container-state.json`),f=`${root}/qe-results/report.json`;
    const r=reportAt(disk,f,c.reportSha256,"controlled-enforcement-pilot");
    const env=gateFields(`${root}/qe-results/gate.env`);
    return r && r.runId===c.runId && r.gate===gate && r.processExitCode===exit && r.environment.runtimeSha256===runtime &&
      disk.matches(`${root}/epilogik-quality.yml`,c.configSha256) && r.environment.configSha256===c.configSha256 &&
      env.EQES_PROCESS_EXIT_CODE===String(exit) && env.EQES_PROCESS_EXIT_POLICY===r.processExitPolicy &&
      disk.json(`${root}/test.log.command.json`)?.exit===exit && disk.text(`${root}/qe-results/report.html`).includes(`Gate: ${gate} · gatePassed=${gate==="PASS"}`) &&
      state?.status==="exited" && state.exit===exit && state.image===p.imageId && state.pid1?.includes("/engine/runner/dist/index.js");
  }) && p.invalidConfig?.cliPid1Exit===2 && p.invalidConfig.dockerRunExit===2 && p.invalidConfig.reportProduced===false &&
    p.invalidConfig.gateProduced===false && p.interrupted?.currentGate==="IN_PROGRESS" && p.interrupted.currentGatePassed===false &&
    p.interrupted.cliPid1Exit===137 && p.interrupted.priorRunId!==p.interrupted.interruptedRunId &&
    disk.json(`${stopped}/test.log.command.json`)?.exit===137 && ptr?.gate==="IN_PROGRESS" && ptr.gatePassed===false &&
    ptr.runId===p.interrupted.interruptedRunId && interruptEnv.EQES_RUN_ID===ptr.runId && interruptEnv.EQES_GATE_PASSED==="false" &&
    disk.json(`${stopped}/qe-results/report.json`)?.runId===p.interrupted.priorRunId &&
    disk.json(`${p.run}/invalid-config/test.log.command.json`)?.exit===2 && !disk.path(`${p.run}/invalid-config/qe-results/report.json`) &&
    p.nativeGuard?.actualCliExit===4 && p.nativeGuard.qualityCommandsExecuted===false && /does not support native execution/.test(disk.text(`${p.run}/native-runtime-guard.log`));
}
