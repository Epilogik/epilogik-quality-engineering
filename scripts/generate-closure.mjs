#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkCandidate, inventory, json, sha, tally, tallyRequirements } from "./closure-accounting.mjs";
import { requirements } from "./closure-requirements.mjs";
import { evidenceMap } from "./closure-evidence-map.mjs";
import { advancedReceipts, store } from "./closure-proof.mjs";
import { readerTransition, unaffectedRegression } from "./closure-reader-impact.mjs";
import { runtimeFingerprint } from "../runner/dist/runtime-identity.js";
if(process.platform!=="linux") throw new Error("Generate closure records in the Linux execution environment");
const central=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const workspace=resolve(process.argv[2]||join(central,".."));
const out=join(central,"docs/certification/0.4.0-closure");
const data=n=>existsSync(join(out,n))?json(join(out,n)):null;
const write=(n,body)=>{
  const tmp=join(out,`${n}.${process.pid}.tmp`);
  writeFileSync(tmp,typeof body==="string"?body:`${JSON.stringify(body,null,2)}\n`);
  renameSync(tmp,join(out,n));
};
const version=readFileSync(join(central,"VERSION"),"utf8").trim();
const runtime=await runtimeFingerprint();
const rows=inventory(workspace,central,runtime);
const repos=tally(rows);
const linux=data("final-runner-regression.json");
const faults=data("fault-regression.json");
const pilot=data("enforce-pilot-result.json");
const candidateRecord=data("local-candidate.json");
const candidateIntegrity=checkCandidate(candidateRecord,central,version,runtime);
const candidate=candidateIntegrity.verified?candidateRecord:null;
const transition=readerTransition(central,data("reader-baseline.json"),candidate);
if(transition)write("reader-impact.json",transition);
for(const row of rows.filter(r=>r.evidence)){
  const e=row.evidence;
  e.unchangedPath=!!transition && !e.candidateMatch && e.configSha256===row.configSha256 &&
    unaffectedRegression(json(join(workspace,e.path)),transition);
}
const lifeInventory=data("lifeos-test-inventory.json");
const archivedMeasurements=advancedReceipts(store(out),runtime);
const diskVerdicts=evidenceMap({rows,linux,runtime,faults,pilot,candidate,lifeInventory,out,central,workspace,version,archivedMeasurements,transition});
if(Object.keys(diskVerdicts).some(id=>!requirements.some(r=>r.id===id))) throw new Error("Unknown requirement in evidence mapping");
const rtm=requirements.map(r=>({...r,...diskVerdicts[r.id]}));
for(const r of rtm) for (const e of r.evidence) {
  if(!existsSync(resolve(out,e))) throw new Error(`Missing evidence ${r.id}: ${e}`);
}
const req=tallyRequirements(rtm);
const selected=name=>rows.find(r=>r.name===name)?.evidence;
const effects=Object.fromEntries(["life-os-core","epilogik-ui","epilogik-web","shared-dotnet","epilogik-ai","epilogik-contracts","epilogik-infra","epilogik-shared-workflows","epilogik-audit"].map(name=>{
  const e=selected(name);
  return [name,e?{scope:e.scope,gate:e.gate,candidateMatch:e.candidateMatch,unchangedPath:e.unchangedPath}:null];
}));
const dashboard={version,generatedAt:new Date().toISOString(),runtimeSha256:runtime,requirements:req,repositories:repos,operatingSystems:["linux"],
  runnerRegression:linux, faultRegression:faults?.summary||null, controlledEnforcement:pilot?.runtimeSha256===runtime?pilot.ok:null,
  candidate,candidateIntegrity,readerTransition:transition,
  reportedDuplicateCommands:rows.reduce((n,r)=>n+(r.evidence?.duplicateCommands||0),0),
  lifeosUnintendedOverlap:lifeInventory?.runId===selected("life-os-core")?.runId?lifeInventory?.unintendedOverlapCount??null:null,
  webMandatoryEvidenceFailures:selected("epilogik-web")?.mandatoryEvidenceFailures??null,
  applications:effects, publication:"NOT_AUTHORIZED",globalEnforcement:"NOT_AUTHORIZED"};
const standing=r=>["SUPERSEDED_BY_APPROVED_DECISION","NOT_APPLICABLE","VERIFIED"].includes(r.status);
const immutableControls=linux?.runtimeSha256===runtime && linux?.complete===true && linux?.passed>0 && linux?.failed===0 && linux?.exitCode===0 &&
  linux.sourceCommit===candidate?.commit && linux.sourceTree===candidate?.gitTree &&
  dashboard.controlledEnforcement===true && dashboard.candidate!==null;
