import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { coverageAdapter } from "../dist/adapters/coverage.js";
import { dotnetTestAdapter } from "../dist/adapters/dotnet-test.js";
import { normalizeCoverage, readCoverage } from "../dist/evidence/coverage.js";
import { classifyReliability } from "../dist/evidence/reliability.js";
import { decideGate } from "../dist/gates.js";
import { htmlReport } from "../dist/report.js";
import { runScope } from "../dist/runner.js";

const input = { project: "core", workspace: "backend", format: "istanbul-summary", artifact: "report.json" };
const tally = (covered, total) => ({ total, covered, skipped: 0, pct: total ? covered / total * 100 : 100 });
function summary(file, covered, total) {
  const counts = { lines: tally(covered,total), branches: tally(0,0), statements: tally(covered,total), functions: tally(0,0) };
  return JSON.stringify({ total: counts, [file]: counts });
}
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "eqes-advanced-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root,"a.ts"), "export const a=1");
  await writeFile(join(root,"b.ts"), "export const b=2");
  return root;
}
const ctx = (root, command, id = "coverage") => ({
  config: { application: { name: "suite", type: "api" }, commands: { [id]: command }, quality: { [id]: "required" },
    coverage: { inputs: [input] } },
  projectRoot: root, spec: { id, dimension: id, commandKey: id }, required: true,
  runId: "unit-run", scope: "feature", command, artifactDir: join(root,"qe-results","artifacts","unit-run"),
  timeoutMs: 20000, excerptChars: 2000, maxLogBytes: 12000
});
const produce = 'cp current.json "$EQES_EVIDENCE_DIR/report.json"';
test("coverage: disjoint sources aggregate by counts per project/workspace and apply only selected policy", async t => {
  const root = await fixture(t);
  const i = (input, a, n, file) => ({ input, identity: {path:"p",sha256:"s",bytes:1}, files: readCoverage(input,summary(file,a,n),root) });
  const inputs = [i(input,1,1,"a.ts"),i({...input,project:"api",workspace:"services",criticality:"high"},1,9,"b.ts")];
  const policies = [{metric:"lines",minimum:10,project:"api",workspace:"services",criticality:"high",profile:"api",scope:"feature"},
    {metric:"lines",minimum:100,scope:"release"}];
  const m = normalizeCoverage(inputs, policies,"feature","api");
  assert.equal(m.metrics.lines.percent,20);
  assert.equal(m.projects.length,2); assert.equal(m.workspaces.length,2);
  assert.equal(m.policies.length,1); assert.equal(m.thresholdCertified,true);
  assert.equal(normalizeCoverage(inputs, [],"feature","api").thresholdCertified,false);
  assert.throws(() => normalizeCoverage([...inputs,inputs[0]], [],"feature","api"),/Overlapping/);
  assert.throws(() => normalizeCoverage([inputs[0],{...inputs[1],input:{...inputs[1].input,format:"cobertura"}}], [],"feature","api"),/Incompatible/);
  assert.throws(() => normalizeCoverage(inputs, [{metric:"branches",minimum:0}],"feature","api"),/unavailable/);
  assert.throws(() => normalizeCoverage(inputs, [{metric:"lines",minimum:0,criticality:"absent"}],"feature","api"),/matches no/);
});
test("Cobertura validates document, source identities and header; unsupported metrics remain null", async t => {
  const root = await fixture(t);
  const xml = '<coverage lines-valid="1" lines-covered="1" branches-valid="2" branches-covered="1"><packages><package><classes><class filename="a.ts"><lines><line number="1" hits="2" branch="true" condition-coverage="50% (1/2)"/></lines></class></classes></package></packages></coverage>';
  const measured = readCoverage({...input,format:"cobertura"},xml,root);
  assert.deepEqual(measured[0].metrics.branches,{covered:1,total:2,percent:50});
  assert.equal(measured[0].metrics.functions,null); assert.equal(measured[0].metrics.statements,null);
  await mkdir(join(root,"pkg")); await writeFile(join(root,"pkg","m.py"),"pass\n");
  assert.equal(readCoverage({...input,format:"cobertura",source_root:"pkg"},
    xml.replace('filename="a.ts"','filename="pkg/m.py"'),root)[0].file,"pkg/m.py");
  assert.throws(() => readCoverage({...input,source_root:"pkg"},summary(join(root,"a.ts"),1,1),root),/outside declared/);
  for (const bad of [xml.slice(0,-10),xml.replace('lines-valid="1"','lines-valid="8"'),xml.replace('filename="a.ts"','filename="absent.ts"')])
    assert.throws(() => readCoverage({...input,format:"cobertura"},bad,root));
  assert.throws(() => readCoverage({...input,format:"cobertura"},xml.replace("<coverage ", '<coverage timestamp="100" '),
    root,{start:Date.now(),end:Date.now()}), /Stale Cobertura/);
});
test("required coverage cannot pass missing, stale, malformed, empty, zero, incomplete, failed or cached producer", async t => {
  const root = await fixture(t);
  const path = join(root,"current.json");
  const check = async (command,text,custom) => {
    await writeFile(path,text);
    const c = ctx(root,command); custom?.(c.config);
    const r = await coverageAdapter.run(c);
    assert.notEqual(r.status,"PASS"); assert.equal(decideGate([r]).gatePassed,false);
    return r;
  };
  const valid = summary("a.ts",3,11);
  await writeFile(path,valid);
  const first = await coverageAdapter.run(ctx(root,produce));
  assert.equal(first.status,"PASS"); assert.equal(first.structured.thresholdCertified,false);
  await check("true",valid); // Previous intact report cannot satisfy the new execution.
  await check(`${produce} && touch -t 200001010000 "$EQES_EVIDENCE_DIR/report.json"`,valid);
  await check(produce,"{"); await check(produce,"{}"); await check(produce,summary("a.ts",0,0));
  await check(produce,summary("a.ts",0,3));
  await check(`${produce} && exit 9`,valid);
  await check(produce,valid,c => c.coverage.inputs.push({...input,project:"missing",artifact:"absent"}));
  await check('ln -s "$PWD/current.json" "$EQES_EVIDENCE_DIR/report.json"',valid);
  const threshold = await check(produce,valid,c => c.coverage.policies=[{metric:"lines",minimum:28}]);
  assert.equal(threshold.status,"FAIL"); assert.equal(threshold.structured.policies[0].passed,false);
});
const scenario = { id:"worker-timeout",category:"timeout",test:"Worker.Timeout",fault:"Timeout",expected:"Abort pending operation" };
function trx({ date = Date.now(), name = scenario.test, outcome = "Passed", extra = "", duplicate = false } = {}) {
  const stamp = new Date(date).toISOString();
  const row = `<UnitTestResult testName="${name}" testId="t1" outcome="${outcome}"/>`;
  const n = duplicate ? 2 : 1;
  return `<TestRun id="native"><Times start="${stamp}" finish="${stamp}"/><Results>${row}${duplicate ? row : ""}${extra}</Results><ResultSummary outcome="${outcome==="Failed"?"Failed":"Completed"}"><Counters total="${n}" executed="${outcome==="NotExecuted"?0:n}" passed="${outcome==="Passed"?n:0}" failed="${outcome==="Failed"?n:0}"/></ResultSummary></TestRun>`;
}
test("reliability: exact classified test, execution identity, counters, duplicate and skip defenses", () => {
  const now=Date.now(), classify=(x,s=[scenario])=>classifyReliability(x,s,now-1000,now+1000);
  const r=classify(trx()); assert.equal(r.scenarios[0].testId,"t1"); assert.equal(r.uniqueScenarioTests,1);
  assert.equal(classify(trx({outcome:"Failed"})).failedRun,true);
  assert.equal(classify(trx({outcome:"NotExecuted"})).unexecuted,true);
  assert.throws(()=>classify(trx({name:"Unrelated.UnitTest"})),/exactly one/);
  assert.throws(()=>classify(trx({duplicate:true})),/Duplicate/);
  assert.throws(()=>classify(trx(),[scenario,{...scenario,id:"renamed"}]),/Duplicate/);
  assert.throws(()=>classify(trx({date:now-60000})),/stale/);
  assert.throws(()=>classify(trx().replace('executed="1"','executed="2"')),/Inconsistent/);
  assert.throws(()=>classify(trx().slice(0,-1)));
});
test("required reliability cannot be certified by missing, unrelated or skipped tests", async t => {
  const root = await fixture(t);
  for (const [options,status] of [[undefined,"BLOCKED"],[{name:"Wrong"},"BLOCKED"],[{outcome:"NotExecuted"},"BLOCKED"],[{outcome:"Failed"},"FAIL"]]) {
    // Generate each native run when that case starts; earlier cases can exceed the freshness window.
    const body=options && trx(options);
    if (body) await writeFile(join(root,"current.json"),body);
    const c=ctx(root,body?produce:"true","reliability");
    c.config.reliability={artifact:"report.json",scenarios:[scenario]};
    const r=await dotnetTestAdapter.run(c);
    assert.equal(r.status,status,r.summary); assert.equal(decideGate([r]).gatePassed,false);
  }
});
test("required generic adapter overrides cannot bypass evidence; measured counts appear in JSON and HTML", async t => {
  const root=await fixture(t); await writeFile(join(root,"current.json"),summary("a.ts",1,7));
  const config={...ctx(root,produce).config,eqes:{version:"0.4.0"},standard_version:"1.0",quality:{functional:"not_applicable",coverage:"required"}};
  const run=async()=>{
    const configPath=join(root,"epilogik-quality.yml");
    await writeFile(configPath,JSON.stringify(config));
    return runScope({config,configPath,projectRoot:root,scope:"feature"});
  };
  const {report}=await run(); assert.equal(report.gatePassed,true);
  const c=report.checks.find(c=>c.id==="coverage");
  assert.equal(c.structured.runId,report.runId); assert.equal(c.structured.metrics.lines.total,7);
  assert.match(htmlReport(report),/Structured coverage evidence/);
  for(const id of ["coverage","reliability"]) {
    config.quality[id]="required"; config.commands[id]="true"; config.checks={[id]:{adapter:"generic-command"}};
    const {report:r}=await run(); assert.equal(r.gatePassed,false); assert.equal(r.checks.find(c=>c.id===id).status,"BLOCKED");
  }
});
