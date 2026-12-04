import test from "node:test";
import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installRunnerIntoProject, syncProjectFiles, verifyPinnedVersion } from "../dist/sync.js";
import { runtimeFingerprint } from "../dist/runtime-identity.js";

test("install syncs a matching launcher and pin, never a consumer runner",async t=>{
  const project=await mkdtemp(join(tmpdir(),"eqes-central-install-"));
  t.after(()=>rm(project,{recursive:true,force:true}));
  const sync=await syncProjectFiles(project);
  assert.ok(sync.written.includes("scripts/qe.mjs"));
  const installed=await installRunnerIntoProject(project);
  await access(installed.runnerPath);
  await assert.rejects(access(join(project,".eqes/runner")));
  const pinFile=join(project,".eqes/pin.json");
  assert.equal((await verifyPinnedVersion(project,installed.version)).ok,true);
  const pin=JSON.parse(await readFile(pinFile,"utf8"));
  await writeFile(pinFile,JSON.stringify({...pin,version:"0.0.1"}));
  assert.equal((await verifyPinnedVersion(project,installed.version)).ok,false);
  const sha=await runtimeFingerprint();
  assert.match(sha,/^[a-f0-9]{64}$/); assert.equal(sha,await runtimeFingerprint());
});
