import {dirname,join,relative} from "node:path";
import {requirements} from "./closure-requirements.mjs";
import {sha,tally,tallyRequirements} from "./closure-accounting.mjs";
import {advancedReceipts,all,commit,consumerBytes,currentConsumer,digest,failedDependencyRun,faultControls,measuredCapability,pilotControls,positive,reportAt,store,tapCases} from "./closure-proof.mjs";
import {benchmark,capabilityControls,classifiedCurrent,cleanProof,historicalDefects,imageInventory,pythonRestore,semanticProof} from "./closure-workstreams.mjs";

// Each expression refers to a named executed assertion, not a test filename.
// Parser tests certify parser behaviour, not adoption by a particular product.
const assertions={
  "BE-01":[/build log prefers footer/,/TRX parser extracts failed/,/^FI-06 /],
  "FE-01":[/^TypeScript parser extracts errors$/],"FE-02":[/^ESLint JSON parser$/],
  "FE-03":[/^Vitest JSON failures$/,/zero-test vitest cannot PASS/,/^FI-07 /],
  "FE-04":[/^Playwright flaky/,/^FI-08 /],"FE-05":[/^depcruise violations$/],
  "SEC-01":[/^security inventory identifies native npm-audit/],"SEC-02":[/^npm audit policy fails on high/],
  "SEC-03":[/^FI-13 /,/^npm audit policy fails on high/],
  "CON-01":[/^OpenAPI validation$/],"CON-02":[/OpenAPI breaking change detects removed path/,/missing baseline does not claim/],
  "PERF-01":[/^performance measurements require fresh real counts/],"PERF-02":[/^performance measurements .*honor tool budget/],
  "WARN-01":[/^build log prefers footer totals and detects MSB/],"WARN-02":[/^FI-14 /,/warning baseline detects newly/],
  "OPT-02":[/^dependency graph orders build/,/^dependency cycle detected/,/^FI-19 /],
  "CORE-01":[/^valid config loads/,/^invalid config fails schema/,/unknown adapter is a blocking config diagnostic/],
  "CORE-02":[/^FI-04 /,/unrecognized mandatory prerequisite FAILs/],
  "CORE-03":[/^FI-01 /,/required pass \+ optional blocked/,/no passing evidence cannot certify/,/informational score never overrides/],
  "CORE-05":[/^FI-15 /,/^FI-16 /,/^FI-17 /,/HTML escapes injection attempts/],
  "CORE-06":[/^FI-05 /,/^FI-20 /,/stale pointer.*cannot certify/],
  "CORE-07":[/^FI-21 /,/HTML and JSON agree on canonical fields/],
  "CORE-10":[/^linux runtime is supported$/,/^windows and macOS native runtimes are rejected/],
  "MIG-03":[/^FI-22 /,/scope quick limitations are explicit/],
  "FINAL-PATCH-12":[/^known placeholders, inventories/,/^moving TRX output/,/^a whole-command skip/,
    /^unavailable commands, declared N\/A/,/^shared_evidence_with allows/,/^no passing evidence cannot certify/],
  "FINAL-PATCH-14":[/^coverage: disjoint sources aggregate/,/^Cobertura validates document/,/measured counts appear in JSON and HTML/],
  "FINAL-PATCH-15":[/^coverage: disjoint sources .*apply only selected policy/,/required coverage cannot pass/],
  "FINAL-PATCH-16":[/^required coverage cannot pass missing, stale/,/^Cobertura validates document/,/^coverage: disjoint sources/],
  "FINAL-PATCH-19":[/^reliability: exact classified test/,/required generic adapter overrides cannot bypass/],
  "FINAL-PATCH-20":[/^reliability: exact classified test/,/^required reliability cannot be certified by missing/]
};
const representatives=["life-os-core","shared-dotnet","epilogik-web","epilogik-ui","epilogik-ai","epilogik-contracts","epilogik-infra","epilogik-shared-workflows","epilogik-audit"];
const suite="final-runner-regression.json", inventory="02-workspace-inventory.json",idFile="local-candidate.json",imagesFile="local-images.json",
  controlsFile="capability-controls.json",pyFile="python-consumer-run.json",faultFile="fault-regression.json",pilotFile="enforce-pilot-result.json";

