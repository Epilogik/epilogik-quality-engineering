import {dirname,join} from "node:path";
import {execFileSync} from "node:child_process";
import {sha} from "./closure-accounting.mjs";
import {all,commit,consumerBytes,digest,positive,reportAt} from "./closure-proof.mjs";

export function semanticProof({name,row,report,disk,ws}){
  const file=`rc-${name}-regression.json`,r=disk.json(file);
  if(!report || !r || report.scope!=="regression" || !report.gatePassed || r.gate!=="PASS" || r.gatePassed!==true ||
     r.doctor?.exit!==0 || r.run?.exit!==0 || r.runId!==report.runId || r.configSha256!==report.environment.configSha256 ||
     r.runtimeSha256!==report.environment.runtimeSha256 || !["report.json","report.html","current.json","gate.env"].every(f=>
       ws.matches(join(dirname(row.evidence.path),f),r.files?.[f])))return null;
  const expected={
    "epilogik-contracts":[["contract",/json-schema-fixtures: validated [1-9]\d* input file/,/OK required baseline fields present \([1-9]\d*\)/],
      ["lint",/catalog covers [1-9]\d* required public message types/]],
    "epilogik-infra":[["lint",/compose-services: validated [1-9]\d* input file/],["unit",/ok\s+rollback/,/ok\s+drop refused/]],
    "epilogik-shared-workflows":[["lint",/composite-actions: validated [1-9]\d* input file/,/Validated actions\/.+\/action.yml: [1-9]\d* composite steps/]]
  };
  return expected[name]?.every(([id,...assertions])=>{
    const c=report.checks.find(c=>c.id===id && c.required && c.status==="PASS" && c.exitCode===0);
    if(!c || !c.logPath?.includes(`/logs/${report.runId}/`))return false;
    const log=consumerBytes(ws,row,report,c.logPath)?.toString()??"";
    return assertions.every(re=>re.test(log));
  })?file:null;
}

export function benchmark(b,runtime,disk){
  const p=id=>b?.phases?.find(x=>x.name===id),s=p("serial-cold"),c=p("parallel-cold"),w=p("warm"),n=p("changed-negative"),r=p("restored");
  if(!digest(runtime)||b?.runtimeSha256!==runtime || !disk.matches("opt-linux-probe.mjs",b.probeSha256) ||
     !all(b.sources,x=>commit(x.commit) && digest(x.archiveSha256)) || b.doctorExit?.length!==2 || b.doctorExit.some(x=>x!==0) ||
     ![s,c,w,r].every(x=>x?.runId && x.gate==="PASS" && x.gatePassed===true && positive(x.durationMs)) ||
     !n?.runId || n.gate!=="FAIL" || n.gatePassed!==false || n.checks?.unit?.status!=="FAIL" ||
     new Set([s,c,w,n,r].map(x=>x.runId)).size!==5)return {};
  const hashes=all(b.coldSha256,digest) && b.coldSha256.length===b.artifacts?.length && b.changedSha256?.length===b.coldSha256.length;
  const reuse=hashes && b.recoveryByteIdentical===true && b.warmOutputsUntouched===true;
  const dotnet=reuse && s.coreCompile==="compiled" && w.coreCompile==="up-to-date" && n.coreCompile==="compiled" &&
    b.artifacts.some((x,i)=>x.endsWith(".dll") && digest(b.changedSha256[i]) && b.changedSha256[i]!==b.coldSha256[i]);
  const frontend=reuse && all(w.ts,x=>x.decision==="reuse") && n.ts?.some(x=>x.decision==="compile") &&
    n.ts.some(x=>x.decision==="reuse") && b.artifacts.some((x,i)=>x.endsWith(".js") && digest(b.changedSha256[i]) && b.changedSha256[i]!==b.coldSha256[i]);
  const parallel=s.peakWorkers===1 && c.peakWorkers>1 && c.peakWorkers<=b.jobsLimit && c.peakWorkers<=c.jobs;
  return {baseline:true,dotnet,frontend,parallel,comparison:dotnet && frontend && parallel};
}

export function imageInventory(record,version){
  const pair=["standard","python"].map(type=>record?.images?.find(i=>i.capability===type));
  return record?.version===version && record.publication==="NOT_AUTHORIZED" &&
    pair.every(i=>i && i.os==="linux" && Number(i.uid)>0 && /^sha256:[0-9a-f]{64}$/.test(i.id) && i.name.endsWith(`:${version}`) &&
      i.tools?.node && i.tools.npm && all(i.bases,b=>/@sha256:[a-f0-9]{64}$/.test(b))) &&
    pair[0].id!==pair[1].id && !!pair[0].tools.dotnet && !!pair[1].tools.python;
}
export function capabilityControls(records,runtime,hostSource){
  const controls=Array.isArray(records)?records:[],get=id=>controls.find(c=>c.id===id);
  const ran=(id,gate,prereq,status)=>{const c=get(id);return digest(runtime) && c?.runtimeSha256===runtime && !!c.runId &&
    c.exit===(gate==="PASS"?0:1) && c.gate===gate && c.prerequisites?.some(p=>p.id===prereq && p.status===status && (status!=="PASS"||p.detected));};
  // Pre-run launcher refusals have no runner hash. They require a recorded
  // identity of the executing launcher, not a neighbouring runtime-positive row.
  const denied=(id,re)=>{const c=get(id);return c?.exit===2 && re.test(c.error) && digest(c.launcherSha256) && c.launcherSha256===hostSource;};
  const docker=ran("missing-daemon","BLOCKED","docker-api","BLOCKED") && ran("api-without-cli","PASS","docker-api","PASS") &&
    ran("cli-absent-even-with-daemon","BLOCKED","docker-cli","BLOCKED") && ran("cli-absent-even-with-daemon","BLOCKED","docker-api","PASS");
  const standard=ran("default-standard","PASS","node","PASS"),python=ran("python","PASS","python","PASS"),missing=ran("missing-python","BLOCKED","pytest","BLOCKED");
  return {standard,python,missing,docker,socket:docker && denied("undeclared-socket-denied",/opt-in.*declaration/i),
    selection:standard && python && missing && denied("unsupported-capability",/capability/) && denied("wrong-image-capability",/incompatible/) &&
      denied("wrong-runner-pin",/pin/i),restore:ran("failed-mandatory-restore","BLOCKED","restore","BLOCKED")};
}

