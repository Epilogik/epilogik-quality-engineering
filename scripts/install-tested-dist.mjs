import { cp, mkdir, mkdtemp, readFile, readdir, unlink, copyFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
if(process.platform!=="linux") throw Error("Install tested dist on Linux");
const [from,home]=process.argv.slice(2).map(p=>resolve(p)), dest=join(home,"runner/dist");
if(from===dest) throw Error("Supply a separately built dist");
const archive=await mkdtemp(join(tmpdir(),"eqes-displaced-dist-"));
const files=async (dir,prefix="")=>{
  const found=[]; for(const item of await readdir(join(dir,prefix),{withFileTypes:true})){
    const path=join(prefix,item.name);
    if(item.isDirectory()) found.push(...await files(dir,path)); else if(item.isFile()) found.push(path); else throw Error(`Unusual generated file: ${path}`);
  } return found;
};
const wanted=new Set(await files(from)); if(!wanted.has("index.js")) throw Error("Missing CLI in distribution");
await mkdir(dest,{recursive:true});
for(const name of await files(dest)) {
  if(wanted.has(name)) continue;
  const saved=join(archive,name); await mkdir(resolve(saved,".."),{recursive:true});
  await copyFile(join(dest,name),saved);
  await unlink(join(dest,name));
}
await cp(from,dest,{recursive:true});
const record=JSON.parse(await readFile(join(home,"docs/certification/0.4.0-closure/final-runner-regression.json")));
const {runtimeFingerprint}=await import(pathToFileURL(join(dest,"runtime-identity.js")));
if(!record.complete || await runtimeFingerprint()!==record.runtimeSha256) throw Error("Installed runtime differs from the tested build");
console.log(`Installed ${wanted.size} tested files: ${record.runtimeSha256}`);
