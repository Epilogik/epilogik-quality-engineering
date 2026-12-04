#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, createReadStream, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { smokeDistribution } from "./smoke-distribution.mjs";
if(process.platform!=="linux") throw new Error("Linux only");
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const git=args=>execFileSync("git",["-c",`safe.directory=${root}`,...args],{cwd:root,encoding:"utf8"}).trim();
const dirty=git(["status","--porcelain","--untracked-files=all","--","scripts/local-distribution.mjs","scripts/smoke-distribution.mjs"]);
if(dirty) throw new Error(`Distribution tools differ from the committed tools:\n${dirty}`);
const commit=git(["rev-parse","HEAD"]), tree=git(["rev-parse",`${commit}^{tree}`]), version=git(["show",`${commit}:VERSION`]);
const images=JSON.parse(process.env.EQES_LOCAL_IMAGE_IDS||"[]");
if(!["standard","python"].every(cap=>images.some(i=>i.capability===cap&&i.os==="linux"&&/^sha256:[a-f0-9]{64}$/.test(i.id))))
  throw new Error("Supply inspected local Docker image IDs for both capabilities");
const out=join(root,"local-dist",`${version}-${commit.slice(0,12)}`); mkdirSync(out,{recursive:true});
const source=join(out,`eqes-${version}-source.tar.gz`), binary=join(out,`eqes-${version}-runtime.tar.gz`);
const work=mkdtempSync(join(tmpdir(),"eqes-distribution-"));
try {
git(["archive","--format=tar.gz","--prefix=epilogik-quality-engineering/","--output",source+".tmp",commit]);
// Build only the immutable archive; working-tree dist, caches and evidence are never inputs.
execFileSync("tar",["-xzf",source+".tmp","-C",work]);
const snapshot=join(work,"epilogik-quality-engineering"), runner=join(snapshot,"runner");
for(const args of [["ci","--ignore-scripts","--no-audit","--fund=false","--cache",join(work,"build-cache")],["run","build"]])
  execFileSync("npm",args,{cwd:runner,stdio:"inherit",timeout:180000});
const {runtimeFingerprint}=await import(pathToFileURL(join(runner,"dist/runtime-identity.js")).href);
const runtimeSha256=await runtimeFingerprint();
execFileSync("tar",["--sort=name","--mtime=@0","--owner=0","--group=0","--numeric-owner","-czf",binary+".tmp",
  "VERSION","runner/package.json","runner/package-lock.json","runner/dist","schemas","scripts/host-qe.mjs","docker","templates","profiles","standard",
  "scripts/adopt-project.mjs","adoption/configs","README.md","docs/installation.md","docs/adoption.md","docs/linux-execution.md",
  "docs/configuration.md","docs/coverage-and-reliability.md","docs/exit-codes-and-gates.md","docs/artifacts-and-security.md","docs/architecture.md","docs/profiles-and-scopes.md"],{cwd:snapshot});
async function digest(file){const h=createHash("sha256"); for await(const chunk of createReadStream(file)) h.update(chunk); return h.digest("hex");}
const files=[];
for(const file of [source,binary]){
  const hash=await digest(file+".tmp");
  if(existsSync(file)&&await digest(file)!==hash) throw new Error(`Refusing to overwrite immutable distribution ${file}`);
  renameSync(file+".tmp",file);files.push({path:relative(root,file),sha256:hash});
}
const smoke=await smokeDistribution(binary,join(work,"smoke"),{version,commit,gitTree:tree,runtimeSha256});
smoke.evidenceDirectory=relative(root,join(out,"smoke",smoke.runId));
mkdirSync(join(out,"smoke"),{recursive:true});
cpSync(join(work,"smoke","consumer","qe-results"),join(root,smoke.evidenceDirectory),{recursive:true,errorOnExist:true,force:false});
const manifest={version,commit,gitTree:tree,runtimeSha256,artifacts:files,images,smoke,publication:"NOT_AUTHORIZED",globalEnforcement:"NOT_AUTHORIZED"};
const evidence=join(root,"docs/certification/0.4.0-closure");
mkdirSync(evidence,{recursive:true});
writeFileSync(join(out,"SHA256SUMS"),files.map(f=>`${f.sha256}  ${f.path.split("/").pop()}`).join("\n")+"\n");
const json=JSON.stringify(manifest,null,2)+"\n";
writeFileSync(join(evidence,"local-candidate.json.tmp"),json);
renameSync(join(evidence,"local-candidate.json.tmp"),join(evidence,"local-candidate.json"));
console.log(JSON.stringify(manifest));
} finally {
  rmSync(work,{recursive:true,force:true});
}
