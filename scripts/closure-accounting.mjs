import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import { createRequire } from "node:module";
import { knownNoEvidenceReason, incompatibleCapability } from "../runner/dist/semantic-command.js";
import { DEFAULT_CHECKS, PROFILE_QUALITY } from "../runner/dist/checks.js";
import { qualityModeForCheck } from "../runner/dist/config.js";

const require = createRequire(new URL("../runner/package.json", import.meta.url));
const { parse } = require("yaml");
export const sha = bytes => createHash("sha256").update(bytes).digest("hex");
export const json = file => JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
const git = (root, args) => execFileSync("git", ["-c", `safe.directory=${root}`, "-C", root, ...args],
  {encoding:"utf8", timeout:60000}).trim();

// Do not accept a matching executable hash alone: the immutable Git object
// and the locally offered source and runtime archives must still exist.
export function checkCandidate(candidate,root,version,runtime) {
  if (!candidate) return {verified:false,reason:"No immutable candidate record"};
  try {
    if(candidate.version!==version || candidate.runtimeSha256!==runtime ||
       !/^[0-9a-f]{40}$/.test(candidate.commit) || !/^[0-9a-f]{40}$/.test(candidate.gitTree))
      throw Error("Candidate source, runtime or version does not match");
    if(git(root,["rev-parse","--verify",`${candidate.commit}^{tree}`])!==candidate.gitTree)
      throw Error("Git tree does not match source commit");
    const files=candidate.artifacts??[], names=new Set();
    for(const f of files){
      const path=resolve(root,f.path), rel=relative(join(root,"local-dist"),path);
      if(!rel || rel.startsWith("..") || isAbsolute(rel) || names.has(rel) || !/^[0-9a-f]{64}$/.test(f.sha256) ||
          sha(readFileSync(path))!==f.sha256) throw Error(`Local artifact does not match receipt: ${f.path}`);
      names.add(rel);
    }
    if(names.size<2)throw Error("Source and runtime archives required");
    return {verified:true,artifacts:names.size};
  } catch(e) { return {verified:false,reason:e.message}; }
}

// These are checkout locations, not names of applications. Hidden worktrees, examples,
// build caches, fixtures and arbitrary repositories inside a consumer are not suite roots.
export function discover(workspace, central) {
  const found = [];
  function visit(root, level, layout) {
    const config = existsSync(join(root, "epilogik-quality.yml"));
    if (level && existsSync(join(root, ".git"))) {
      const pkg=join(root,"runner/package.json");
      const runner=root===central || (existsSync(pkg) && json(pkg).name==="@epilogik/quality-engineering-runner");
      found.push({root, role: runner ? "platform-runner" : config ? "consumer" : "no-consumer-config"});
      return;
    }
    if (level === 0 || (layout && level < 4)) {
      for (const e of readdirSync(root, {withFileTypes:true})) {
        if (!e.isDirectory() || e.name.startsWith(".")) continue;
        visit(join(root, e.name), level + 1, layout || (level === 0 && ["platform","products"].includes(e.name)));
      }
    }
  }
  if (existsSync(join(workspace, ".git"))) found.push({root:workspace, role:"umbrella"});
  visit(workspace, 0, false);
  return found.sort((a,b) => a.root.localeCompare(b.root));
}

export function validateEvidence(report, pointer, env, name) {
  const fields = Object.fromEntries(env.trim().split(/\r?\n/).map(line => line.split("=")));
  if (report.environment?.platform !== "linux" || report.application !== name ||
      !["quick","feature","regression","release"].includes(report.scope) ||
      !["PASS","FAIL","BLOCKED"].includes(report.gate) || report.gatePassed !== (report.gate === "PASS") ||
      !report.runId || !report.finishedAt || !Array.isArray(report.checks) ||
      report.runId !== pointer.runId || report.gate !== pointer.gate || report.gatePassed !== pointer.gatePassed ||
      report.runId !== fields.EQES_RUN_ID || report.scope !== fields.EQES_SCOPE ||
      report.gate !== fields.EQES_GATE || String(report.gatePassed) !== fields.EQES_GATE_PASSED) {
    throw new Error("Unusable evidence: report/current/gate.env disagree, unsupported OS, or incomplete execution");
  }
}

