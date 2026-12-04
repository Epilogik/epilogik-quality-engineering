import { mkdir, writeFile, readFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import type { ErrorObject } from "ajv";
import type { RunReport } from "./types.js";
import { redact } from "./redaction.js";

const require = createRequire(import.meta.url);
type ValidateFn = ((data: unknown) => boolean) & { errors?: ErrorObject[] | null };
const Ajv2020 = require("ajv/dist/2020.js") as new (opts?: object) => { compile(schema: object): ValidateFn };
const addFormats = require("ajv-formats") as (ajv: InstanceType<typeof Ajv2020>) => void;

export function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function htmlReport(report: RunReport, outDir = join(report.environment.cwd, "qe-results")): string {
  const rows = report.checks
    .map((c) => {
      const localLog = c.logPath ? relative(outDir, resolve(report.environment.cwd, c.logPath)) : null;
      const log =
        localLog && !isAbsolute(localLog) && !localLog.startsWith("..")
          ? `<div class="log"><a href="./${escapeHtml(localLog.split("/").map(encodeURIComponent).join("/"))}">${escapeHtml(localLog)}</a>${c.truncated ? " <em>(truncated)</em>" : ""}</div>`
          : "";
      const excerpt = c.excerpt
        ? `<pre class="excerpt">${escapeHtml(redact(c.excerpt))}</pre>`
        : "";
      const diag = c.diagnostics
        ? `<div class="diag">${escapeHtml(
            [
              c.diagnostics.failingFile && `file=${c.diagnostics.failingFile}`,
              c.diagnostics.failingTest && `test=${c.diagnostics.failingTest}`,
              c.diagnostics.assertion && `assertion=${c.diagnostics.assertion}`,
              c.diagnostics.signal && `signal=${c.diagnostics.signal}`
            ]
              .filter(Boolean)
              .join(" · ")
          )}</div>`
        : "";
      const measurement = c.structured && ["coverage", "reliability"].includes(c.structured.capability ?? "")
        ? `<details><summary>Structured ${escapeHtml(c.id)} evidence</summary><pre>${escapeHtml(redact(JSON.stringify(c.structured, null, 2)))}</pre></details>` : "";
      return `<tr>
<td>${escapeHtml(c.id)}</td>
<td>${escapeHtml(c.dimension)}</td>
<td>${c.required ? "Required" : "Optional"}</td>
<td>${escapeHtml(c.adapter)}</td>
<td>${escapeHtml(c.status)}</td>
<td>${c.durationMs}</td>
<td>${c.exitCode === null || c.exitCode === undefined ? "—" : String(c.exitCode)}</td>
<td>
<pre class="summary">${escapeHtml(redact(c.status === "NOT_APPLICABLE"
  ? report.configDiagnostics?.find((d) => d.code === "EQES_NOT_APPLICABLE_REASON" && d.checkIds?.includes(c.id))?.message ?? c.summary
  : c.summary))}</pre>
${diag}${log}${excerpt}${measurement}
</td>
</tr>`;
    })
    .join("");

  const failed =
    report.summary.requiredFailed.map((id) => escapeHtml(id)).join(", ") || "<em>none</em>";
  const blocked =
    report.summary.requiredBlocked.map((id) => escapeHtml(id)).join(", ") || "<em>none</em>";
  const limitations = report.limitations.map((l) => `<li>${escapeHtml(l)}</li>`).join("");
  const caveats = report.caveats.map((c) => `<li>${escapeHtml(c)}</li>`).join("");
  const prereqs = (report.environment.prerequisites ?? [])
    .map(
      (p) =>
        `<li><strong>${escapeHtml(p.status)}</strong> ${escapeHtml(p.declared)} — ${escapeHtml(p.summary)}</li>`
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>EQES Report — ${escapeHtml(report.application)}</title>
<style>
body{font:16px/1.45 system-ui,sans-serif;max-width:1280px;margin:2rem auto;padding:0 1rem;color:#111}
table{border-collapse:collapse;width:100%;margin:1rem 0}
td,th{border:1px solid #ddd;padding:.55rem;text-align:left;vertical-align:top}
pre{white-space:pre-wrap;margin:0;font-size:13px;max-width:640px}
.excerpt{margin-top:.4rem;background:#f6f6f6;padding:.4rem;border:1px solid #eee}
.gate{font-size:1.35rem;font-weight:700}
.meta{color:#444}
.warn{background:#fff8e6;border:1px solid #e6d9a8;padding:.75rem 1rem;margin:1rem 0}
.pass{color:#0a7a2f}.fail{color:#a11}.blocked{color:#8a5a00}
</style>
<h1>Epilogik Quality Engineering Report</h1>
<p class="meta">Application: <strong>${escapeHtml(report.application)}</strong> (${escapeHtml(report.applicationType)}) · Profile: ${escapeHtml(report.profile ?? "n/a")} · Scope: ${escapeHtml(report.scope)} · Gate mode: ${escapeHtml(report.gateMode)}</p>
<p class="meta">Run: ${escapeHtml(report.runId)} · Schema ${escapeHtml(report.schemaVersion)} · EQES ${escapeHtml(report.standardVersion)} · Runner ${escapeHtml(report.runnerVersion)}</p>
<p class="gate ${report.gate === "PASS" ? "pass" : report.gate === "FAIL" ? "fail" : "blocked"}">Gate: ${escapeHtml(report.gate)} · gatePassed=${String(report.gatePassed)}</p>
<p>${escapeHtml(report.gateReason)}</p>
<div class="warn">
<strong>Process exit policy:</strong> ${escapeHtml(report.processExitPolicy)} → processExitCode=${report.processExitCode}.
${
  report.processExitPolicy === "observe_compat"
    ? " Exit code 0 means the diagnostic run completed — not that the quality gate passed. Machine consumers must read <code>gatePassed</code> / <code>qe-results/gate.env</code>."
    : " Enforce mode: nonzero exit means the quality gate did not pass."
}
</div>
<p class="meta">Duration: ${report.durationMs} ms · Started: ${escapeHtml(report.startedAt)} · Finished: ${escapeHtml(report.finishedAt)}</p>
${report.repository ? `<p class="meta">Repo: ${escapeHtml(report.repository.remote ?? "n/a")} · ${escapeHtml(report.repository.branch ?? "n/a")} @ ${escapeHtml((report.repository.commit ?? "").slice(0, 12))}</p>` : ""}
<p class="meta">Tools: ${escapeHtml(report.environment.detectedTools.join(", ") || "none detected")}</p>
<p class="meta">Informational score: ${report.score === null ? "n/a" : String(report.score)} — ${escapeHtml(report.scoreMeaning)}</p>
<h2>Required outcomes</h2>
<ul>
<li>Required failed: ${failed}</li>
<li>Required blocked: ${blocked}</li>
<li>Executed / skipped / blocked / N/A: ${report.summary.executed} / ${report.summary.skipped} / ${report.summary.blocked} / ${report.summary.notApplicable}</li>
</ul>
${prereqs ? `<h2>Prerequisites</h2><ul>${prereqs}</ul>` : ""}
<table>
<thead><tr><th>Check</th><th>Dimension</th><th>Requiredness</th><th>Adapter</th><th>Status</th><th>Duration (ms)</th><th>Exit</th><th>Evidence</th></tr></thead>
<tbody>${rows}</tbody>
</table>
<h2>Limitations</h2>
<ul>${limitations || "<li>None recorded.</li>"}</ul>
<h2>Caveats</h2>
<ul>${caveats || "<li>None recorded.</li>"}</ul>
<p><strong>Note:</strong> PASS means the configured command ran and exited 0 with captured evidence. Missing required results are BLOCKED, never PASS. The informational score never overrides the gate. Scope <code>${escapeHtml(report.scope)}</code> is not full certification.</p>
</html>`;
}

export async function validateReportSchema(report: RunReport): Promise<string[]> {
  const here = dirname(fileURLToPath(import.meta.url));
  const schemaFile = resolve(here, "..", "..", "schemas", "report.schema.json");
  const schema = JSON.parse(await readFile(schemaFile, "utf8"));
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  const validate = ajv.compile(schema);
  if (validate(report)) return [];
  return (validate.errors ?? []).map(
    (e: ErrorObject) => `${e.instancePath || "(root)"} ${e.message ?? "invalid"}`
  );
}

export async function writeReports(
  report: RunReport,
  outDir: string,
  formats: string[] = ["json", "html"]
): Promise<{ jsonPath: string; htmlPath?: string; schemaIssues: string[] }> {
  const absolute = resolve(outDir);
  await mkdir(absolute, { recursive: true });
  const jsonPath = join(absolute, "report.json");
  const schemaIssues = await validateReportSchema(report);
  await writeFile(jsonPath, JSON.stringify(report, null, 2), "utf8");
  let htmlPath: string | undefined;
  if (formats.includes("html")) {
    htmlPath = join(absolute, "report.html");
    await writeFile(htmlPath, htmlReport(report, absolute), "utf8");
  }
  if (schemaIssues.length) {
    await writeFile(join(absolute, "report.schema-issues.json"), JSON.stringify(schemaIssues, null, 2));
  }
  return { jsonPath, htmlPath, schemaIssues };
}
