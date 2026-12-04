// One-time migration and actual entry-point/version check for the 0.4.0 cohort.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {existsSync,lstatSync,readFileSync,renameSync,writeFileSync} from "node:fs";
import {dirname,join,relative,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {discover,sha} from "../../../scripts/closure-accounting.mjs";
import {loadConfig} from "../../../runner/dist/config.js";
if(process.platform!=="linux")throw Error("Linux only");
const out=dirname(fileURLToPath(import.meta.url)),central=resolve(out,"../../.."),ws=resolve(process.argv[2]);
const template=readFileSync(join(central,"templates/project/scripts/qe.mjs")),version=readFileSync(join(central,"VERSION"),"utf8").trim();
const lock=JSON.parse(readFileSync(join(central,"runner/package-lock.json")));
assert.equal(lock.version,version);assert.equal(lock.packages[""].version,version);
assert.equal(JSON.parse(readFileSync(join(central,"runner/package.json"))).version,version);
const repos=discover(ws,central).filter(x=>x.role==="consumer"),records=[];
for(const {root} of repos){
  const file=join(root,"scripts/qe.mjs");assert.ok(lstatSync(file).isFile());
  const before=readFileSync(file),normalized=Buffer.from(before.toString("utf8").replace(/\r\n/g,"\n"));
  const blob=createHash("sha1").update(`blob ${normalized.length}\0`).update(normalized).digest("hex");
  if(blob==="7937130883f65039b78b7f254b52811110457c80"){
    if(!process.argv.includes("--migrate"))throw Error(`Legacy alternate runner: ${root}`);
    const saved=join(out,`launcher-before-${sha(before)}.txt`);
    if(!existsSync(saved))writeFileSync(saved,before,{flag:"wx"});
    assert.ok(readFileSync(saved).equals(before));
    const temp=file+`.${process.pid}.tmp`;writeFileSync(temp,template,{mode:lstatSync(file).mode,flag:"wx"});renameSync(temp,file);
  }
  const source=readFileSync(file),text=source.toString();
  assert.ok(!text.includes('join(projectRoot, ".eqes", "runner"') && text.includes("host-qe.mjs"),`Unsupported launcher: ${root}`);
  const cfg=await loadConfig(join(root,"epilogik-quality.yml")),pin=JSON.parse(readFileSync(join(root,".eqes/pin.json")));
  assert.equal(cfg.eqes.version,version);assert.equal(pin.version,version);
  assert.equal(readFileSync(join(central,"adoption/configs",`${cfg.application.name}.yml`),"utf8").replace(/\r\n/g,"\n"),readFileSync(join(root,"epilogik-quality.yml"),"utf8").replace(/\r\n/g,"\n"));
  const result=execFileSync(process.execPath,[file,"version"],{cwd:root,env:{...process.env,EQES_HOME:central,EQES_CONTAINER:"0"},encoding:"utf8",timeout:120_000});
  assert.ok(result.includes(version),`Unexpected version: ${result}`);
  records.push({consumer:cfg.application.name,path:relative(ws,root),launcherSha256:sha(source),pin:pin.version,configSha256:sha(readFileSync(join(root,"epilogik-quality.yml"))),actualVersion:result.trim()});
}
assert.equal(records.length,new Set(records.map(x=>x.consumer)).size);
const file=join(out,"consumer-launchers.json");
writeFileSync(file+".tmp",JSON.stringify({verifiedAt:new Date().toISOString(),version,platform:process.platform,checks:"Actual project entry point, central version, manifest and config pin, onboarding config parity. No product gate inferred.",records},null,2)+"\n");renameSync(file+".tmp",file);
console.log(`Verified ${records.length} project launchers against one ${version} runner.`);