export function evidenceMap({rows,linux,runtime,faults,pilot,candidate,lifeInventory,out,central,workspace,version,archivedMeasurements,transition}){
  const disk=store(out),src=store(central),ws=store(workspace);
  const map=Object.fromEntries(requirements.map(({id})=>[id,{status:"NOT_STARTED",evidence:[]}]));
  const set=(ids,status,ev,detail)=>{for(const id of ids.split(" ")){
    if(!Object.hasOwn(map,id))throw Error(`Unknown evidence requirement: ${id}`);
    map[id]={status,evidence:[...new Set(ev)],...(detail?{detail}:{})};
  }};
  const verify=(ids,ev,detail)=>set(ids,"VERIFIED",ev,detail);
  const partial=(ids,ev,detail)=>set(ids,"IMPLEMENTED_UNVERIFIED",ev,detail);
  const source=(ids,file,match)=>{if(match.test(src.text(file)))partial(ids,[relative(out,join(central,file))],"Implementation present; required current proof not yet established.");};
  source("FE-06 FINAL-PATCH-13 FINAL-PATCH-14 FINAL-PATCH-15 FINAL-PATCH-16 FINAL-PATCH-17","runner/src/evidence/coverage.ts",/cobertura/i);
  source("REL-01 REL-02 FINAL-PATCH-18 FINAL-PATCH-19 FINAL-PATCH-20 FINAL-PATCH-21","runner/src/evidence/reliability.ts",/scenario/);
  source("FINAL-PATCH-05 FINAL-PATCH-06 FINAL-PATCH-22 FINAL-PATCH-23 FINAL-PATCH-25","scripts/host-qe.mjs",/Dockerfile\.python/);
  source("FINAL-PATCH-34 FINAL-PATCH-35 FINAL-PATCH-36","scripts/local-distribution.mjs",/gitTree/);
  source("MIG-05 FINAL-PATCH-37","templates/project/.cursor/skills/epilogik-quality-engineering/SKILL.md",/targeted checks/);
  const consumers=rows.filter(r=>r.role==="consumer"),byName=new Map(consumers.map(r=>[r.name,r]));
  const row=n=>byName.get(n),refs=n=>row(n)?.evidence?[relative(out,join(workspace,row(n).evidence.path))]:[];
  const report=new Map(consumers.map(r=>[r.name,currentConsumer(r,runtime,ws,transition)])),raw=n=>report.get(n);
  const complete=n=>!!raw(n) && row(n).evidence.applicationChecksCompleted===true && !row(n).evidence.toolchainBlocked &&
    (row(n).outcome==="FAIL" || row(n).outcome===`PASS_${raw(n).scope.toUpperCase()}`);
  const cases=tapCases(linux,runtime,disk),tested=(...patterns)=>patterns.every(re=>cases.some(name=>re.test(name)));
  const suiteEv=cases.length?[suite,linux.log]:[];
  for(const [id,patterns] of Object.entries(assertions))if(tested(...patterns))verify(id,suiteEv);
  const verified=id=>map[id].status==="VERIFIED";
  if(["FE-01","FE-02","FE-03","FE-04","FE-05"].every(verified))verify("FE-07",suiteEv,"Native frontend adapter tests, not whole-product execution.");
  if(/Status:\*\* Accepted/.test(disk.text("adr-linux-only-runtime.md")) && /not native EQES execution targets/.test(disk.text("adr-linux-only-runtime.md")))
    set("CORE-10-NATIVE","SUPERSEDED_BY_APPROVED_DECISION",["adr-linux-only-runtime.md"]);
  const sourceAttested=!!candidate && digest(runtime) && candidate.runtimeSha256===runtime && commit(candidate.commit) && commit(candidate.gitTree) &&
    candidate.commit===linux?.sourceCommit && candidate.gitTree===linux?.sourceTree;
  const testFiles=src.names("runner/test").filter(f=>f.endsWith(".test.mjs"));
  const full=cases.length>0 && testFiles.length>0 && linux.files?.length===testFiles.length && testFiles.every(f=>linux.files.includes(f));
  if(full)verify("FINAL-01",suiteEv);
  if(full && sourceAttested)verify("FINAL-PATCH-29",[...suiteEv,idFile],"Full suite rebuilt from the attested source tree.");
  else if(cases.length)partial("FINAL-PATCH-29",suiteEv,"Runner results lack a matching immutable source/test-suite attestation.");
  const counts=tally(rows),catalog=tallyRequirements(requirements.map(r=>({...r,...map[r.id]})));
  const discovered=counts.consumers>0 && rows.filter(r=>r.role==="platform-runner").length===1 && rows.every(r=>commit(r.gitRevision)) &&
    consumers.every(r=>digest(r.configSha256) && ws.matches(`${r.path}/epilogik-quality.yml`,r.configSha256));
  if(discovered){
    verify("MIG-01 FINAL-PATCH-01",[inventory]);
    if(consumers.every(r=>r.profile && Array.isArray(r.mandatoryChecks)))verify("MIG-02",[inventory]);
    if(consumers.every(r=>r.configPin===version && r.manifestPin===version))verify("MIG-04",[inventory]);
    if(tested(/^closure accounting separates consumer evidence/,/^a stale pointer/))verify("FINAL-PATCH-02",[inventory,...suiteEv]);
    if(catalog.historical===55 && catalog.finalPatch===37 && catalog.aspect===1 && tested(/^requirements have unique atomic IDs/))
      verify("FINAL-PATCH-03",["../../../scripts/closure-requirements.mjs",...suiteEv]);
    if(consumers.every(r=>r.evidence && reportAt(ws,r.evidence.path,r.evidence.sha256,r.name)?.runId===r.evidence.runId))
      verify("MIG-06",[inventory],"Each consumer has a validated Linux result for its stated scope. Runtime matches and historical executions are reported separately.");
  }
  const auditFile="semantic/consumer-command-audit.json",audit=disk.json(auditFile);
  if(discovered && consumers.every(r=>r.placeholderMandatory?.length===0) && audit?.inspected===consumers.length &&
    audit.consumers?.length===consumers.length && audit.mandatoryKnownInvalid?.length===0 && consumers.every(r=>
      audit.consumers.some(a=>a.name===r.name && a.configSha256===r.configSha256 && all(a.commands,c=>c.id && (c.mode!=="required" || (c.command&&!c.knownInvalid)))))){
    verify("FINAL-PATCH-08",[auditFile,inventory]);
  }else if(positive(audit?.inspected))partial("FINAL-PATCH-08",[auditFile],"Prior audit does not match all current configurations.");
  for(const [n,id] of [["epilogik-contracts","09"],["epilogik-infra","10"],["epilogik-shared-workflows","11"]]){
    const proof=semanticProof({name:n,row:row(n),report:raw(n),disk,ws});
    if(proof)verify(`FINAL-PATCH-${id}`,[proof,...refs(n)],"Current semantic regression; this does not assert that historical mutation controls were rerun.");
    else if(disk.json(`semantic/${n}/controls.json`)?.negative?.gate==="FAIL")
      partial(`FINAL-PATCH-${id}`,[`semantic/${n}/controls.json`],"Paired controls retained; matching candidate execution not established.");
  }

  const benchFile="opt-benchmark.json",b=benchmark(disk.json(benchFile),runtime,disk);
  for(const [key,id] of Object.entries({baseline:"OPT-01",dotnet:"OPT-03",frontend:"OPT-04",parallel:"OPT-05",comparison:"OPT-07"}))
    if(b[key])verify(id,[benchFile,"opt-linux-probe.mjs"],"Bounded measured build slice; not a whole-application speedup.");
  const faultsOk=faultControls(faults,runtime,disk,src),pilotOk=pilotControls(pilot,runtime,disk);
  if(faultsOk.original)verify("CORE-09",[faultFile,faults.rawEvidence]);
  if(faultsOk.additional)verify("FINAL-PATCH-30",[faultFile,faults.rawEvidence]);
  if(pilotOk)verify("CORE-04 FINAL-05 FINAL-PATCH-33",[pilotFile,`${pilot.run}/enforce-pilot-result.json`]);
  if(pilotOk && tested(/^FI-20 /))verify("OPT-06",[pilotFile,...suiteEv],"Interrupted container and invalidated current evidence.");
  if(faultsOk.additional && pilotOk && tested(/mutation: required FAIL/,/mutation: HTML injection/))
    verify("FINAL-03 FINAL-04",[faultFile,pilotFile,...suiteEv],"Independent executable fault controls and mutation assertions.");
  const evidence=[...(archivedMeasurements??advancedReceipts(disk,runtime))];
  const domainConfig="advanced-evidence/lifeos-domain.yml",uiConfig="advanced-evidence/ui-target.yml",aiConfig=`${row("epilogik-ai")?.path}/epilogik-quality.yml`;
  // An inventory of declared producers or classified tests is a source audit,
  // distinct from executing those producers/tests on this candidate.
  if(/XPlat Code Coverage/.test(disk.text(domainConfig)) && /format: cobertura/.test(disk.text(domainConfig)) &&
    /vitest run --coverage/.test(disk.text(uiConfig)) && /format: istanbul-summary/.test(disk.text(uiConfig)) &&
    /eqes_core_coverage\.py/.test(ws.text(aiConfig)) && /format: cobertura/.test(ws.text(aiConfig)))
    verify("FINAL-PATCH-13",[domainConfig,uiConfig,relative(out,join(workspace,aiConfig))],"Source inventory: Coverlet, Vitest/V8 and coverage.py; execution is assessed separately.");
  if(/category: duplicate_message_delivery/.test(disk.text(domainConfig)) && /category: idempotency/.test(disk.text(domainConfig)) &&
    /--logger "trx/.test(disk.text(domainConfig)) && /parseTrxXml/.test(src.text("runner/src/evidence/reliability.ts")))
    verify("FINAL-PATCH-18",[domainConfig,"../../../runner/src/evidence/reliability.ts"],"Declared faults and native producer inspected; not a current execution claim.");
  for(const r of consumers){
    const run=raw(r.name);if(!run)continue;
    for(const c of run.checks.filter(c=>["coverage","reliability"].includes(c.id)))
      if(measuredCapability(c,run,path=>ws.bytes(`${r.path}/${path}`)))evidence.push({name:r.name,id:c.id,evidence:refs(r.name)});
  }
  const measured=(n,id)=>evidence.find(e=>e.name===n && e.id===id);
  const lifeCov=measured("life-os-core","coverage"),tsCov=measured("epilogik-ui","coverage")??measured("epilogik-web","coverage"),pyCov=measured("epilogik-ai","coverage");
  if(tsCov && ["FINAL-PATCH-14","FINAL-PATCH-15","FINAL-PATCH-16"].every(verified))verify("FE-06",[...tsCov.evidence,...suiteEv],"Current frontend measurement and configured-policy controls, not a universal threshold.");
  if(lifeCov && tsCov && pyCov){
    const ev=[...lifeCov.evidence,...tsCov.evidence,...pyCov.evidence];
    verify("FINAL-PATCH-17",ev,"Scoped .NET, TypeScript and Python native coverage; not whole-product thresholds.");
  }
  const rel=measured("life-os-core","reliability");
  if(rel){
    verify("REL-01 FINAL-PATCH-21",rel.evidence,"Only the named executed scenarios.");
    if(["FINAL-PATCH-19","FINAL-PATCH-20"].every(verified))verify("REL-02",[...rel.evidence,...suiteEv]);
  }
  const py=disk.json(pyFile),ai="epilogik-ai",aiRow=row(ai),aiRun=raw(ai),restored=pythonRestore(py,aiRow,ws);
  const tooling=["python","ruff","pytest","pyright","coverage"];
  if(restored && tooling.every(t=>py.prerequisites?.some(p=>p.id===t && p.detected && p.status==="PASS")))
    verify("FINAL-PATCH-04",[pyFile],"Consumer toolchain inventory and locked restore; not a claim about a new AI gate.");
  const imgs=disk.json(imagesFile),imgOK=imageInventory(imgs,version),launcher=src.bytes("scripts/host-qe.mjs");
  const launcherSha=launcher && sha(launcher);
  const controlFiles=[...disk.names().filter(f=>/^capability-rc(?:-[\w-]+)?\.json$/.test(f)),controlsFile];
  const controls=controlFiles.flatMap(f=>{
    const data=disk.json(f);
    return Array.isArray(data)?data.filter(c=>c.runId?c.runtimeSha256===runtime && (!c.launcherSha256 || c.launcherSha256===launcherSha):
      c.launcherSha256===launcherSha).map(c=>({...c,receipt:f})):[];
  });
  const controlEv=(...ids)=>[...new Set(controls.filter(c=>ids.includes(c.id)).map(c=>c.receipt))];
  const ctrl=capabilityControls(controls,runtime,launcherSha);
  if(imgOK && restored && ctrl.python && tested(/^pytest distinguishes/,/^ruff and pyright/))
    verify("FINAL-PATCH-05",[imagesFile,...controlEv("python"),pyFile,...suiteEv],"Local Python image; same central Linux executable.");
  if(imgOK && ctrl.selection)verify("FINAL-PATCH-06",[imagesFile,...controlEv("default-standard","python","missing-python","unsupported-capability","wrong-image-capability","wrong-runner-pin")]);
  // Live credentials can block a required application tier after the native
  // Linux toolchain has run. Do not turn that blocked gate into a product PASS.
  const nativePython=aiRun?.scope==="regression" && tooling.every(t=>aiRun.environment.prerequisites?.some(p=>p.id===t && p.status==="PASS")) &&
    ["ruff","pyright","pytest"].every(t=>aiRun.checks.some(c=>c.adapter===t && c.exitCode!=null && ["FAIL","PASS"].includes(c.status) &&
      [c.structured?.artifact,...(c.structured?.artifacts??[])].some(a=>a && ws.matches(`${aiRow.path}/${a.path}`,a.sha256)))) && !!pyCov;
  if(nativePython)
    verify("FINAL-PATCH-07",refs(ai),`Python regression ${aiRun.gate}; execution proof is not an application PASS.`);
  else if(py?.reportSha256 && restored)partial("FINAL-PATCH-07",[pyFile],"Recorded Python consumer run; full current runtime, required native checks and coverage not all confirmed.");
  const dockerEv=controlEv("missing-daemon","api-without-cli","cli-absent-even-with-daemon");
  if(ctrl.docker && tested(/^Docker CLI and Docker API are independent/,/^Docker API preflight recognizes/))
    verify("FINAL-PATCH-22",[...dockerEv,...suiteEv]);
  if(ctrl.socket)verify("FINAL-PATCH-23",[...dockerEv,...controlEv("undeclared-socket-denied"),"../../linux-execution.md"]);
  const cleanFiles=["clean-npm-ui.json","clean-dotnet-shared.json","clean-dotnet-audit-trusted.json"];
  const clean=cleanFiles.map((f,i)=>cleanProof(disk.json(f),row(["epilogik-ui","shared-dotnet","epilogik-audit"][i]),ws));
  if(clean[2]==="BLOCKED")set("FINAL-PATCH-24","BLOCKED",cleanFiles.filter((_,i)=>clean[i]),"Private-feed restore received HTTP 401 with TLS trust; cached builds do not close this requirement.");
  else if(clean.every(s=>s==="PASS") && restored && ctrl.restore)verify("FINAL-PATCH-24",[...cleanFiles,pyFile,...controlEv("failed-mandatory-restore")]);
  if(imgOK && ctrl.standard && ctrl.python && ctrl.restore && pilotOk && restored && clean[0]==="PASS" && clean[1]==="PASS")
    verify("FINAL-PATCH-25",[imagesFile,...controlEv("default-standard","python","failed-mandatory-restore"),pyFile,...cleanFiles.slice(0,2),pilotFile],"Local standard and Python capability images; no private-feed success or publication claimed.");

  const life="life-os-core",lr=raw(life),li=lifeInventory,lifeFile="lifeos-test-inventory.json";
  const lifeNative=lr?.scope==="regression" && lr.checks.some(c=>c.id==="build" && c.required && c.status==="PASS") &&
    ["unit","integration","architecture"].every(id=>lr.checks.some(c=>c.id===id && c.adapter==="dotnet-test" &&
      ["PASS","FAIL"].includes(c.status) && c.structured?.executedTests>0 && !c.structured.staleEvidence));
  if(lifeNative)verify("BE-04",refs(life),`Regression scope ran; application gate ${lr.gate}. Earlier failing projects can prevent later chained projects from executing.`);
  if(li && lr?.scope==="regression" && lr.runId===li.runId && lr.gate===li.gate && li.repository===life &&
    positive(li.totals?.executed) && li.totals.executed===li.totals.passed+li.totals.failed &&
    all(li.files,f=>ws.matches(`${row(life).path}/${f.path}`,f.sha256)) && all(li.tests,t=>t.testId && t.testName && t.check && t.outcome) &&
    li.totals.rows===li.tests.length && li.totals.unique===new Set(li.tests.map(t=>`${t.testId}|${t.testName}`)).size){
    const le=[lifeFile,...refs(life)];
    if(["unit","integration","architecture"].every(id=>li.tests.some(t=>t.check===id)))verify("BE-02",le);
    if(li.unintendedOverlapCount===0 && Array.isArray(li.overlaps) && li.overlaps.every(o=>o.intentional===true))verify("BE-03",le);
    if(li.tests.some(t=>/locali[sz]ation/i.test(t.testName)) && li.tests.filter(t=>/locali[sz]ation/i.test(t.testName)).every(t=>t.outcome==="Passed"))
      verify("BE-05",le);
    const html=ws.text(join(dirname(row(life).evidence.path),"report.html"));
    if(lr.environment.runtimeSha256===runtime && verified("BE-04") && verified("BE-03") && html.includes(lr.runId) && html.includes(`gatePassed=${lr.gatePassed}`) &&
      positive(lr.durationMs) && lr.checks.some(c=>c.id==="build" && c.status==="PASS"))verify("FINAL-PATCH-31",le);
  }
  const ar=raw("epilogik-audit"),ac=ar?.checks.find(c=>c.required && c.id==="unit" && c.adapter==="dotnet-test" &&
    c.status==="BLOCKED" && c.structured?.staleEvidence===true && c.summary.includes("timed out"));
  const auditRefusal=ac && ar.scope==="regression" && ar.gate==="BLOCKED" && ar.environment.prerequisites?.some(p=>p.id==="docker-api" && p.status==="PASS") &&
    ar.checks.some(c=>c.id==="build" && c.required && c.status==="PASS") &&
    consumerBytes(ws,row("epilogik-audit"),ar,ac.logPath)?.includes("A total of 1 test files matched");
  const evaluated=n=>(complete(n) || failedDependencyRun(raw(n),p=>consumerBytes(ws,row(n),raw(n),p)) ||
    (n===ai && nativePython) || (n===life && lifeNative) || (n==="epilogik-audit" && auditRefusal)) && raw(n).checks.some(c=>{
    if(!c.required || !Number.isInteger(c.exitCode) || !["PASS","FAIL"].includes(c.status) || !c.command || !c.logPath)return false;
    const r=raw(n),local=relative(r.environment.cwd,c.logPath);
    if(!local.startsWith(`qe-results/logs/${r.runId}/`))return false;
    // Archive copies retain paths relative to the original results directory.
    const log=ws.text(join(dirname(row(n).evidence.path),local.slice("qe-results/".length)));
    return log.includes(`# command: ${c.command}`) && log.includes("# started:") && log.includes("# finished:");
  });
  if(evaluated("epilogik-web"))verify("FE-08",refs("epilogik-web"),`Only the reported ${raw("epilogik-web").scope} scope.`);
  if(evaluated("epilogik-ui"))verify("FE-09",refs("epilogik-ui"),`Only the reported ${raw("epilogik-ui").scope} scope.`);
  if(complete("shared-dotnet") && raw("shared-dotnet").scope==="regression" &&
    [life,"epilogik-audit"].some(n=>evaluated(n) && raw(n).checks.some(c=>c.id==="build" && c.status==="PASS")))
    verify("BE-06",[...refs("shared-dotnet"),inventory],"Shared-library regression and downstream build in the current cohort.");
  if(representatives.every(n=>evaluated(n) && raw(n).scope==="regression"))
    verify("FINAL-02 FINAL-PATCH-32",[inventory,...(transition?["reader-impact.json"]:[]),...representatives.flatMap(refs)],"Regression scopes exercised; a blocked Audit testhost proves refusal, not passing PostgreSQL tests. Prior executable results count only for digest-checked unchanged execution paths.");
  const regFile="product-defects.json",findingsFile="candidate-findings.json",hist=disk.json(regFile),findings=disk.json(findingsFile)?.findings;
  const histValid=historicalDefects(hist,ws),failures=consumers.filter(r=>r.outcome==="FAIL");
  // Classifying a historical run is valid work; borrowing its product
  // classification for a different report (even in the same repo) is not.
  const explained=failures.every(r=>{
    const e=r.evidence,h=hist?.runs?.find(h=>h.repository===r.name && h.runId===e?.runId && h.scope===e.scope &&
      h.gate===e.gate && h.authority?.some(a=>a.path.endsWith("/report.json") && a.sha256===e.sha256));
    return (h && histValid) || (raw(r.name) && classifiedCurrent(raw(r.name),r,findings,hist,ws));
  });
  if(histValid){
    const ev=[regFile,...(findings?.length?[findingsFile]:[])];
    if(discovered && explained)verify("MIG-07 FINAL-PATCH-26",ev,"Sources classified by run and digest; historical findings remain historical.");
    else partial("MIG-07 FINAL-PATCH-26",ev,"Historical register substantiated; not every selected failure is attributed.");
    if(discovered && explained && tested(/^closure accounting separates/,/^FI-22 /))verify("FINAL-PATCH-28",[...ev,inventory,...suiteEv]);
  }
  const remFile="product-fixture-remediation.json",rem=disk.json(remFile);
  if(rem?.dispositions?.length && rem.historicalRegister?.some(r=>ws.matches(r.path,r.sha256))){
    partial("FINAL-PATCH-27",[remFile,regFile],"Platform repair, execution and ownership must each have evidence; product-owner work is tracked separately.");
    const platformIssues=hist?.defects?.filter(d=>d.category<=4)??[];
    const fixedPlatform=platformIssues.length>0 && platformIssues.every(d=>d.id==="AI-01" && d.eqesRelated) &&
      ["FINAL-PATCH-06","FINAL-PATCH-07","FINAL-PATCH-12","FINAL-PATCH-22"].every(verified);
    const owned=all(rem.deferredCategory5,d=>d.owner && d.reason && d.disposition==="DEFERRED_PRODUCT_OWNER") &&
      all(rem.dispositions,d=>d.latestExactGate?.runId && d.latestExactGate?.reportSha256 && all(d.category5,c=>c.id && c.outcome && c.runId));
    if(fixedPlatform && owned && explained && verified("FINAL-PATCH-26"))
      verify("FINAL-PATCH-27",[regFile,remFile,controlsFile,pyFile,...refs(ai)],
        "EQES causes were repaired and exercised; product fixture results and owner-dependent work retain their individual dispositions. Not all fixtures are certified.");
  }
  // Portable references require a real run whose *native* relative references
  // can be resolved outside the producing container.
  const portable=evidence.find(e=>e.evidence.some(p=>p.endsWith(".tar.gz")));
  if(portable && tested(/^FI-15 /,/^FI-16 /))verify("CORE-08",[...portable.evidence,...suiteEv]);
  const skill="templates/project/.cursor/skills/epilogik-quality-engineering/SKILL.md",rule="templates/project/.cursor/rules/epilogik-quality.mdc";
  const workflow=[skill,rule].every(f=>[version,"doctor","gate.env","gatePassed=true","Linux","deploy"].every(t=>src.text(f).toLowerCase().includes(t.toLowerCase())));
  if(workflow && tested(/^install syncs a matching launcher and pin/) && consumers.some(r=>evaluated(r.name)))
    verify("MIG-05",[relative(out,join(central,skill)),relative(out,join(central,rule)),...suiteEv,inventory]);
  if(sourceAttested && full){
    verify("FINAL-PATCH-34",[idFile,suite],"Validated immutable Git tree and local source/runtime archives; independently rebuilt and exercised.");
    const smoke=candidate.smoke,dir=smoke?.evidenceDirectory,smokeFile=`${dir}/report.json`;
    const report=smoke && reportAt(src,smokeFile,smoke.reportSha256,"distribution-smoke");
    const smoked=report && smoke.ok && smoke.sourceCommit===candidate.commit && smoke.sourceTree===candidate.gitTree &&
      smoke.runtimeSha256===runtime && smoke.os==="linux" && smoke.consumerRunnerCopied===false && smoke.runnerVersion===version &&
      smoke.commands?.includes("doctor") && smoke.commands.includes("test --scope quick --require-gate-pass") &&
      smoke.scope==="quick" && smoke.gate==="PASS" && smoke.gatePassed===true && report.scope===smoke.scope &&
      report.runId===smoke.runId && report.runnerVersion===version && report.environment.runtimeSha256===runtime &&
      report.gatePassed && report.checks.some(c=>c.id==="unit" && c.required && c.status==="PASS" && c.exitCode===0) &&
      src.matches(`${dir}/gate.env`,smoke.gateEnvSha256) && src.text(`${dir}/report.html`).includes(smoke.runId) &&
      ["source","runtime"].every(type=>candidate.artifacts?.some(a=>a.path.endsWith(`-${type}.tar.gz`) &&
        dir===`${dirname(a.path)}/smoke/${smoke.runId}`));
    if(smoked && verified("MIG-04") && imgOK && src.json("runner/package.json")?.version===version &&
      src.json("runner/package-lock.json")?.version===version && workflow && src.text("docs/installation.md").includes(version) &&
      src.text("docs/linux-execution.md").includes(version) && imgs.images.every(i=>candidate.images?.some(x=>x.id===i.id && x.capability===i.capability)) &&
      smoke.reportSchemaVersion===report.schemaVersion && all(smoke.onboardingPins,f=>f.endsWith(".yml")))
      verify("FINAL-PATCH-35",[idFile,imagesFile,inventory,...suiteEv,relative(out,join(central,smokeFile))]);
    if(smoked && imgOK && imgs.images.every(i=>candidate.images?.some(x=>x.id===i.id && x.capability===i.capability)))
      verify("FINAL-PATCH-36",[idFile,imagesFile,relative(out,join(central,smokeFile))]);
    if(verified("MIG-05") && [skill,rule].every(f=>/isolated/i.test(src.text(f)) && /rerun/i.test(src.text(f)) && /shared/i.test(src.text(f))))
      verify("FINAL-PATCH-37",[idFile,...map["MIG-05"].evidence]);
  }
  // Keep attempted work visible without promoting its last successful run.
  const pending=(ids,ev,detail)=>{for(const id of ids.split(" "))if(map[id].status==="NOT_STARTED")set(id,"IN_PROGRESS",ev,detail);};
  if(cases.length&&!full)pending("FINAL-01",suiteEv,"Named tests ran, but the executed file list does not cover the current suite.");
  if(discovered && consumers.some(r=>r.evidence)){
    pending("MIG-06",[inventory],"Not all selected consumer reports match the current runtime and configuration.");
    pending("FINAL-02 FINAL-PATCH-32",[inventory],"Representative regression cohort is incomplete.");
    if(histValid)pending("FINAL-PATCH-28",[regFile,inventory],"Some selected execution outcomes lack complete, run-bound attribution.");
  }
  for(const [name,ids] of [[life,"BE-02 BE-03 BE-04 BE-05 FINAL-PATCH-31"],["shared-dotnet","BE-06"],["epilogik-ui","FE-09"],["epilogik-web","FE-08"]]){
    const rr=row(name),e=rr?.evidence;
    if(e && reportAt(ws,e.path,e.sha256,name))pending(ids,refs(name),`Retained ${e.scope} ${e.gate}; current, complete requirement-specific proof not established.`);
    else {
      const file=`rc-${name}-regression.json`,attempt=disk.json(file);
      if(attempt?.runId && attempt.scope==="regression" && digest(attempt.files?.["report.json"]) && attempt.run?.log &&
        disk.text(attempt.run.log).includes(`EQES gate: ${attempt.gate}`))pending(ids,[file,attempt.run.log],"Recorded regression attempt, not current certification.");
    }
  }
  return map;
}
