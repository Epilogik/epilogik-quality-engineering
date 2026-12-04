// Linux container: /central and /retained (Web qe-results) are read-only.
// /suite is disposable tmpfs: this preserves the original renderer's log URLs.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { copyFile, cp, mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { decideGate, exitCodeForGate } from "/central/runner/dist/gates.js";
import { htmlReport as renderHtml, validateReportSchema, writeReports } from "/central/runner/dist/report.js";
import { runtimeFingerprint } from "/central/runner/dist/runtime-identity.js";
import { DEFAULT_CHECKS } from "/central/runner/dist/checks.js";

assert.equal(process.platform, "linux");
const closure = "/central/docs/certification/0.4.0-closure";
const productRun = "343c2ff0-ec5e-48b3-8cd6-55c0548c4940";
const originalReportSha = "7e75831ce705f70d89bde6bc2f0800c6d944209140d83d1f4cf6cff1f0eec918";
const replayId = randomUUID();
const stage = "/tmp/web-replay";
const bytes = readFile;
const text = path => readFile(path, "utf8");
const json = async path => JSON.parse(await text(path));
const digest = value => createHash("sha256").update(value).digest("hex");
const hash = async path => digest(await bytes(path));
const save = (path, value) => writeFile(path, JSON.stringify(value, null, 2) + "\n", {flag:"wx"});
const startedAt = new Date().toISOString();
await mkdir(stage);
const producerName = "rc-epilogik-web-regression-producer.json";
const producer = await json(join(closure, producerName));
const source = "/retained";
const original = await json(join(source, "report.json"));
assert.equal(original.runId, productRun);
assert.equal(producer.runId, productRun);
assert.equal(producer.files["report.json"], originalReportSha);
assert.equal(producer.runtimeSha256, original.environment.runtimeSha256);
assert.equal(original.scope, "regression");
assert.equal(original.application, "epilogik-web");
assert.deepEqual(await validateReportSchema(original), []);
const renderDir = "/suite/products/web/epilogik-web/qe-results";
assert.equal(join(original.environment.cwd, "qe-results"), renderDir);
const runtime = await runtimeFingerprint();
assert.notEqual(runtime, producer.runtimeSha256);

const native = {...producer.relativeLogs, ...producer.currentRunAuxiliaryArtifacts};
const rowLogs = original.checks.filter(row => row.logPath).map(row => relative(renderDir, row.logPath)).sort();
assert.deepEqual(rowLogs, Object.keys(producer.relativeLogs).sort());
assert.deepEqual(Object.keys(producer.currentRunAuxiliaryArtifacts), ["npm-audit.json"]);
const attest = async (directory, manifest) => {
  const found = {};
  for (const [path, expected] of Object.entries(manifest)) {
    found[path] = await hash(join(directory, path));
    assert.equal(found[path], expected, path);
  }
  return found;
};
const oldOutputs = await attest(source, producer.files);
const nativeBefore = await attest(source, native);
for (const name of Object.keys(oldOutputs)) {
  await copyFile(join(source, name), join(stage, `original.${name}`));
}
for (const name of Object.keys(native)) {
  await mkdir(dirname(join(stage, name)), {recursive:true});
  await copyFile(join(source, name), join(stage, name));
}
await copyFile(join(closure, producerName), join(stage, producerName));
await copyFile(join(closure, producer.producerReceipt), join(stage, producer.producerReceipt));
assert.equal(await hash(join(stage, producer.producerReceipt)), producer.receiptSha256);
const current = await json(join(source, "current.json"));
const env = Object.fromEntries((await text(join(source, "gate.env"))).trim().split("\n").map(line => line.split("=")));
assert.equal(current.runId, productRun);
assert.equal(env.EQES_RUN_ID, productRun);
assert.equal(current.gate, original.gate);
assert.equal(env.EQES_GATE, original.gate);
assert.equal(current.gatePassed, original.gatePassed);
assert.equal(env.EQES_GATE_PASSED, String(original.gatePassed));
assert.equal(env.EQES_PROCESS_EXIT_CODE, String(original.processExitCode));
assert.equal(producer.processExit, original.processExitCode);

