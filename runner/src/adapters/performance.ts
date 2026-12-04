import { createStructuredAdapter } from "./structured-command.js";

export type PerformanceMetrics = {
  requestCount?: number;
  throughput?: number;
  errorRate?: number;
  p50Ms?: number;
  p90Ms?: number;
  p95Ms?: number;
  p99Ms?: number;
  concurrency?: number;
  durationMs?: number;
  thresholdViolations: string[];
};

function parsePerfJson(raw: string): PerformanceMetrics | null {
  try {
    const doc = JSON.parse(raw) as Record<string, unknown>;
    const metrics = (doc.metrics as Record<string, unknown>) ?? doc;
    const thresholds = (doc.thresholds as Record<string, unknown>) ?? {};
    const violations: string[] = [];
    for (const [name, value] of Object.entries(thresholds)) {
      if (value && typeof value === "object" && (value as { ok?: boolean }).ok === false) {
        violations.push(name);
      }
    }
    if (Array.isArray(doc.thresholdViolations)) {
      violations.push(...(doc.thresholdViolations as string[]));
    }
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);
    // k6 summaries use nested count / percentile objects. Never accept arbitrary
    // JSON (or a zero-request run) as a successful performance measurement.
    const k6 = metrics.http_reqs as { count?:unknown; values?:{count?:unknown} } | undefined;
    const requestCount = num(metrics.requestCount ?? metrics.requests ?? k6?.values?.count ?? k6?.count ?? metrics.http_reqs);
    if (requestCount === undefined || !Number.isSafeInteger(requestCount) || requestCount < 1) return null;
    const durations = metrics.http_req_duration as Record<string,unknown> | undefined;
    const values = durations?.values as Record<string,unknown> | undefined;
    for (const [metricName, metric] of Object.entries(metrics)) {
      if (!metric || typeof metric !== "object") continue;
      const nested = (metric as {thresholds?:Record<string,{ok?:boolean}>}).thresholds ?? {};
      for (const [threshold,result] of Object.entries(nested)) if(result?.ok===false) violations.push(`${metricName}:${threshold}`);
    }
    return {
      requestCount,
      throughput: num(metrics.http_req_rate ?? metrics.throughput),
      errorRate: num(metrics.http_req_failed ?? metrics.errorRate),
      p50Ms: num(metrics.p50 ?? metrics.http_req_duration_p50),
      p90Ms: num(metrics.p90 ?? metrics.http_req_duration_p90),
      p95Ms: num(metrics.p95 ?? metrics.http_req_duration_p95 ?? values?.["p(95)"] ?? durations?.["p(95)"]),
      p99Ms: num(metrics.p99 ?? metrics.http_req_duration_p99),
      concurrency: num(metrics.vus ?? metrics.concurrency),
      durationMs: num(metrics.durationMs ?? doc.durationMs),
      thresholdViolations: [...new Set(violations)]
    };
  } catch {
    return null;
  }
}

export const performanceAdapter = createStructuredAdapter({
  id: "performance",
  description: "Structured performance evidence (k6/NBomber-compatible JSON)",
  capability: "performance",
  requireCurrentOutput: true,
  artifactKeys: ["qe-results/performance.json", "qe-results/k6-summary.json", "k6-summary.json"],
  validate: ({ base, artifactText, artifactPath, required }) => {
    if (!artifactText?.trim()) {
      if (base.status === "PASS" && required) {
        return {
          ok: false,
          status: "BLOCKED",
          summary:
            "Performance adapter expected structured JSON under qe-results/performance.json. Missing evidence cannot PASS.",
          failureCategory: "malformed_output"
        };
      }
      return {
        ok: false, status: base.status === "FAIL" ? "FAIL" : "SKIPPED",
        summary: "Performance check ran without structured metrics artifact."
      };
    }
    const metrics = parsePerfJson(artifactText);
    if (!metrics) {
      return {
        ok: false,
        status: required ? "BLOCKED" : "FAIL",
        summary: "Malformed performance JSON evidence.",
        failureCategory: "malformed_output"
      };
    }
    if (metrics.thresholdViolations.length) {
      return {
        ok: false,
        status: "FAIL",
        summary: `Performance thresholds violated: ${metrics.thresholdViolations.join(", ")}`,
        structured: { ...metrics },
        evidence: artifactPath ? [artifactPath] : undefined
      };
    }
    return {
      ok: base.status !== "FAIL",
      summary: `Performance OK (p95=${metrics.p95Ms ?? "n/a"}ms, requests=${metrics.requestCount ?? "n/a"}).`,
      structured: { ...metrics },
      evidence: artifactPath ? [artifactPath] : undefined
    };
  }
});
