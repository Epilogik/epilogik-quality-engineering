import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { resolveAdapter } from "../dist/adapters/index.js";
import { resolveSafeArtifactPath } from "../dist/artifacts.js";
import { assertCompatibleBuildReuse } from "../dist/build-reuse.js";
import { DEFAULT_CHECKS } from "../dist/checks.js";
import { loadConfig } from "../dist/config.js";
import { decideGate } from "../dist/gates.js";
import { runScope } from "../dist/runner.js";
import { runtimeFingerprint } from "../dist/runtime-identity.js";
import { aggregateUniqueTests } from "../dist/unique-tests.js";
import { tally, tallyRequirements } from "../../scripts/closure-accounting.mjs";

assert.equal(process.platform, "linux");
const root = process.env.EQES_FAULT_EVIDENCE ?? await mkdtemp(join(tmpdir(), "eqes-fault-drills-"));
await mkdir(root, { recursive: true });
const rows = [];
const cli = fileURLToPath(new URL("../dist/index.js", import.meta.url));
const runTime = await runtimeFingerprint();
const startedAt = new Date().toISOString();
const quality = Object.fromEntries(DEFAULT_CHECKS.map(c => [c.id, "not_applicable"]));
function config(commands, overrides = {}) {
  return {
    standard: "EQES", standard_version: "1.0", eqes: { version: "0.4.0" },
    application: { name: "controlled-drill", type: "library" }, gate_mode: "observe", commands,
    quality: { ...quality, functional: "not_applicable", ...Object.fromEntries(Object.keys(commands).map(id => [id, "required"])) },
    reporting: { formats: ["json", "html"] }, ...overrides
  };
}
const json = async (path) => JSON.parse(await readFile(path, "utf8"));
const gateEnv = async (path) => Object.fromEntries((await readFile(path, "utf8")).trim().split(/\r?\n/).map(x => x.split("=")));
async function put(path, text) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
}
function drill(id, scenario, level, fn) {
  test(`FI-${String(id).padStart(2, "0")} ${scenario}`, async () => {
    const dir = join(root, `FI-${String(id).padStart(2, "0")}`);
    await mkdir(dir, { recursive: true });
    const row = { id, scenario, level, assertions: [], artifacts: relative(root, dir) };
    rows.push(row);
    const check = (assertion, actual, expected) => {
      row.assertions.push({ assertion, actual, expected });
      assert.deepEqual(actual, expected, assertion);
    };
    try {
      await fn(dir, check);
      assert.ok(row.assertions.length > 0);
      row.result = "PASS";
    } catch (e) {
      row.result = "FAIL";
      row.error = String(e);
      throw e;
    }
  });
}
after(async () => {
  if (process.env.EQES_FAULT_EVIDENCE) {
    const report = { startedAt, finishedAt: new Date().toISOString(), platform: process.platform, node: process.version,
      runtimeSha256: runTime, imageId: process.env.EQES_DRILL_IMAGE_ID ?? null,
      testSha256: createHash("sha256").update(await readFile(fileURLToPath(import.meta.url))).digest("hex"),
      passed: rows.filter(x => x.result === "PASS").length, total: rows.length, scenarios: rows };
    await put(join(root, "fault-regression.json"), JSON.stringify(report, null, 2) + "\n");
  } else {
    await rm(root, { recursive: true, force: true });
  }
});
async function setup(dir, cfg) {
  await put(join(dir,"compare.cjs"), "require('node:assert/strict').equal(JSON.parse(require('node:fs').readFileSync(process.argv[2])).measured,2);");
  await put(join(dir,"equal.json"),'{"measured":2}');
  await put(join(dir,"different.json"),'{"measured":1}');
  const path = join(dir, "epilogik-quality.yml");
  await put(path, JSON.stringify(cfg));
  return path;
}
async function scope(dir, cfg, selected = "quick") {
  const path = await setup(dir, cfg);
  const run = await runScope({ config: await loadConfig(path), configPath: path, projectRoot: dir, scope: selected });
  assert.deepEqual(run.schemaIssues, []);
  return json(run.jsonPath);
}
function gateAndCheck(report, id) { return [report.gate, report.gatePassed, report.checks.find(c => c.id === id)?.status]; }
const truth = "node compare.cjs equal.json";
const fail = "node compare.cjs different.json";
const trx = (...outcomes) => `<TestRun><Results>${outcomes.map((o, i) => `<UnitTestResult testName="case${i}" outcome="${o}"/>`).join("")}</Results></TestRun>`;
const vitest = (...outcomes) => JSON.stringify({ testResults: [{ assertionResults: outcomes.map((status, i) => ({ title: `case${i}`, status })) }] });
const playwright = (...outcomes) => JSON.stringify({ suites: [{ specs: [{ title: "quality", tests: outcomes.map(status => ({ results: [{ status }] })) }] }] });
const paths = { "dotnet-test": "qe-results/trx/unit/new.trx", vitest: "qe-results/vitest.json", playwright: "qe-results/playwright.json", "npm-audit": "qe-results/npm-audit.json" };
async function adapter(dir, id, body, stdout) {
  const spec = DEFAULT_CHECKS.find(c => c.id === ({ playwright: "e2e", "npm-audit": "security", "warning-baseline": "lint" }[id] ?? "unit"));
  const output = paths[id];
  await put(join(dir, "produce.cjs"), [
    "const fs=require('node:fs'),path=require('node:path');",
    body === undefined ? "" : `fs.mkdirSync(path.dirname(${JSON.stringify(output)}),{recursive:true});fs.writeFileSync(${JSON.stringify(output)},${JSON.stringify(body)});`,
    stdout === undefined ? "" : `console.log(${JSON.stringify(stdout)});`
  ].join("\n"));
  const result = await resolveAdapter(id).run({
    config: config({}), projectRoot: dir, spec, required: true, command: "node produce.cjs",
    timeoutMs: 10000, artifactDir: join(dir, "logs"), excerptChars: 2000, maxLogBytes: 20000
  });
  await put(join(dir, "adapter-result.json"), JSON.stringify(result, null, 2));
  return result;
}
const decision = r => [r.exitCode, r.status, decideGate([r]).gatePassed];