const g = decideGate(original.checks);
const corrected = {
  ...original, gate:g.gate, gatePassed:g.gatePassed, gateReason:g.reason,
  processExitCode:exitCodeForGate(g.gatePassed, original.processExitPolicy === "enforce" ? "enforce" : "observe"),
  summary:{...original.summary, requiredFailed:g.requiredFailed, requiredBlocked:g.requiredBlocked, optionalFailed:g.optionalFailed}
};
const blocked = ["boundaries", "unit", "e2e"];
assert.deepEqual(original.summary.requiredBlocked, []);
assert.deepEqual(corrected.summary.requiredBlocked, blocked);
assert.deepEqual(corrected, {...original, summary:{...original.summary, requiredBlocked:blocked}});
const written = await writeReports(corrected, renderDir, ["json","html"]);
assert.deepEqual(written.schemaIssues, []);
const reread = await json(written.jsonPath);
assert.deepEqual(reread, corrected);
const rowsDigest = report => digest(JSON.stringify(report.checks));
assert.equal(rowsDigest(reread), rowsDigest(original));
const html = await text(written.htmlPath);
const originalHtml = await text(join(source, "report.html"));
assert.equal(originalHtml, renderHtml(original, renderDir));
assert.equal(html, renderHtml(corrected, renderDir));
const oldLine = "<li>Required blocked: <em>none</em></li>";
const newLine = "<li>Required blocked: boundaries, unit, e2e</li>";
assert.equal(originalHtml.split(oldLine).length, 2);
assert.equal(originalHtml.replace(oldLine, newLine), html);
for (const name of rowLogs) assert.ok(html.includes(`href="./${name}"`), name);
await copyFile(written.jsonPath, join(stage, "corrected.report.json"));
await copyFile(written.htmlPath, join(stage, "corrected.report.html"));
const summarize = ({gate, gatePassed, gateReason, processExitCode, processExitPolicy, summary}) =>
  ({gate, gatePassed, gateReason, processExitCode, processExitPolicy, summary});
await save(join(stage, "original.summary.json"), summarize(original));
await save(join(stage, "corrected.summary.json"), summarize(reread));

// Separate non-product CLI control: fail native syntax validation then prove
// its dependent unit command never wrote its marker or produced a run log.
const fixture = "/tmp/mixed-gate-control";
await mkdir(fixture);
const fixtureConfig = {
  standard:"EQES", standard_version:"1.0", eqes:{version:"0.4.0"}, gate_mode:"enforce",
  application:{name:"mixed-gate-fixture", type:"library"},
  commands:{build:"node --check input.mjs", unit:"node --test unit.test.mjs"},
  quality:Object.fromEntries(DEFAULT_CHECKS.map(({id}) => [id, ["build","unit"].includes(id) ? "required" : "not_applicable"]))
};
await save(join(fixture, "epilogik-quality.yml"), fixtureConfig);
await writeFile(join(fixture, "input.mjs"), "const missing = ;\n");
await writeFile(join(fixture, "unit.test.mjs"), "import {writeFileSync} from 'node:fs'; writeFileSync('unit-entered', 'yes');\n");
const cli = (...args) => {
  const r = spawnSync(process.execPath, ["/central/runner/dist/index.js", ...args], {cwd:fixture, encoding:"utf8", timeout:180000, env:{...process.env, EQES_HOME:"/central"}});
  if (r.error) throw r.error;
  assert.equal(r.signal, null);
  return {args, exit:r.status, stdout:r.stdout, stderr:r.stderr};
};
const doctor = cli("doctor");
assert.equal(doctor.exit, 0, JSON.stringify(doctor));
const test = cli("test","--scope","feature");
assert.equal(test.exit, 1, JSON.stringify(test));
const fixtureResults = join(fixture, "qe-results");
const tiny = await json(join(fixtureResults, "report.json"));
assert.equal(tiny.environment.runtimeSha256, runtime);
assert.deepEqual(tiny.configDiagnostics.filter(d => d.severity === "error"), []);
assert.deepEqual(tiny.summary.requiredFailed, ["build"]);
assert.deepEqual(tiny.summary.requiredBlocked, ["unit"]);
assert.equal(tiny.gatePassed, false);
assert.equal(tiny.gate, "FAIL");
const tinyBuild = tiny.checks.find(c => c.id === "build");
assert.equal(tinyBuild.exitCode, 1);
assert.match(await text(tinyBuild.logPath), /SyntaxError/);
const tinyUnit = tiny.checks.find(c => c.id === "unit");
assert.equal(tinyUnit.status, "BLOCKED");
assert.equal(tinyUnit.reason, "prerequisite");
assert.equal(tinyUnit.exitCode, null);
assert.equal(tinyUnit.logPath, undefined);
assert.ok(!(await readdir(fixture)).includes("unit-entered"));
assert.deepEqual(await readdir(join(fixtureResults, "logs", tiny.runId)), ["build.log"]);
assert.match(await text(join(fixtureResults, "report.html")), /Required blocked: unit</);
assert.match(await text(join(fixtureResults, "gate.env")), /^EQES_GATE=FAIL\nEQES_GATE_PASSED=false\n/);
await cp(fixture, join(stage,"fixture"), {recursive:true});
await save(join(stage,"fixture","cli.json"), {doctor,test});