const ready=immutableControls && rtm.every(standing);
const localWithLimits=!ready && immutableControls && rtm.every(r=>standing(r) || (r.id==="FINAL-PATCH-24" && r.status==="BLOCKED")) &&
  data("clean-dotnet-shared.json")?.outcome==="PASS" && data("clean-npm-ui.json")?.outcome==="PASS" &&
  data("clean-dotnet-audit-trusted.json")?.outcome==="BLOCKED";
dashboard.releaseReadiness=ready?"TECHNICALLY_READY":localWithLimits?"TECHNICALLY_READY_WITH_EXPLICIT_LIMITATIONS":"NOT_CERTIFIED";
dashboard.globalEnforcementTechnicalReadiness=dashboard.controlledEnforcement===true?"CONTROLLED_PILOT_PASSED":"UNVERIFIED";
dashboard.nativeAdapters=linux?.runtimeSha256===runtime?linux.adapterEvidence??[]:[];
const status=id=>rtm.find(r=>r.id===id)?.status||"NOT_STARTED";
const lifeRun=selected("life-os-core");
const unique=lifeInventory && lifeInventory.runId===lifeRun?.runId?lifeInventory.totals:null;
const defects=data("product-defects.json");
const latestFindings=data("candidate-findings.json")?.findings??[];
const consumers=rows.filter(r=>r.role==="consumer");
for (const r of consumers) {
  const own=(defects?.runs||[]).find(h=>h.repository===r.name && h.runId===r.evidence?.runId);
  const failureIds=(defects?.defects||[]).filter(d=>d.repository===r.name && own);
  const findings=latestFindings.filter(d=>d.repository===r.name && r.evidence && d.runId===r.evidence.runId && d.reportSha256===r.evidence.sha256);
  const categories=[...new Set([...failureIds,...findings].map(d=>d.category).filter(Number.isInteger))];
  r.certification={executionAttempted:!!r.evidence || r.outcome==="INVALID_EVIDENCE",runnerCompleted:!!r.evidence,applicationChecksCompleted:!!r.evidence?.applicationChecksCompleted,
    reportTripletValid:!!r.evidence,gatePassed:r.evidence?.gatePassed??null,scope:r.evidence?.scope??null,
    toolchainBlocked:r.evidence?.toolchainBlocked??null,productDefectDetected:own?.productDefectDetected??(categories.includes(6)?true:findings.length&&findings.every(f=>Number.isInteger(f.category))?false:r.outcome==="FAIL"?null:false),
    categories};
}
const knownFailures=consumers.filter(r=>r.outcome==="FAIL" && r.certification.productDefectDetected===true);
const cleanRecords=readdirSync(out).filter(f=>/^clean-.*\.json$/.test(f)).map(f=>({file:f,outcome:data(f).outcome}));
const pythonProof=data("python-consumer-run.json");
if(pythonProof?.restore?.pipCheckExit===0 && pythonProof.restore.pipCacheUsed===false && pythonProof.restore.wheelHashesRequired===true &&
  pythonProof.restore.localProjectsBuilt>0 && pythonProof.restore.lockSha256===sha(readFileSync(join(workspace,"products/ai/epilogik-ai/tests/quality/requirements-linux-py312.lock"))))
  cleanRecords.push({file:"python-consumer-run.json",outcome:"PASS"});
const privateFeedBlocked=cleanRecords.some(r=>r.file==="clean-dotnet-audit-trusted.json" && r.outcome==="BLOCKED");
const launcherSha=sha(readFileSync(join(central,"scripts/host-qe.mjs")));
const controls=[...readdirSync(out).filter(f=>/^capability-rc(?:-[\w-]+)?\.json$/.test(f)),"capability-controls.json"]
  .flatMap(file=>(data(file)??[]).filter(c=>c.runId?c.runtimeSha256===runtime:c.launcherSha256===launcherSha).map(c=>({...c,file})));
const images=dashboard.candidate?.images ?? data("local-images.json")?.images ?? [];
const certified=id=>status(id)==="VERIFIED"?"CERTIFIED":status(id)==="BLOCKED"?"BLOCKED":"NOT CERTIFIED";
const advanced=archivedMeasurements.filter(x=>x.name==="life-os-core" && x.id==="coverage")
  .map(x=>data(x.evidence[0])).sort((a,b)=>a.finishedAt.localeCompare(b.finishedAt)).at(-1);