drill(1, "Required failure never passes", "runner", async (dir, check) => {
  const ok = await scope(join(dir, "ok"), config({ unit: truth }));
  const bad = await scope(join(dir, "bad"), config({ unit: fail }));
  check("Changing only required command outcome changes the gate", [gateAndCheck(ok, "unit"), gateAndCheck(bad, "unit")], [["PASS", true, "PASS"], ["FAIL", false, "FAIL"]]);
});
drill(2, "Successful process without mandatory evidence", "adapter+gate", async (dir, check) => {
  for (const id of ["dotnet-test", "vitest", "playwright"]) {
    const r = await adapter(join(dir, id), id);
    check(`${id} missing report`, decision(r), [0, "BLOCKED", false]);
    check(`${id} incomplete evidence classified`, r.failureCategory, "malformed_output");
  }
  for (const [id, declaration] of Object.entries({
    coverage:{inputs:[{project:"pilot",workspace:"pilot",format:"istanbul-summary",artifact:"absent.json"}]},
    reliability:{artifact:"absent.trx",scenarios:[{id:"pilot-timeout",category:"timeout",test:"Suite.Timeout",fault:"short deadline",expected:"operation cancelled"}]}
  })) {
    const r = await scope(join(dir,id), config({[id]:truth},{[id]:declaration}), "regression");
    check(`Missing mandatory ${id} file`,[...gateAndCheck(r,id),r.checks.find(c=>c.id===id)?.structured?.evidenceValid],["BLOCKED",false,"BLOCKED",false]);
  }
});
drill(3, "Enforcing CLI exits exactly one on failure", "CLI", async (dir, check) => {
  const path = await setup(dir, config({ unit: fail }, { gate_mode: "enforce" }));
  const r = spawnSync(process.execPath, [cli, "test", "--scope", "quick", "--config", path], { encoding: "utf8", timeout: 60000 });
  await put(join(dir, "cli.log"), r.stdout + r.stderr);
  const report = await json(join(dir, "qe-results/report.json"));
  const env = await gateEnv(join(dir, "qe-results/gate.env"));
  check("CLI exit, report policy exit, env exit and gate", [r.status, report.processExitCode, env.EQES_PROCESS_EXIT_CODE, env.EQES_GATE, report.gatePassed], [1, 1, "1", "FAIL", false]);
});
drill(4, "Unavailable mandatory prerequisites block execution", "runner", async (dir, check) => {
  for(const [label,req] of [["unknown","unknown-quality-fixture-tool"],["python",{tool:"python",version:">=9999"}],["docker","docker-api"]]){
    const report = await scope(join(dir,label), config({ unit: truth }, { environment: { requires: [req] } }));
    const unit=report.checks.find(c=>c.id==="unit"), prereq=report.environment.prerequisites[0];
    check(`${label} classified before product execution`, [...gateAndCheck(report, "unit"),unit.exitCode,unit.reason,["BLOCKED","FAIL"].includes(prereq.status)], ["BLOCKED", false, "BLOCKED",null,"prerequisite",true]);
  }
});
drill(5, "Recent unchanged TRX is stale; old files never inflate fresh results", "adapter+gate", async (dir, check) => {
  const old = join(dir, "qe-results/trx/unit/previous.trx");
  await put(old, trx("Passed", "Passed"));
  const stale = await adapter(dir, "dotnet-test");
  await put(join(dir, "stale-result.json"), JSON.stringify(stale, null, 2));
  check("No grace period for old PASS", [...decision(stale), stale.structured.staleEvidence], [0, "BLOCKED", false, true]);
  const mixed = await adapter(dir, "dotnet-test", trx("Passed"));
  check("Fresh+old selects fresh only", [...decision(mixed), mixed.structured.discoveredTests, mixed.structured.evidenceFiles.map(x => x.split("/").pop())], [0, "PASS", true, 1, ["new.trx"]]);
  check("Preexisting evidence preserved", await readFile(old, "utf8"), trx("Passed", "Passed"));
  const copied=await adapter(join(dir,"copied"),"dotnet-test",trx("Passed").replace("<TestRun>","<TestRun><Times start='2020-01-01T10:00:00Z' finish='2020-01-01T10:02:00Z'/>"));
  check("Fresh file carrying prior native execution times", [...decision(copied),copied.structured.staleEvidence],[0,"BLOCKED",false,true]);
  for(const [id,make] of [["vitest",vitest],["playwright",playwright]]) {
    const d=join(dir,id);
    await put(join(d,paths[id]),make("passed"));
    check(`${id} stale-only cannot pass`, decision(await adapter(d,id)),[0,"BLOCKED",false]);
    check(`${id} stale file does not override fresh stdout`,decision(await adapter(d,id,undefined,make("failed"))),[0,"FAIL",false]);
  }
});
drill(6, "Malformed TRX cannot pass or masquerade as zero tests", "adapter+gate", async (dir, check) => {
  for (const [name, data] of Object.entries({ truncated: trx("Passed").replace("</TestRun>", ""), wrongRoot: "<Quality/>", conflict: trx("Passed").replace("</TestRun>","<ResultSummary><Counters total='1' passed='0' failed='1'/></ResultSummary></TestRun>"), missingOutcome: "<TestRun><Results><UnitTestResult testName='A'/></Results></TestRun>" })) {
    const r = await adapter(join(dir, name), "dotnet-test", data);
    check(name, [...decision(r), r.failureCategory, r.structured.zeroTests ?? null], [0, "BLOCKED", false, "malformed_output", null]);
  }
});
for (const [number, id, make] of [[7, "vitest", vitest], [8, "playwright", playwright]]) {
  drill(number, `Malformed ${id} JSON cannot pass`, "adapter+gate", async (dir, check) => {
    const good = await adapter(join(dir, "ok"), id, make("passed"));
    const broken = await adapter(join(dir, "broken"), id, '{"suites":[');
    check("Valid positive control", decision(good), [0, "PASS", true]);
    check("Incomplete JSON after producer exits zero", [...decision(broken), broken.failureCategory], [0, "BLOCKED", false, "malformed_output"]);
    const shape=await adapter(join(dir,"wrong-shape"),id,'{"project":"wrong report kind"}');
    check("Well-formed unrelated JSON is malformed evidence", [...decision(shape),shape.failureCategory],[0,"BLOCKED",false,"malformed_output"]);
  });
}
drill(9, "Discovery differs from execution: empty, skipped-only and mixed", "adapter+gate", async (dir, check) => {
  for (const [id, make, pass, skip] of [["dotnet-test", trx, "Passed", "NotExecuted"], ["vitest", vitest, "passed", "pending"], ["playwright", playwright, "passed", "skipped"]]) {
    for (const [name, outcomes, expect] of [
      ["zero", [], [0, "FAIL", false, true, 0, 0]],
      ["skipped", [skip], [0, "FAIL", false, false, 1, 0]],
      ["mixed", [skip, pass], [0, "PASS", true, false, 2, 1]]
    ]) {
      const r = await adapter(join(dir, id, name), id, make(...outcomes));
      check(`${id}/${name}`, [...decision(r), r.structured.zeroTests ?? false, r.structured.discoveredTests, r.structured.executedTests], expect);
    }
  }
});
drill(10, "Build repeated as lint cannot count as two required passes", "runner", async (dir, check) => {
  const r = await scope(dir, config({ build: truth, lint: truth }), "regression");
  const diag = r.configDiagnostics.find(d => d.code === "EQES_DUPLICATE_COMMAND");
  check("Diagnostic and actual gate", [r.gate, r.gatePassed, diag?.severity, diag?.checkIds.slice().sort(), ...["build","lint"].map(id => r.checks.find(c => c.id === id)?.status)], ["BLOCKED", false, "error", ["build","lint"], "BLOCKED", "BLOCKED"]);
  const noop=await scope(join(dir,"placeholder"),config({lint:"echo lint"}));
  check("Unambiguous placeholder cannot pass", [noop.gate,noop.gatePassed,noop.configDiagnostics.some(d=>d.code==="EQES_INVALID_SEMANTIC_COMMAND"&&d.severity==="error")], ["BLOCKED",false,true]);
});
drill(11, "Overlapping tests do not inflate unique count", "helper", async (_, check) => {
  const entries = ["unit", "integration"].map(checkId => ({ checkId, testKey: "suite/one" }));
  for (const [label, shared, expected] of [["undeclared", {}, [2,1,0,1]], ["declared", { unit:["integration"], integration:["unit"] }, [2,1,1,0]]]) {
    const r = aggregateUniqueTests(entries, shared);
    check(label, [r.rawCount,r.uniqueCount,r.intentionalShared,r.unintendedOverlaps.length], expected);
  }
  const repo={path:"app",name:"app",role:"consumer",outcome:"PASS_REGRESSION",evidence:{candidateMatch:true}};
  check("Inflated repository records rejected",rejection(()=>tally([repo,repo])),"Duplicate repository");
  const req={id:"HARD-01",group:"historical",description:"fixture",status:"VERIFIED",evidence:["control"]};
  check("Inflated requirement records rejected",rejection(()=>tallyRequirements([req,req])),"Invalid requirement record");
  const {normalizeCoverage}=await import("../dist/evidence/coverage.js");
  const input={input:{workspace:"drill",project:"one",format:"istanbul-summary"},files:[{file:"fixture.ts",metrics:{lines:{covered:1,total:1,percent:100},branches:null,functions:null,statements:null}}],identity:{path:"first",sha256:"fixture",bytes:1}};
  check("Overlapping source cannot double count coverage",rejection(()=>normalizeCoverage([input,{...input,input:{...input.input,project:"two"}}],[],"quick","library")),"Overlapping coverage source");
});
drill(12, "Repeated failure manifestations correlate without hiding failed checks", "runner", async (dir, check) => {
  const commands = { unit: "node emit.cjs unit", integration: "node emit.cjs integration" };
  await put(join(dir, "emit.cjs"), `const fs=require('node:fs');const d='qe-results/trx/'+process.argv[2];fs.mkdirSync(d,{recursive:true});fs.writeFileSync(d+'/r.trx',${JSON.stringify(trx("Failed"))});`);
  const r = await scope(dir, config(commands, { checks: { unit: { adapter: "dotnet-test" }, integration: { adapter: "dotnet-test" } } }), "regression");
  check("One cause, both failed checks preserved", [r.gate,r.correlatedFailures.length,r.correlatedFailures[0]?.checkIds.slice().sort(),r.summary.requiredFailed.slice().sort()], ["FAIL",1,["integration","unit"],["integration","unit"]]);
});
drill(13, "Security severity policy enforced despite producer exit zero", "adapter+gate", async (dir, check) => {
  for (const [high, status] of [[0,"PASS"],[1,"FAIL"]]) {
    const r = await adapter(join(dir, String(high)), "npm-audit", JSON.stringify({ metadata:{ vulnerabilities:{ high, critical:0, moderate:0, low:0 } } }));
    check(`High findings=${high}`, [...decision(r),r.structured.errorCount], [0,status,!high,high]);
  }
  for (const [label, report] of [["missing-scan",{}],["conflict",{metadata:{vulnerabilities:{high:0}},vulnerabilities:{fixture:{severity:"high"}}}]]) {
    const r=await adapter(join(dir,label),"npm-audit",JSON.stringify(report));
    check(label,[...decision(r),r.failureCategory],[0,"BLOCKED",false,"malformed_output"]);
  }
});
drill(14, "New baseline warning detected", "adapter+gate", async (dir, check) => {
  for (const [label, line, status] of [["clean","Build OK","PASS"],["new","warning MSB3277: Fixture warning","FAIL"]]) {
    const d = join(dir, label);
    await put(join(d, "qe-results/warning-baseline.json"), '{"version":1,"accepted":[]}');
    const r = await adapter(d, "warning-baseline", undefined, line);
    check(label, [...decision(r), r.structured.introduced?.map(w => w.code) ?? []], [0,status,status === "PASS",status === "FAIL" ? ["MSB3277"] : []]);
  }
});
function rejection(fn) { try { fn(); return null; } catch (e) { return e.message.split(":")[0]; } }
drill(15, "Artifact resolver confines ordinary report path", "helper", async (dir, check) => {
  check("Local report resolves", resolveSafeArtifactPath(dir, "report.json"), join(dir, "report.json"));
  check("Sibling report not accepted", rejection(() => resolveSafeArtifactPath(dir, "../other-report.json")), "Path traversal rejected");
});
drill(16, "Artifact resolver confines Linux directory links", "helper", async (dir, check) => {
  // Both sides are disposable, ordinary quality data in the same fixture.
  const inside = join(dir, "current"), archive = join(dir, "archive");
  await put(join(archive, "summary.json"), "{}");
  await mkdir(inside);
  await symlink(archive, join(inside, "previous"), "dir");
  check("Archive link outside run rejected", rejection(() => resolveSafeArtifactPath(inside, "previous/summary.json")), "Symlink escape rejected");
});
drill(17, "HTML renders ordinary report metacharacters as text", "runner", async (dir, check) => {
  const title = "Quality <sample> & comparison";
  await scope(dir, config({ unit: truth }, { application: { type:"library", name:title } }));
  const html = await readFile(join(dir, "qe-results/report.html"), "utf8");
  check("Visible title escaped in persisted HTML", [html.includes("Quality &lt;sample&gt; &amp; comparison"),html.includes(title)], [true,false]);
});
drill(18, "Build reuse rejects each incompatible fingerprint field", "helper", async (_, check) => {
  const baseline = { sourceHash:"one", configHash:"config", sdk:"10", targetFramework:"net10.0", lockfileHash:"lock" };
  check("Identical fingerprint", rejection(() => assertCompatibleBuildReuse(baseline, baseline)), null);
  for (const key of Object.keys(baseline)) check(key, rejection(() => assertCompatibleBuildReuse(baseline, {...baseline,[key]:"changed"})), "Build reuse rejected");
});
drill(19, "Failed dependency prevents downstream command execution", "runner", async (dir, check) => {
  await put(join(dir, "unit.cjs"), "require('node:fs').writeFileSync('executed','yes');");
  const r = await scope(dir, config({build:fail,unit:"node unit.cjs"}), "regression");
  const unit = r.checks.find(c => c.id === "unit");
  check("Failed build and blocked unit; no unit side effect", [r.gate,...gateAndCheck(r,"build").slice(1), unit?.status,unit?.reason,existsSync(join(dir,"executed"))], ["FAIL",false,"FAIL","BLOCKED","prerequisite",false]);
  const d=join(dir,"offline-restore");
  const manifest={name:"restore-drill",version:"1.0.0",dependencies:{fixture:"file:absent-package.tgz"}};
  await put(join(d,"package.json"),JSON.stringify(manifest));
  await put(join(d,"package-lock.json"),JSON.stringify({name:manifest.name,version:manifest.version,lockfileVersion:3,packages:{"":manifest,"node_modules/fixture":{version:"1.0.0",resolved:"file:absent-package.tgz"}}}));
  const restored=await scope(d,config({build:"npm ci --offline --cache ./isolated-cache --ignore-scripts --no-audit --no-fund",unit:truth}),"regression");
  const build=restored.checks.find(c=>c.id==="build");
  check("Unavailable required package fails clean offline restore; no downstream pass",[...gateAndCheck(restored,"build"),build.exitCode!==0,/ENOENT|ENOTCACHED/.test(await readFile(build.logPath,"utf8")),restored.checks.find(c=>c.id==="unit").status],["FAIL",false,"FAIL",true,true,"BLOCKED"]);
});
drill(20, "Interrupted CLI invalidates gate.env AND current.json", "CLI+signal", async (dir, check) => {
  const old = await scope(dir, config({unit:truth}));
  const out = join(dir,"qe-results");
  check("Seeded real prior PASS", [(await gateEnv(join(out,"gate.env"))).EQES_GATE_PASSED,(await json(join(out,"current.json"))).gatePassed], ["true",true]);
  await put(join(dir,"hold.cjs"), `const fs=require('node:fs');fs.writeFileSync('entered','1');const end=Date.now()+15000;const t=setInterval(()=>{if(fs.existsSync('release')||Date.now()>end)clearInterval(t)},25);`);
  const path = await setup(dir,config({unit:"node hold.cjs"}));
  const child = spawn(process.execPath,[cli,"test","--config",path,"--scope","quick"], {stdio:"ignore"});
  const closed = once(child,"close");
  try {
    const deadline = Date.now()+30000;
    while(!existsSync(join(dir,"entered")) && child.exitCode === null && Date.now()<deadline) await delay(25);
    check("Replacement CLI reached running command", existsSync(join(dir,"entered")), true);
    const sample = async (label) => {
      const env = await gateEnv(join(out,"gate.env")), ptr = await json(join(out,"current.json"));
      check(label,[env.EQES_GATE,env.EQES_GATE_PASSED,ptr.gate,ptr.gatePassed,env.EQES_RUN_ID===ptr.runId,ptr.runId!==old.runId],["IN_PROGRESS","false","IN_PROGRESS",false,true,true]);
    };
    await sample("Before interruption");
    child.kill("SIGKILL");
    check("OS-observed interruption",await closed,[null,"SIGKILL"]);
    await sample("After process death");
    check("Prior report preserved, not current", (await json(join(out,"report.json"))).runId,old.runId);
  } finally { child.kill("SIGKILL"); await put(join(dir,"release"),"1"); }
});
drill(21, "Persisted HTML/JSON/env report the same gate", "runner", async (dir, check) => {
  for (const [label,command] of [["PASS",truth],["FAIL",fail],["BLOCKED","REPLACE_ME"]]) {
    const d = join(dir,label), r = await scope(d,config({unit:command}));
    const html = await readFile(join(d,"qe-results/report.html"),"utf8"), env = await gateEnv(join(d,"qe-results/gate.env"));
    check(label,[r.gate, r.gatePassed, env.EQES_GATE,env.EQES_RUN_ID===r.runId,html.includes(`Gate: ${label} · gatePassed=${label==="PASS"}`),html.includes(r.runId)], [label,label==="PASS",label,true,true,true]);
  }
});
drill(22, "Required out-of-scope check is disclosed, never counted as executed", "runner", async (dir, check) => {
  const cfg = config({unit:truth,build:fail});
  const q = await scope(join(dir,"quick"),cfg), r = await scope(join(dir,"regression"),cfg,"regression");
  check("Quick did not execute or certify required build", [q.gate,q.executionCompleteness.scopeIsFullCertification,q.executionCompleteness.omittedCheckIds.includes("build"),q.checks.some(c=>c.id==="build")], ["PASS",false,true,false]);
  check("Broader scope exercises required build",gateAndCheck(r,"build"),["FAIL",false,"FAIL"]);
});
