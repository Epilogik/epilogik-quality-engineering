#!/usr/bin/env node
// The active consumer owns its commands. Central onboarding examples must not
// reintroduce a historical fake lint/unit gate or obsolete version pin.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { discover } from "./closure-accounting.mjs";
const root=resolve(dirname(fileURLToPath(import.meta.url)),".."),workspace=resolve(process.argv[2]||dirname(root));
const canonical=discover(workspace,root).filter(r=>r.role==="consumer");
const dir=join(root,"adoption","configs");
const errors=[];
for(const r of canonical){
  const file=basename(r.root)+".yml", dest=join(dir,file);
  const bytes=readFileSync(join(r.root,"epilogik-quality.yml"));
  if(existsSync(dest) && bytes.toString().replace(/\r\n/g,"\n")===readFileSync(dest,"utf8").replace(/\r\n/g,"\n")) continue;
  if(process.argv.includes("--refresh")) writeFileSync(dest,bytes);
  else errors.push(`Template differs from consumer: ${file}`);
}
for(const f of readdirSync(dir).filter(f=>f.endsWith(".yml")))
  if(!canonical.some(r=>basename(r.root)+".yml"===f)) errors.push(`No canonical consumer for ${f}`);
if(errors.length){console.error(errors.join("\n"));process.exitCode=1;}
else console.log(`Compared ${canonical.length} consumer-owned onboarding configs.`);