export function inventory(workspace, central, runtime) {
  const version = readFileSync(join(central, "VERSION"), "utf8").trim();
  return discover(workspace, central).map(({root, role}) => {
    const row = {path:relative(workspace,root)||".", name:basename(root), role, gitRevision:git(root,["rev-parse","HEAD"])};
    if (role !== "consumer") return row;
    const cfgBytes = readFileSync(join(root,"epilogik-quality.yml"));
    const cfg = parse(cfgBytes.toString("utf8"),{merge:true});
    cfg.quality={...(PROFILE_QUALITY[cfg.application.type]??PROFILE_QUALITY.backend),...cfg.quality};
    const mandatory=DEFAULT_CHECKS.filter(c=>qualityModeForCheck(cfg,c.id,c.dimension)==="required");
    Object.assign(row, {name:cfg.application.name, profile:cfg.profile || cfg.application.type,
      configPin:cfg.eqes?.version, configSha256:sha(cfgBytes), manifestPin:existsSync(join(root,".eqes/pin.json")) ?
        json(join(root,".eqes/pin.json")).version : null,mandatoryChecks:mandatory.map(c=>c.id),
        placeholderMandatory:mandatory.filter(c=>knownNoEvidenceReason(cfg.commands?.[c.commandKey]) ||
          incompatibleCapability(c.id,cfg.commands?.[c.commandKey],cfg.checks?.[c.id]?.adapter)).map(c=>c.id)});
    const out = resolve(root,cfg.reporting?.directory || "qe-results");
    row.outcome = "UNEXECUTED";
    if (!existsSync(join(out,"report.json"))) return row;
    try {
      const report = json(join(out,"report.json"));
      validateEvidence(report, json(join(out,"current.json")), readFileSync(join(out,"gate.env"),"utf8"), row.name);
      const status = report.gate;
      const passed = report.checks.filter(c => c.status === "PASS");
      const meaningless = passed.filter(c => knownNoEvidenceReason(c.command) || incompatibleCapability(c.id,c.command,c.adapter));
      const placeholders = meaningless.filter(c=>c.required || meaningless.length===passed.length).map(c=>c.id);
      const missingTool = report.checks.some(c=>c.required && c.status==="FAIL" &&
        (c.exitCode===127 || /(?:python|ruff|pytest): (?:command )?not found/.test(c.summary || "")));
      const applied=report.checks.filter(c=>c.exitCode!=null && ["PASS","FAIL"].includes(c.status) && !knownNoEvidenceReason(c.command));
      const unfinished=report.checks.filter(c=>c.required && (["BLOCKED","SKIPPED"].includes(c.status) ||
        ["timeout","start_error","command_not_found","missing_command","malformed_output"].includes(c.reason)));
      row.evidence = {path:relative(workspace,join(out,"report.json")), sha256:sha(readFileSync(join(out,"report.json"))),
        runId:report.runId, scope:report.scope, gate:status, gatePassed:report.gatePassed, finishedAt:report.finishedAt,durationMs:report.durationMs,
        attempted:true,runnerCompleted:true,executedCheckIds:applied.map(c=>c.id),incompleteRequiredCheckIds:unfinished.map(c=>c.id),
        optionalNonpassing:report.checks.filter(c=>!c.required && ["FAIL","BLOCKED"].includes(c.status)).map(c=>({id:c.id,status:c.status,reason:c.reason??null})),
        applicationChecksCompleted:!missingTool && applied.length>0 && unfinished.length===0,
        toolchainBlocked:missingTool || report.environment.prerequisites?.some(p=>["BLOCKED","FAIL"].includes(p.status)) || false,
        reportedConsumerCommit:report.repository?.commit??null, runtimeSha256:report.environment.runtimeSha256 || null, configSha256:report.environment.configSha256 || null,
        candidateMatch: Boolean(runtime && runtime===report.environment.runtimeSha256 && row.configSha256===report.environment.configSha256),
        duplicateCommands:(report.configDiagnostics??[]).filter(d=>d.code==="EQES_DUPLICATE_COMMAND").length,
        mandatoryEvidenceFailures:report.checks.filter(c=>c.required && ["malformed_output","missing_command"].includes(c.reason)).length};
      const incompatible = report.runnerVersion!==version || row.configPin!==version || row.manifestPin!==version;
      if (incompatible || (status==="PASS" && (placeholders.length || !passed.length)) || missingTool) {
        row.outcome="BLOCKED";
        row.note=incompatible ? "Version/pin mismatch" : missingTool ? "Missing toolchain; raw FAIL retained" :
          `No sufficient semantic evidence: ${placeholders.join(", ") || "no checks passed"}`;
      } else {
        row.outcome=status==="PASS" ? `PASS_${report.scope.toUpperCase()}` : status;
      }
    } catch (error) {
      row.outcome="INVALID_EVIDENCE";
      row.note=error.message;
    }
    return row;
  });
}

