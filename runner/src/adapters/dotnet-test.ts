import { join, resolve } from "node:path";
import { genericCommandAdapter } from "./generic.js";
import type { Adapter, AdapterContext } from "./types.js";
import { loadTrxDirectory, snapshotTrxDirectory } from "../evidence/trx.js";
import { classifyReliability } from "../evidence/reliability.js";
import { readRunArtifact, runWithEvidence } from "./run-evidence.js";

/**
 * Native .NET test adapter: runs the configured command, then validates TRX evidence.
 * Exit code alone is insufficient when TRX is expected.
 */
export const dotnetTestAdapter: Adapter = {
  id: "dotnet-test",
  description: "dotnet test with TRX evidence validation",
  async run(ctx: AdapterContext) {
    if (ctx.spec.id === "reliability") return runWithEvidence(ctx, async (ctx, base, start) => {
      const config = ctx.config.reliability;
      if (!config) throw Error("No classified reliability suite declared");
      const { text, identity } = await readRunArtifact(ctx, config.artifact, start);
      const result = classifyReliability(text, config.scenarios, start, Date.now());
      const status = base.status === "FAIL" || result.failedRun ? "FAIL" : result.unexecuted ? "BLOCKED" : "PASS";
      return { ...base, status, adapter: "dotnet-test", semanticCapability: "reliability",
        summary: `${status}: ${result.scenarios.filter(s => s.outcome === "Passed").length}/${result.uniqueScenarioTests} declared fault scenarios passed. ${base.status === "FAIL" ? base.summary : ""}`,
        structured: { capability: "reliability", consumer: ctx.config.application.name, scope: ctx.scope, runId: ctx.runId,
          artifact: identity, nativeRunId: result.nativeRunId, scenarios: result.scenarios,
          discoveredTests: result.discovered, executedTests: result.passed + result.failed, passedTests: result.passed,
          skippedTests: result.skipped, uniqueScenarioTests: result.uniqueScenarioTests, evidenceFiles: [identity.path] },
        failureCategory: base.failureCategory ?? (result.failedRun ? "assertion" : result.unexecuted ? "malformed_output" : undefined),
        evidence: [...(base.evidence ?? []), identity.path] };
    });
    const trxDir = resolve(ctx.projectRoot, ctx.config.checks?.[ctx.spec.id]?.trx_directory ??
      join("qe-results", "trx", ctx.spec.id));
    const before = await snapshotTrxDirectory(trxDir).catch(() => undefined);
    // Filesystems can round mtimes. Identity comparison independently rejects a
    // pre-existing file even inside that rounding interval.
    const notBeforeMs = Date.now() - 1000;
    const base = { ...await genericCommandAdapter.run(ctx), adapter: "dotnet-test" };
    const trx = await loadTrxDirectory(trxDir, { before, notBeforeMs });
    const shared = ctx.config.checks?.[ctx.spec.id]?.shared_evidence_with;

    if (base.status === "PASS" || base.status === "FAIL") {
      if (!before || trx.malformed.length) {
        return {
          ...base,
          adapter: "dotnet-test",
          status: ctx.required ? "BLOCKED" : "FAIL",
          reason: "malformed_output",
          failureCategory: "malformed_output",
          summary: `Unreadable or malformed TRX evidence: ${trx.malformed.join(", ") || trxDir}. ${base.summary}`,
          structured: {
            capability: ctx.spec.id,
            evidenceFiles: trx.files,
            staleEvidence: trx.stale,
            sharedEvidenceWith: shared
          }
        };
      }

      if (trx.stale) {
        return {
          ...base,
          status: ctx.required ? "BLOCKED" : "FAIL",
          reason: "malformed_output",
          failureCategory: "malformed_output",
          summary: `Stale TRX artifacts detected under ${trxDir}; refusing to accept as current evidence. ${base.summary}`,
          structured: {
            capability: ctx.spec.id,
            evidenceFiles: trx.files,
            staleEvidence: true,
            sharedEvidenceWith: shared
          }
        };
      }

      if (trx.files.length === 0) {
        // Command may not have emitted TRX (misconfigured). Do not invent PASS for required checks.
        if (base.status === "PASS") {
          return {
            ...base,
            status: ctx.required ? "BLOCKED" : "FAIL",
            reason: "malformed_output",
            failureCategory: "malformed_output",
            summary: `dotnet-test adapter expected TRX under ${trxDir} but found none. Configure --logger trx --results-directory, or use generic-command. ${base.summary}`,
            structured: {
              capability: ctx.spec.id,
              evidenceFiles: [],
              sharedEvidenceWith: shared
            }
          };
        }
      } else if (trx.total === 0) {
        return {
          ...base,
          status: "FAIL",
          reason: "malformed_output",
          failureCategory: "malformed_output",
          summary: `Zero tests discovered in TRX under ${trxDir}. A successful empty run is not valid ${ctx.spec.id} evidence.`,
          structured: {
            capability: ctx.spec.id,
            zeroTests: true,
            discoveredTests: 0,
            executedTests: 0,
            evidenceFiles: trx.files,
            sharedEvidenceWith: shared
          }
        };
      } else {
        const failedTests = trx.tests
          .filter((t) => t.outcome === "Failed")
          .map((t) => ({ id: t.id, name: t.name, message: t.message }));
        const executed = trx.passed + trx.failed;
        const status = failedTests.length || !executed || trx.other || base.status === "FAIL" ? "FAIL" : base.status;
        return {
          ...base,
          status,
          summary:
            failedTests.length > 0
              ? `TRX: ${trx.failed} failed / ${trx.passed} passed / ${trx.total} total. First: ${failedTests[0]?.name}. ${base.summary}`
              : `TRX: ${executed} executed, ${trx.passed} passed, ${trx.skipped} skipped, ${trx.other} unrecognized / ${trx.total} discovered. ${base.summary}`,
          diagnostics: {
            ...base.diagnostics,
            failingTest: failedTests[0]?.name ?? base.diagnostics?.failingTest,
            assertion: failedTests[0]?.message ?? base.diagnostics?.assertion
          },
          structured: {
            capability: ctx.spec.id,
            zeroTests: false,
            discoveredTests: trx.total,
            executedTests: executed,
            passedTests: trx.passed,
            failedTests,
            skippedTests: trx.skipped,
            evidenceFiles: trx.files,
            staleEvidence: false,
            sharedEvidenceWith: shared
          },
          evidence: [...(base.evidence ?? []), ...trx.files]
        };
      }
    }

    return {
      ...base,
      structured: {
        capability: ctx.spec.id,
        sharedEvidenceWith: shared,
        evidenceFiles: trx.files
      }
    };
  }
};
