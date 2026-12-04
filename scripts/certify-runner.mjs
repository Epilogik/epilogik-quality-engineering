#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { runtimeFingerprint } from "../runner/dist/runtime-identity.js";
if(process.platform!=="linux") throw new Error("Linux only");
const root=resolve(dirname(fileURLToPath(import.meta.url)),".."), runner=join(root,"runner");
const out=join(root,"docs/certification/0.4.0-closure");
const startedAt=new Date().toISOString();
const tests=readdirSync(join(runner,"test")).filter(f=>f.endsWith(".test.mjs")).sort();
const hash=await runtimeFingerprint();
const result=spawnSync(process.execPath,["--test","--test-reporter=tap",...tests.map(f=>`test/${f}`)],{
  cwd:runner,encoding:"utf8",timeout:20*60_000,maxBuffer:40_000_000});
const tap=(result.stdout||"")+(result.stderr||"");
const count=label=>Number(tap.match(new RegExp(`^# ${label} (\\d+)$`,"m"))?.[1]??NaN);
const executed=tap.split(/\r?\n/).flatMap(line=>/^ok \d+ - (.+)/.exec(line)?.slice(1)??[]);
const passed=count("pass"), failed=count("fail"), skipped=count("skipped"), cancelled=count("cancelled");
const complete=result.status===0 && failed===0 && passed>0 && skipped===0 && cancelled===0 && count("tests")===passed &&
  hash===await runtimeFingerprint();
const logName="runner-linux-regression-rc.tap";
writeFileSync(join(out,logName),tap);
const adapterTests={typescript:/TypeScript parser/,eslint:/ESLint JSON parser/,vitest:/Vitest JSON failures/,
  "playwright-structured":/Playwright flaky/,depcruise:/depcruise violations/,"npm-audit":/npm audit policy/,
  openapi:/OpenAPI validation/,"dotnet-build":/build log prefers footer totals/,"dotnet-test":/TRX parser extracts failed tests/,
  "warning-baseline":/warning baseline detects newly introduced warning/,performance:/performance.*budget/i,
  coverage:/coverage: disjoint sources aggregate/,pytest:/pytest distinguishes passed/,
  ruff:/ruff and pyright require current valid machine output/,pyright:/ruff and pyright require current valid machine output/};
const record={startedAt,finishedAt:new Date().toISOString(),os:process.platform,node:process.version,runtimeSha256:hash,
  files:tests,tests:count("tests"),passed,failed,skipped,cancelled,exitCode:result.status,complete,log:logName,
  logSha256:createHash("sha256").update(tap).digest("hex"),
  adapterEvidence:Object.keys(adapterTests).filter(k=>executed.some(t=>adapterTests[k].test(t))),
  limitation:"Adapter entries name positive parser/adapter test coverage; they do not imply an application exercised every adapter."};
writeFileSync(join(out,"final-runner-regression.json"),JSON.stringify(record,null,2)+"\n");
console.log(JSON.stringify(record));
if(!complete){ console.error(tap.split(/\r?\n/).filter(l=>l.startsWith("not ok")||l.includes("error:")).join("\n"));process.exitCode=1; }
