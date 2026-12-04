// The final bounded patch changes one native evidence reader. Reuse an
// expensive regression only when both executable archives and its actual
// check list prove that this module was not on the executed path.
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,readdirSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {checkCandidate,sha} from "./closure-accounting.mjs";
const reader="runner/dist/adapters/run-evidence.js";
function members(root,manifest){
  const tmp=mkdtempSync(join(tmpdir(),"eqes-archive-"));
  try{
    const file=manifest.artifacts.find(x=>x.path.endsWith("-runtime.tar.gz")).path;
    execFileSync("tar",["-xzf",join(root,file),"-C",tmp,"--no-same-owner","--no-same-permissions","--","VERSION","runner/package.json","runner/package-lock.json","runner/dist","schemas"],{timeout:30000});
    const files=["VERSION","runner/package.json","runner/package-lock.json"];
    const walk=(dir,ext)=>{for(const e of readdirSync(join(tmp,dir),{withFileTypes:true})){
      const path=`${dir}/${e.name}`;if(e.isDirectory())walk(path,ext);else if(!e.isFile())throw Error("Non-regular archive member");else if(path.endsWith(ext))files.push(path);
    }};
    walk("runner/dist",".js");walk("schemas",".json");
    const hashes=new Map(files.sort().map(f=>[f,sha(readFileSync(join(tmp,f)))]));
    if(sha([...hashes].map(([f,h])=>`${f}\0${h}\n`).join(""))!==manifest.runtimeSha256)throw Error("Archive runtime differs from manifest");
    return hashes;
  }finally{rmSync(tmp,{recursive:true,force:true});}
}
export function readerTransition(root,previous,current){
  if(!previous||!current||previous.runtimeSha256===current.runtimeSha256)return null;
  try{
    if(![previous,current].every(m=>checkCandidate(m,root,current.version,m.runtimeSha256).verified))return null;
    const a=members(root,previous),b=members(root,current);
    const changed=[...new Set([...a.keys(),...b.keys()])].filter(f=>a.get(f)!==b.get(f));
    if(changed.length!==1||changed[0]!==reader)return null;
    return {previous:previous.runtimeSha256,current:current.runtimeSha256,previousCommit:previous.commit,currentCommit:current.commit,changedExecutableMembers:changed};
  }catch{return null;}
}
export function unaffectedRegression(r,transition){
  if(!transition || r.environment?.runtimeSha256!==transition.previous || r.scope!=="regression" ||
     !Array.isArray(r.checks) || !r.checks.some(c=>c.required && Number.isInteger(c.exitCode)))return false;
  const independent=new Set(["generic-command","dotnet","dotnet-build","dotnet-test","typescript","eslint","vitest",
    "playwright","playwright-structured","dependency-cruiser","depcruise","npm-audit","openapi","warning-baseline","performance","axe-core","lighthouse"]);
  return r.checks.every(c=>(["SKIPPED","NOT_APPLICABLE"].includes(c.status) && c.exitCode==null) ||
     (!["coverage","reliability"].includes(c.id) && independent.has(c.adapter)));
}
