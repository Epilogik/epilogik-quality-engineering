import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from "node:fs";
import {createRequire} from "node:module";
import {join} from "node:path";
import {pathToFileURL} from "node:url";

// Exercise the offered runtime bytes, not the source build sitting next to them.
export async function smokeDistribution(archive,scratch,{version,commit,gitTree,runtimeSha256}) {
  const install=join(scratch,"central"), consumer=join(scratch,"consumer");
  for(const path of [install,consumer]) mkdirSync(path,{recursive:true});
  const text=path=>readFileSync(path,"utf8");
  const json=path=>JSON.parse(text(path));
  const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
  const run=(cmd,args,cwd,env={})=>execFileSync(cmd,args,{cwd,env:{...process.env,...env},encoding:"utf8",timeout:180000}).trim();
  run("tar",["-xzf",archive,"-C",install],scratch);
  const runner=join(install,"runner");
  assert.ok(!existsSync(join(runner,"node_modules"))&&!existsSync(join(runner,"src")));
  run("npm",["ci","--omit=dev","--ignore-scripts","--no-audit","--fund=false","--cache",join(scratch,"install-cache")],runner);
  const runtime=await import(pathToFileURL(join(runner,"dist/runtime-identity.js")).href);
  assert.equal(await runtime.runtimeFingerprint(),runtimeSha256);
  const lock=json(join(runner,"package-lock.json"));
  for(const v of [text(join(install,"VERSION")).trim(),json(join(runner,"package.json")).version,lock.version,lock.packages[""].version]) assert.equal(v,version);
  const {parse}=createRequire(join(runner,"package.json"))("yaml");
  const onboard=join(install,"adoption/configs");
  const pins=readdirSync(onboard).filter(f=>f.endsWith(".yml")).sort();
  assert.ok(pins.length);
  for(const f of [...pins.map(f=>join(onboard,f)),join(install,"templates/project/epilogik-quality.yml")]) assert.equal(parse(text(f),{merge:true}).eqes.version,version);
  for(const p of ["docs/linux-execution.md","docs/installation.md","templates/project/.cursor/rules/epilogik-quality.mdc","templates/project/.cursor/skills/epilogik-quality-engineering/SKILL.md"]) assert.ok(text(join(install,p)).includes(version),p);

  const env={EQES_HOME:install,EQES_CONTAINER:"0"};
  run("node",[join(install,"scripts/adopt-project.mjs"),"--project",consumer],consumer,env);
  const cli=(...args)=>run("node",["scripts/qe.mjs",...args],consumer,env);
  assert.equal(cli("version"),version);
  cli("verify-pin","--expect",version);
  assert.equal(json(join(consumer,".eqes/pin.json")).version,version);
  assert.equal(json(join(consumer,".eqes/install.json")).resolution,"central");
  assert.deepEqual(readdirSync(join(consumer,".eqes")).sort(),["install.json","pin.json"]);
  const cfg={standard:"EQES",standard_version:"1.0",eqes:{version},application:{name:"distribution-smoke",type:"library"},
    gate_mode:"observe",quality:{functional:"not_applicable",unit:"required",lint:"not_applicable",typecheck:"not_applicable",boundaries:"not_applicable"},
    commands:{unit:"node --test smoke.test.mjs"},checks:{unit:{adapter:"generic-command"}},reporting:{formats:["json","html"]}};
  writeFileSync(join(consumer,"epilogik-quality.yml"),JSON.stringify(cfg));
  writeFileSync(join(consumer,"smoke.test.mjs"),`import test from "node:test"; import assert from "node:assert/strict"; import {readFileSync} from "node:fs"; test("the installed pin is resolved centrally",()=>assert.equal(JSON.parse(readFileSync(".eqes/pin.json")).version,${JSON.stringify(version)}));\n`);
  cli("doctor");
  cli("test","--scope","quick","--require-gate-pass");
  const out=join(consumer,"qe-results"), report=json(join(out,"report.json")), current=json(join(out,"current.json"));
  const gate=Object.fromEntries(text(join(out,"gate.env")).trim().split(/\r?\n/).map(s=>s.split("=")));
  assert.equal(report.application,"distribution-smoke");
  assert.equal(report.runnerVersion,version); assert.equal(report.environment.platform,"linux");
  assert.equal(report.environment.runtimeSha256,runtimeSha256); assert.equal(report.scope,"quick");
  assert.ok(report.gatePassed&&report.gate==="PASS"&&report.checks.some(c=>c.id==="unit"&&c.required&&c.status==="PASS"&&c.exitCode===0));
  assert.equal(current.runId,report.runId); assert.equal(current.gate,report.gate); assert.equal(current.gatePassed,true);
  assert.equal(gate.EQES_RUN_ID,report.runId); assert.equal(gate.EQES_GATE_PASSED,"true"); assert.equal(gate.EQES_GATE,report.gate);
  assert.ok(text(join(out,"report.html")).includes(report.runId));
  return {ok:true,sourceCommit:commit,sourceTree:gitTree,runtimeSha256,os:process.platform,node:process.version,npm:run("npm",["--version"],runner),
    runnerVersion:version,reportSchemaVersion:report.schemaVersion,onboardingPins:pins,consumerRunnerCopied:false,productionDependencyInstall:"npm ci --omit=dev; empty cache",
    commands:["adopt-project","version","verify-pin","doctor","test --scope quick --require-gate-pass"],scope:report.scope,gate:report.gate,gatePassed:report.gatePassed,runId:report.runId,
    reportSha256:hash(readFileSync(join(out,"report.json"))),gateEnvSha256:hash(readFileSync(join(out,"gate.env")))};
}