const nativeAfter = await attest(source, native);
const nativeCopy = await attest(stage, native);
await attest(source, oldOutputs);
assert.equal(await runtimeFingerprint(), runtime);
await save(join(stage,"native-checksums.json"), {
  algorithm:"sha256", originalSource:producer.results, anchoredTo:producerName,
  expected:native, before:nativeBefore, after:nativeAfter, retainedCopies:nativeCopy
});
const receipt = {
  kind:"reporting-layer replay; not a new Web product execution", replayId, productRunId:productRun,
  replayStartedAt:startedAt, replayFinishedAt:new Date().toISOString(), replayPlatform:process.platform,
  replayArch:process.arch, replayNode:process.version, replayImageId:process.env.REPLAY_IMAGE_ID,
  webProductCommandsExecutedDuringReplay:0, originalSource:producer.results,
  originalProductCommit:original.repository.commit, originalProductRuntimeSha256:producer.runtimeSha256,
  reportingRuntimeSha256:runtime,
  reportingComponents:Object.fromEntries(await Promise.all(["gates.js","report.js","runtime-identity.js"].map(async name => [name, await hash(join("/central/runner/dist", name))]))),
  reportingCalls:["decideGate(original.checks)", "htmlReport (production renderer)", "writeReports(corrected, isolated original absolute output path)"],
  provenance:"The corrected report intentionally retains the historical Web run ID, timestamps, product commit and execution runtime. Only this receipt identifies the later reporting runtime.",
  driverSha256:await hash(new URL(import.meta.url)), nativeChecksums:"native-checksums.json",
  producerReceipt:producerName, producerReceiptSha256:await hash(join(stage,producerName)),
  originalFiles:oldOutputs,
  correctedFiles:{"report.json":await hash(written.jsonPath),"report.html":await hash(written.htmlPath)},
  original:summarize(original), corrected:summarize(reread),
  exactCheckRows:{count:original.checks.length, serialization:"UTF-8 JSON.stringify(checks), preserved order", originalSha256:rowsDigest(original), correctedSha256:rowsDigest(reread)},
  differences:{json:["/summary/requiredBlocked"], html:{before:oldLine, after:newLine}},
  originalAndCorrectedSchemaIssues:[], unchangedNativeFiles:Object.keys(native).length,
  independentFixture:{application:tiny.application, runId:tiny.runId, scope:tiny.scope, doctorExit:doctor.exit, testExit:test.exit, gate:tiny.gate, requiredFailed:tiny.summary.requiredFailed, requiredBlocked:tiny.summary.requiredBlocked, evidence:"fixture/"},
};
await save(join(stage,"receipt.json"), receipt);
const entries = [];
async function manifest(dir) {
  for (const entry of (await readdir(dir,{withFileTypes:true})).sort((a,b) => a.name.localeCompare(b.name,"en"))) {
    const path = join(dir,entry.name);
    if (entry.isDirectory()) await manifest(path);
    else entries.push(`${await hash(path)}  ${relative(stage,path)}`);
  }
}
await manifest(stage);
await writeFile(join(stage,"SHA256SUMS"), entries.join("\n") + "\n");
const pending = join("/out", `.pending-${replayId}`);
await cp(stage,pending,{recursive:true,force:false,errorOnExist:true});
for (const entry of entries) {
  const [expected,path] = entry.split("  ");
  assert.equal(await hash(join(pending,path)), expected, path);
}
await rename(pending, join("/out", replayId));
console.log(JSON.stringify({replayId, productRun, runtime, fixture:tiny.runId, original:oldOutputs["report.json"], corrected:receipt.correctedFiles, receiptSha256:await hash(join(stage,"receipt.json"))}));
