import { mkdir, writeFile, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import type { ErrorObject } from "ajv";
import type { RunReport } from "./types.js";
import { redact } from "./redaction.js";

const require = createRequire(import.meta.url);
type ValidateFn = ((data: unknown) => boolean) & { errors?: ErrorObject[] | null };
const Ajv2020 = require("ajv/dist/2020.js") as new (opts?: object) => { compile(schema: object): ValidateFn };
const addFormats = require("ajv-formats") as (ajv: InstanceType<typeof Ajv2020>) => void;

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function htmlReport(report: RunReport): string {
  const rows = report.checks
    .map(
      (c) =>
        `<tr><td>${escapeHtml(c.id)}</td><td>${escapeHtml(c.dimension)}</td><td>${c.required ? "Required" : "Optional"}</td><td>${escapeHtml(c.adapter)}</td><td>${c.status}</td><td>${c.durationMs}</td><td><pre>${escapeHtml(redact(c.summary))}</pre></td></tr>`
    )
    .join("");
  const limitations = report.limitations.map((l) => `<li>${escapeHtml(l)}</li>`).join("");
  const caveats = report.caveats.map((c) => `<li>${escapeHtml(c)}</li>`).join("");
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>EQES Report — ${escapeHtml(report.application)}</title>
<style>
body{font:16px/1.45 system-ui,sans-serif;max-width:1200px;margin:2rem auto;padding:0 1rem;color:#111}
table{border-collapse:collapse;width:100%;margin:1rem 0}
td,th{border:1px solid #ddd;padding:.55rem;text-align:left;vertical-align:top}
pre{white-space:pre-wrap;max-width:560px;margin:0;font-size:13px}
.gate{font-size:1.35rem;font-weight:700}
.meta{color:#444}
</style>
<h1>Epilogik Quality Engineering Report</h1>
<p class="meta">Application: <strong>${escapeHtml(report.application)}</strong> (${escapeHtml(report.applicationType)}) · Scope: ${escapeHtml(report.scope)} · Gate mode: ${escapeHtml(report.gateMode)}</p>
<p class="meta">Run: ${escapeHtml(report.runId)} · EQES ${escapeHtml(report.standardVersion)} · Runner ${escapeHtml(report.runnerVersion)}</p>
<p class="gate">Gate: ${escapeHtml(report.gate)}</p>
<p>${escapeHtml(report.gateReason)}</p>
<p class="meta">Started: ${escapeHtml(report.startedAt)}<br>Finished: ${escapeHtml(report.finishedAt)}</p>
${report.repository ? `<p class="meta">Repo: ${escapeHtml(report.repository.remote ?? "n/a")} · ${escapeHtml(report.repository.branch ?? "n/a")} @ ${escapeHtml((report.repository.commit ?? "").slice(0, 12))}</p>` : ""}
<p class="meta">Tools: ${escapeHtml(report.environment.detectedTools.join(", ") || "none detected")}</p>
<table>
<thead><tr><th>Check</th><th>Dimension</th><th>Requiredness</th><th>Adapter</th><th>Status</th><th>Duration (ms)</th><th>Summary</th></tr></thead>
<tbody>${rows}</tbody>
</table>
<h2>Limitations</h2>
<ul>${limitations || "<li>None recorded.</li>"}</ul>
<h2>Caveats</h2>
<ul>${caveats || "<li>None recorded.</li>"}</ul>
<p><strong>Note:</strong> PASS means the configured command ran and exited 0. Missing required results are BLOCKED, never PASS. A score is informational and cannot override a failed gate.</p>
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
    await writeFile(htmlPath, htmlReport(report), "utf8");
  }
  if (schemaIssues.length) {
    await writeFile(join(absolute, "report.schema-issues.json"), JSON.stringify(schemaIssues, null, 2));
  }
  return { jsonPath, htmlPath, schemaIssues };
}