export function pythonRestore(p,row,ws){
  const a=p?.restore;
  const native=row && a && ws.json(`${row.path}/${a.artifact}`);
  return native && ["completed","pipCheckExit","pipCacheUsed","wheelHashesRequired","localProjectsBuilt","lockSha256","python"].every(k=>a[k]===native[k]) &&
    p?.consumer===row.name && a?.pipCheckExit===0 && a.pipCacheUsed===false && a.wheelHashesRequired===true &&
    positive(a.localProjectsBuilt) && ws.matches(`${row.path}/tests/quality/requirements-linux-py312.lock`,a.lockSha256) &&
    ws.matches(`${row.path}/${a.artifact}`,a.sha256) && Date.parse(a.completed)<=Date.parse(p.startedAt);
}
export function cleanProof(r,row,ws){
  if(!row || !r || !["npm","dotnet"].includes(r.kind) || r.isolated!==true || r.cacheEntriesBefore!==0 || r.tlsVerification!==true ||
    r.restoreIgnoreFailedSources!==false || !commit(r.commit) || !digest(r.manifestSha256))return null;
  const manifest=r.kind==="npm"?"package-lock.json":"nuget.config",root=join(ws.root,row.path);
  // The restore harness builds a Git archive, not the live checkout. An LF
  // blob and a CRLF checkout can legitimately have different SHA-256 values.
  try{
    const blob=execFileSync("git",["-c",`safe.directory=${root}`,"-C",root,"cat-file","blob",`${r.commit}:${manifest}`],{timeout:30000,maxBuffer:40_000_000,stdio:["ignore","pipe","pipe"]});
    if(sha(blob)!==r.manifestSha256)return null;
  }catch{return null;}
  if(r.outcome==="PASS" && r.exit===0 && positive(r.cacheEntriesAfter) && r.diagnostics?.some(x=>/added \d+ packages|Restored .*\.csproj/.test(x)))return "PASS";
  if(r.outcome==="BLOCKED" && r.exit>0 && r.operatorTrustedCaSupplied && !r.credentialSupplied && r.diagnostics?.some(x=>x.includes("401 (Unauthorized)")))return "BLOCKED";
  return null;
}

export function historicalDefects(record,ws){
  return all(record?.runs,r=>{
    const base=`${r.repositoryPath}/qe-results`,hash=r.authority?.find(a=>a.path===`${base}/report.json`)?.sha256;
    const raw=[`${base}/report.json`,`${base}/history/${r.runId}/report.json`].map(p=>reportAt(ws,p,hash,r.repository)).find(Boolean);
    // The historical root pointer can advance. Retained per-run log hashes
    // still prove the observed failure, not the current consumer status.
    return digest(hash) && r.platform==="linux" && r.gate==="FAIL" && r.gatePassed===false &&
      r.certification==="NOT_CERTIFIED" && (!raw || (raw.runId===r.runId && raw.gate===r.gate)) &&
      all(r.checks,x=>ws.matches(x.log,x.logSha256));
  }) && all(record.defects,d=>Number.isInteger(d.category) && d.category>=1 && d.category<=7 &&
    d.owner && d.remediation && d.diagnosis && d.severity && record.runs.some(r=>r.repository===d.repository));
}
export function classifiedCurrent(r,row,findings,hist,ws){
  const named=hist?.runs?.find(h=>h.repository===row.name && h.runId===r.runId && h.scope===r.scope && h.gate===r.gate &&
    h.authority?.some(a=>a.path.endsWith("/report.json") && a.sha256===row.evidence.sha256));
  return all(r.checks.filter(c=>c.required && c.status==="FAIL"),c=>{
    if(named?.checks?.some(x=>x.id===c.id && x.rawStatus==="FAIL" && ws.matches(x.log,x.logSha256)))return true;
    const hits=(findings??[]).filter(f=>f.repository===row.name && f.runId===r.runId && f.scope===r.scope && f.gate==="FAIL" &&
      f.reportSha256===row.evidence.sha256 && f.check===c.id && Number.isInteger(f.category) && f.category>=1 && f.category<=7 &&
      f.owner && f.remediation && f.diagnosis && f.severity && ws.matches(f.evidence,f.evidenceSha256));
    if(!hits.length)return false;
    // One diagnosed case is not closure of a 50-case failure. Findings on
    // parser/type errors may use a diagnostic or log rather than a test ID.
    return !(c.structured?.failedTests?.length) || c.structured.failedTests.every(t=>
      hits.some(f=>f.cases?.some(x=>x.id===t.id && x.name===t.name)));
  });
}
