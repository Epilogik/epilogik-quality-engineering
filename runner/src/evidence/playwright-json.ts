export type PlaywrightTest = {
  id?: string;
  title: string;
  projectName?: string;
  status: "passed" | "failed" | "skipped" | "timedOut" | "interrupted" | "flaky" | "other";
  attempts: number;
  durationMs?: number;
  error?: string;
  attachments?: string[];
};

export type PlaywrightSummary = {
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  flaky: number;
  tests: PlaywrightTest[];
  malformed: boolean;
};

/** Parse Playwright JSON reporter output. */
export function parsePlaywrightJson(raw: string): PlaywrightSummary {
  try {
    const data = JSON.parse(raw) as {
      suites?: Array<Record<string, unknown>>;
      stats?: { expected?: number; unexpected?: number; skipped?: number; flaky?: number };
    };
    const tests: PlaywrightTest[] = [];
    if (!data || (!Array.isArray(data.suites) && !data.stats)) throw Error("Missing Playwright results");
    const stats = data.stats;
    for (const n of [stats?.expected, stats?.unexpected, stats?.skipped, stats?.flaky])
      if (n !== undefined && (!Number.isSafeInteger(n) || n < 0)) throw Error("Invalid Playwright counter");

    const walk = (suite: Record<string, unknown>, project?: string) => {
      const proj = (suite.projectName as string | undefined) ?? project;
      for (const spec of (suite.specs as Array<Record<string, unknown>> | undefined) ?? []) {
        const title = String(spec.title ?? "unknown");
        const id = spec.id ? String(spec.id) : undefined;
        for (const t of (spec.tests as Array<Record<string, unknown>> | undefined) ?? []) {
          const results = (t.results as Array<Record<string, unknown>> | undefined) ?? [];
          const attempts = results.length || 1;
          const last = results[results.length - 1] ?? {};
          const anyFail = results.some((r) => String(r.status) === "failed" || String(r.status) === "timedOut");
          const lastStatus = String(last.status ?? t.status ?? "other");
          let status: PlaywrightTest["status"] = "other";
          if (lastStatus === "passed" && anyFail && attempts > 1) status = "flaky";
          else if (lastStatus === "passed") status = "passed";
          else if (lastStatus === "failed") status = "failed";
          else if (lastStatus === "skipped") status = "skipped";
          else if (lastStatus === "timedOut") status = "timedOut";
          else if (lastStatus === "interrupted") status = "interrupted";
          const err = results.find((r) => r.error)?.error as { message?: string } | undefined;
          tests.push({
            id,
            title,
            projectName: (t.projectName as string | undefined) ?? proj,
            status,
            attempts,
            durationMs: typeof last.duration === "number" ? last.duration : undefined,
            error: err?.message
          });
        }
      }
      for (const child of (suite.suites as Array<Record<string, unknown>> | undefined) ?? []) {
        walk(child, proj);
      }
    };

    for (const s of data.suites ?? []) walk(s);

    const passed = tests.filter((t) => t.status === "passed").length;
    const failed = tests.filter((t) => t.status === "failed" || t.status === "timedOut").length;
    const skipped = tests.filter((t) => t.status === "skipped").length;
    const flaky = tests.filter((t) => t.status === "flaky").length;
    if (tests.some(t => t.status === "other" || t.status === "interrupted") ||
      (tests.length && stats?.skipped !== undefined && skipped !== stats.skipped))
      throw Error("Incomplete Playwright results or inconsistent skip count");

    return {
      total: tests.length || Number(data.stats?.expected ?? 0) + Number(data.stats?.unexpected ?? 0)
        + Number(data.stats?.skipped ?? 0) + Number(data.stats?.flaky ?? 0),
      passed: data.stats?.expected != null ? Number(data.stats.expected) : passed,
      failed: data.stats?.unexpected != null ? Number(data.stats.unexpected) : failed,
      skipped: data.stats?.skipped != null ? Number(data.stats.skipped) : skipped,
      flaky: data.stats?.flaky != null ? Number(data.stats.flaky) : flaky,
      tests,
      malformed: false
    };
  } catch {
    return { total: 0, passed: 0, failed: 0, skipped: 0, flaky: 0, tests: [], malformed: true };
  }
}