const lines=advanced?.measured?.find(c=>c.id==="coverage"&&c.status==="PASS")?.structured?.metrics?.lines;
const applicationVerdict=r=>r?.outcome==="BLOCKED"?"BLOCKED":!(r?.evidence?.candidateMatch||r?.evidence?.unchangedPath)?"NOT CERTIFIED":r.evidence.gatePassed?"CERTIFIED WITH EXPLICIT LIMITATIONS":"NOT CERTIFIED";
const basis=e=>e.candidateMatch?"this runtime":e.unchangedPath?"prior runtime; unchanged path":"historical";
dashboard.verdicts={
  "Central runner":certified("FINAL-PATCH-29"),"Linux execution runtime":certified("CORE-10"),
  "Standard capability environment":certified("FINAL-PATCH-25"),"Python capability environment":certified("FINAL-PATCH-06"),
  "Native adapters":certified("FE-07"),"Coverage evidence":certified("FE-06"),"Reliability evidence":certified("REL-02"),
  "Semantic gate integrity":certified("FINAL-PATCH-12"),"Artifact security":certified("CORE-05"),
  "Docker capability integration":certified("FINAL-PATCH-22"),
  "Dependency restoration":privateFeedBlocked && certified("FINAL-PATCH-25")==="CERTIFIED"?"CERTIFIED WITH EXPLICIT LIMITATIONS":certified("FINAL-PATCH-24"),
  "Report consistency":certified("CORE-07"),"Controlled enforcement":certified("FINAL-PATCH-33"),
  "LifeOS regression":lifeRun?.scope==="regression"?applicationVerdict(consumers.find(r=>r.name==="life-os-core")):"NOT CERTIFIED",
  ...Object.fromEntries(Object.keys(effects).map(n=>[n,applicationVerdict(consumers.find(r=>r.name===n))])),
  "Release technical readiness":ready?"CERTIFIED":localWithLimits?"CERTIFIED WITH EXPLICIT LIMITATIONS":"NOT CERTIFIED",
  "Ecosystem-wide product readiness":"NOT CERTIFIED"};
dashboard.finalMetrics={
  "EQES version":version,"Official execution runtime":"Linux",
  "Candidate source identity":dashboard.candidate?.commit??"NOT FROZEN",
  "Candidate working-tree state":dashboard.candidate?"Frozen source commit; unrelated working files excluded":"No verified immutable source record",
  "Standard image identity":images.find(i=>i.capability==="standard"||i.name?.includes("eqes-linux:"))?.id??null,
  "Python image identity":images.find(i=>i.capability==="python"||i.name?.includes("eqes-linux-python"))?.id??null,
  "Individual historical requirements":req.historical,"Superseded requirements / aspects":`0 whole; ${req.SUPERSEDED_BY_APPROVED_DECISION} native aspect`,
  "Applicable technical requirements":req.applicable,"Verified technical requirements":req.VERIFIED,
  "Implemented but unverified":req.IMPLEMENTED_UNVERIFIED,"Pending technical requirements":req.NOT_STARTED+req.IN_PROGRESS,
  "Blocked technical requirements":req.BLOCKED,
  "Distinct clean-restore blockers":Number(privateFeedBlocked),
  "Genuine technical blockers":privateFeedBlocked?"Audit private-feed package read credential (HTTP 401 after TLS trust was supplied); see blocker register":"See blocker register",
  "Runner tests passed":linux?.runtimeSha256===runtime?linux.passed:null,"Runner tests failed":linux?.runtimeSha256===runtime?linux.failed:null,
  "Original fault scenarios verified":faults?.runtimeSha256===runtime?faults.summary?.originalVerified:null,
  "Additional negative cases verified":faults?.runtimeSha256===runtime?faults.summary?.additionalVerified:null,
  "Coverage certification":certified("FE-06"),"Reliability certification":certified("REL-02"),
  "Python toolchain certification":certified("FINAL-PATCH-06"),"Docker capability certification":certified("FINAL-PATCH-22"),
  "Clean restore certification":cleanRecords.map(r=>`${r.file}: ${r.outcome}`).join("; ")||null,
  "Discovered repositories":repos.repositories,"Applicable consumers":repos.consumers,
  "Consumers with completed execution":consumers.filter(r=>r.certification.applicationChecksCompleted).length,"Completed diagnostic reports (includes BLOCKED)":repos.evaluated,"Consumers with regression PASS":repos.regression,
  "Exact candidate runtime and config":repos.matchingCandidate,"Prior runtime with verified unchanged path":consumers.filter(r=>r.evidence?.unchangedPath).length,
  "Consumers with quick PASS":repos.quick,"Consumers with product FAIL":knownFailures.length,
  "Other FAIL gates (fixture-only or not yet attributed)":repos.failed-knownFailures.length,
  "Consumers blocked by toolchain":rows.filter(r=>r.outcome==="BLOCKED" && r.evidence?.toolchainBlocked).length,
  "Unexecuted applicable consumers":repos.unexecuted,"Placeholder or missing mandatory commands":rows.flatMap(r=>r.placeholderMandatory||[]).length,
  "LifeOS regression gate":lifeRun?.scope==="regression"?`${lifeRun.gate} (${lifeRun.candidateMatch?"this runtime":"historical"})`:null,
  "LifeOS unique tests executed":unique?.executed??null,"LifeOS tests passed":unique?.passed??null,
  "LifeOS tests failed":unique?.failed??null,"LifeOS tests skipped":unique?.skipped??null,
  "LifeOS coverage":lines?`${lines.covered}/${lines.total} lines; targeted ${advanced.target||advanced.scope}, ${advanced.runId}; not whole-solution coverage`:null,"LifeOS execution duration (ms)":lifeRun?.durationMs??null,
  "Shared .NET regression gate":selected("shared-dotnet")?.scope==="regression"?selected("shared-dotnet").gate:null,
  ...Object.fromEntries(["epilogik-web","epilogik-ui","epilogik-ai"].map(name=>[`${name} gate and scope`,effects[name]?`${effects[name].gate} (${effects[name].scope}; ${basis(effects[name])})`:null])),
  "Controlled enforcement pilot":dashboard.controlledEnforcement===true?"PASS":null,"EQES technical readiness":dashboard.releaseReadiness,
  "Release publication authorization":dashboard.publication,"Global enforcement activation":dashboard.globalEnforcement};
