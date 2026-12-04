import { normalizeCoverage, readCoverage, type MeasuredInput } from "../evidence/coverage.js";
import { readRunArtifact, runWithEvidence } from "./run-evidence.js";
import type { Adapter } from "./types.js";

export const coverageAdapter: Adapter = {
  id: "coverage", description: "Normalize current Coverlet/Cobertura and Istanbul per-source counts",
  run: ctx => runWithEvidence(ctx, async (ctx, base, start) => {
    const config = ctx.config.coverage;
    if (!config?.inputs?.length) throw Error("No coverage inputs declared");
    const inputs: MeasuredInput[] = [];
    for (const input of config.inputs) {
      const { text, identity } = await readRunArtifact(ctx, input.artifact, start);
      inputs.push({ input, identity, files: readCoverage(input, text, ctx.projectRoot, { start, end: Date.now() }) });
    }
    const evidence = normalizeCoverage(inputs, config.policies ?? [], ctx.scope, ctx.config.profile ?? ctx.config.application.type);
    const violated = evidence.policies.some(p => !p.passed);
    const noHits = ctx.required && inputs.some(i => !i.files.some(f => f.metrics.lines?.covered));
    const status = base.status === "FAIL" || violated ? "FAIL" : noHits ? "BLOCKED" : base.status;
    return { ...base, status, adapter: "coverage", semanticCapability: "coverage",
      summary: `${status}: ${evidence.metrics.lines!.covered}/${evidence.metrics.lines!.total} instrumented lines covered. ` +
        (noHits ? "Required input has no executed lines. " : "") +
        (base.status === "FAIL" ? `Producer failed. ${base.summary}` : violated ? "Configured threshold violated." :
          evidence.policies.length ? "Configured thresholds evaluated." : "Measured only; no applicable threshold."),
      failureCategory: base.failureCategory ?? (violated ? "assertion" : noHits ? "malformed_output" : undefined),
      structured: { capability: "coverage", runId: ctx.runId, scope: ctx.scope, consumer: ctx.config.application.name,
        ...evidence, thresholdCertified: status === "PASS" && evidence.thresholdCertified, evidenceValid: !noHits && base.status === "PASS" },
      evidence: [...(base.evidence ?? []), ...inputs.map(i => i.identity.path)] };
  })
};