export function tally(rows) {
  const keys = new Set(), names = new Set();
  const counts = {repositories:rows.length, consumers:0, nonConsumers:0, evaluated:0,
    regression:0, quick:0, feature:0, release:0, failed:0, blocked:0, unexecuted:0, invalid:0, matchingCandidate:0};
  const mapping = {PASS_REGRESSION:"regression",PASS_QUICK:"quick",PASS_FEATURE:"feature",PASS_RELEASE:"release",
    FAIL:"failed",BLOCKED:"blocked",UNEXECUTED:"unexecuted",INVALID_EVIDENCE:"invalid"};
  for (const row of rows) {
    if (!["consumer","platform-runner","umbrella","no-consumer-config"].includes(row.role)) throw new Error(`Unknown repository role: ${row.role}`);
    if (keys.has(row.path)) throw new Error(`Duplicate repository: ${row.path}`);
    keys.add(row.path);
    if (row.role!=="consumer") { counts.nonConsumers++; continue; }
    if (names.has(row.name) || !Object.hasOwn(mapping,row.outcome)) throw new Error(`Invalid consumer accounting: ${row.name}/${row.outcome}`);
    names.add(row.name);
    counts.consumers++;
    counts[mapping[row.outcome]]++;
    if (row.evidence) counts.evaluated++;
    if (row.evidence?.candidateMatch) counts.matchingCandidate++;
  }
  if (counts.repositories!==counts.consumers+counts.nonConsumers ||
      counts.consumers!==counts.evaluated+counts.unexecuted+counts.invalid ||
      counts.evaluated!==counts.regression+counts.quick+counts.release+counts.feature+counts.failed+counts.blocked)
    throw new Error("Repository, execution and verdict partitions do not reconcile");
  return counts;
}

export function tallyRequirements(records) {
  const counts = {historical:0, aspect:0, finalPatch:0, applicable:0, VERIFIED:0, IMPLEMENTED_UNVERIFIED:0, NOT_STARTED:0, IN_PROGRESS:0, BLOCKED:0, NOT_APPLICABLE:0, SUPERSEDED_BY_APPROVED_DECISION:0};
  const ids = new Set();
  for (const r of records) {
    if (!/^(?:[A-Z]+(?:-[A-Z]+)?)-\d{2}(?:-NATIVE)?$/.test(r.id) || ids.has(r.id) ||
        !["VERIFIED","IMPLEMENTED_UNVERIFIED","NOT_STARTED","IN_PROGRESS","BLOCKED","NOT_APPLICABLE","SUPERSEDED_BY_APPROVED_DECISION"].includes(r.status) ||
        !["historical","finalPatch","aspect"].includes(r.group) || !r.description ||
        (r.status==="VERIFIED" && !r.evidence?.length) || (r.status==="SUPERSEDED_BY_APPROVED_DECISION" && r.id!=="CORE-10-NATIVE"))
      throw new Error(`Invalid requirement record: ${r.id}`);
    ids.add(r.id); counts[r.group]++; counts[r.status]++;
    if (!["SUPERSEDED_BY_APPROVED_DECISION","NOT_APPLICABLE"].includes(r.status)) counts.applicable++;
  }
  if (records.length!==counts.historical+counts.aspect+counts.finalPatch || counts.applicable!==records.length-counts.SUPERSEDED_BY_APPROVED_DECISION-counts.NOT_APPLICABLE)
    throw new Error("Requirement partitions disagree");
  return counts;
}