dashboard.capabilityControls=[...new Map(controls.map(c=>[c.id,{id:c.id,exit:c.exit,gate:c.gate,receipt:c.file}])).values()];
write("02-workspace-inventory.json",{version,discovery:"Canonical top-level Git roots and nested platform/products checkouts. Umbrella and runner are not consumers.",counts:repos,repositories:rows});
write("requirements.json",rtm);
write("dashboard.json",dashboard);
write("01-requirements-traceability-matrix.md",`# Requirements traceability — ${version}
Generated from atomic requirement and evidence records. The historical matrix displayed 43 requirement rows (several grouped). There are ${req.historical} individual historical requirements, ${req.aspect} separately tracked native-only aspect, and ${req.finalPatch} final-patch requirements; ${req.applicable} applicable technical requirements. Only native Windows/macOS execution is superseded. Publication and global activation are authorization decisions.

| ID | Requirement | Validation | Evidence and scope |
|---|---|---|---|
${rtm.map(r=>`| ${r.id} | ${r.description} | ${r.status} | ${r.evidence.map(e=>`[evidence](${e})`).join("; ")||"—"}${r.detail?` — ${r.detail.replaceAll("|","\\|")}`:""} |`).join("\n")}

Verified: ${req.VERIFIED}; implemented/unverified: ${req.IMPLEMENTED_UNVERIFIED}; pending: ${req.NOT_STARTED+req.IN_PROGRESS}; blocked: ${req.BLOCKED}; superseded: ${req.SUPERSEDED_BY_APPROVED_DECISION}.
`);
write("07-consumer-certification-matrix.md",`# Consumer certification matrix — ${version}
Generated from canonical repository discovery and matching Linux report/current/gate.env triplets. “This runtime” additionally matches executed runner and configuration hashes. Historical scopes are not final-candidate revalidation. A quick PASS is not regression certification.

| Checkout | Profile | Pin | Scope | Raw gate | Scoped finding | This runtime | Run ID |
|---|---|---|---|---|---|---|---|
${rows.filter(r=>r.role==="consumer").map(r=>`| ${r.path} | ${r.profile} | ${r.configPin} | ${r.evidence?.scope||"—"} | ${r.evidence?.gate||"—"} | ${r.outcome}${r.note?`: ${r.note}`:""}${r.evidence?.optionalNonpassing?.length?`; optional: ${r.evidence.optionalNonpassing.map(c=>`${c.id} ${c.status}`).join(", ")}`:""} | ${r.evidence?.candidateMatch?"yes":r.evidence?.unchangedPath?"no; [unchanged path](reader-impact.json)":"no"} | ${r.evidence?.runId||"—"} |`).join("\n")}

${repos.repositories} checkouts = ${repos.consumers} consumers + ${repos.nonConsumers} other checkouts. ${repos.evaluated} evaluated = ${repos.regression} regression PASS + ${repos.quick} quick PASS + ${repos.release} release PASS + ${repos.feature} feature PASS + ${repos.failed} FAIL + ${repos.blocked} BLOCKED. ${repos.unexecuted} unexecuted; ${repos.invalid} unusable. ${repos.matchingCandidate} match this candidate's runtime and config.
`);
write("08-final-acceptance-report.md",`# EQES ${version} — local engineering acceptance
**Platform technical verdict: ${dashboard.releaseReadiness}.** Publication and global enforcement activation: **NOT_AUTHORIZED**. Product failures do not themselves block platform certification.

Executable SHA-256: \`${runtime}\`. See [candidate identity](local-candidate.json), [release readiness](09-release-readiness.md), [complete machine dashboard](dashboard.json) and [evidence index](05-evidence-index.md).

| Metric | Result |
|---|---|
${Object.entries({...dashboard.finalMetrics,"Adapters with mapped runtime evidence":dashboard.nativeAdapters.join(", ")||"UNVERIFIED",
    "Duplicate command diagnostics in reported scopes":dashboard.reportedDuplicateCommands,"LifeOS unintended overlaps":dashboard.lifeosUnintendedOverlap??"UNVERIFIED",
    "Mandatory evidence failures (web, reported scope)":dashboard.webMandatoryEvidenceFailures??"UNVERIFIED",
    ...Object.fromEntries(Object.entries(effects).map(([k,e])=>[k,e?`${e.gate} (${e.scope}; ${basis(e)})`:"UNVERIFIED"])),
    "Controlled enforcement":dashboard.controlledEnforcement===true?"PASS":"UNVERIFIED","Enforcement technical readiness":dashboard.globalEnforcementTechnicalReadiness,
    "Release readiness":dashboard.releaseReadiness,"Publication":dashboard.publication,"Global activation":dashboard.globalEnforcement
  }).map(([k,v])=>`| ${k} | ${v??"unavailable"} |`).join("\n")}

Scope, source and limitations for each result are in [consumer matrix](07-consumer-certification-matrix.md) and [RTM](01-requirements-traceability-matrix.md).

## Certification verdicts
${Object.entries(dashboard.verdicts).map(([k,v])=>`- ${k}: **${v}**`).join("\n")}

Consumer certification covers only the named checks and scope. Empty-cache private feed restoration remains separately blocked, even where public or cached builds pass.
`);
write("09-release-readiness.md",`# Release readiness — EQES ${version}
**Local platform release: ${dashboard.verdicts["Release technical readiness"]}.** Publication: **NOT_AUTHORIZED**. Global enforcement activation: **NOT_AUTHORIZED**.

- Executable SHA-256: \`${runtime}\`. Immutable source commit: ${dashboard.candidate?`\`${dashboard.candidate.commit}\` ([artifact identities](local-candidate.json))`:"not established for this executable"}.
- Runner regression: ${dashboard.finalMetrics["Runner tests passed"]??"unverified"} passed, ${dashboard.finalMetrics["Runner tests failed"]??"unverified"} failed. Controlled enforcement: ${dashboard.verdicts["Controlled enforcement"]}.
- Applicable technical requirements: ${req.applicable}; verified ${req.VERIFIED}; implemented but unverified ${req.IMPLEMENTED_UNVERIFIED}; not started/in progress ${req.NOT_STARTED+req.IN_PROGRESS}; blocked ${req.BLOCKED}. Only the native Windows/macOS aspect is superseded.
- Consumer testing: ${repos.matchingCandidate} of ${repos.consumers} reports match this executable and their configuration. Scope matters: a quick PASS is not regression certification. An accurately reported product FAIL does not imply a platform defect.

The [RTM](01-requirements-traceability-matrix.md) lists the evidence for each requirement. See the [full dashboard](08-final-acceptance-report.md), [consumer matrix](07-consumer-certification-matrix.md), [product defect register](product-defects.md) and [technical blockers](04-blocker-register.md). A cached or sibling-source build does not certify private-feed installation from an empty cache.

## Local release notes
- The standard and Python capability images execute the same central Linux runner. Windows and macOS delegate through the [host launcher](../../linux-execution.md); consumers keep their config and pin, not a second runner.
- Coverage uses native counts and consumer-owned thresholds. Reliability classifications name the fault, expected behavior, test and observed result. [Supported evidence](../../coverage-and-reliability.md) is scope-specific.
- A missing toolchain, stale artifact, empty mandatory measurement or known no-op cannot supply a passing check. The [controlled pilot](enforce-pilot-result.json) records process exits separately from gate results.
- See [installation](../../installation.md) and [consumer migration](../../adoption.md) for using the local distribution.

This assessment neither publishes artifacts nor authorizes deployment. Windows/macOS remain development hosts only. No ecosystem-wide product certification is claimed.
`);
console.log(JSON.stringify({version,runtime,req,repos,releaseReadiness:dashboard.releaseReadiness}));
