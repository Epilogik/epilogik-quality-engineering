export type VitestTest = {
  id?: string;
  name: string;
  fullName?: string;
  status: "pass" | "fail" | "skip" | "todo" | "other";
  durationMs?: number;
  failureMessage?: string;
  file?: string;
};

export type VitestSummary = {
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  todo: number;
  tests: VitestTest[];
  malformed: boolean;
};

function mapStatus(s: string | undefined): VitestTest["status"] {
  const v = (s ?? "").toLowerCase();
  if (v === "pass" || v === "passed") return "pass";
  if (v === "fail" || v === "failed") return "fail";
  if (v === "skip" || v === "skipped" || v === "pending") return "skip";
  if (v === "todo") return "todo";
  return "other";
}

/** Supports Vitest JSON reporter and Jest-like aggregates. */
export function parseVitestJson(raw: string): VitestSummary {
  try {
    const data = JSON.parse(raw) as Record<string, unknown>;
    const tests: VitestTest[] = [];
    if (!data || (!Array.isArray(data.testResults) && !Array.isArray(data.tests) && data.numTotalTests === undefined))
      throw new Error("Missing Vitest results");
    for (const key of ["numTotalTests","numPassedTests","numFailedTests","numPendingTests","numTodoTests"]) {
      if (data[key] !== undefined && (!Number.isSafeInteger(data[key]) || Number(data[key]) < 0))
        throw new Error(`Invalid Vitest counter: ${key}`);
    }

    // Vitest --reporter=json often nests under testResults or tests
    const suites = (data.testResults as Array<Record<string, unknown>> | undefined) ?? [];
    if (suites.length) {
      for (const suite of suites) {
        const file = String(suite.name ?? suite.file ?? "");
        for (const a of (suite.assertionResults as Array<Record<string, unknown>> | undefined) ?? []) {
          tests.push({
            id: a.fullName ? String(a.fullName) : undefined,
            name: String(a.title ?? a.fullName ?? "unknown"),
            fullName: a.fullName ? String(a.fullName) : undefined,
            status: mapStatus(String(a.status)),
            durationMs: typeof a.duration === "number" ? a.duration : undefined,
            failureMessage: Array.isArray(a.failureMessages)
              ? String(a.failureMessages[0] ?? "")
              : undefined,
            file
          });
        }
      }
    } else if (Array.isArray(data.tests)) {
      for (const t of data.tests as Array<Record<string, unknown>>) {
        tests.push({
          id: t.id ? String(t.id) : undefined,
          name: String(t.name ?? "unknown"),
          fullName: t.fullName ? String(t.fullName) : undefined,
          status: mapStatus(String(t.result ?? t.status)),
          durationMs: typeof t.duration === "number" ? t.duration : undefined,
          file: t.file ? String(t.file) : undefined
        });
      }
    }

    const numTotal = Number(data.numTotalTests ?? tests.length);
    const numPassed = Number(data.numPassedTests ?? tests.filter((t) => t.status === "pass").length);
    const numFailed = Number(data.numFailedTests ?? tests.filter((t) => t.status === "fail").length);
    const numPending = Number(data.numPendingTests ?? tests.filter((t) => t.status === "skip").length);
    const numTodo = Number(data.numTodoTests ?? tests.filter((t) => t.status === "todo").length);

    if (numPassed + numFailed + numPending + numTodo !== numTotal ||
      (tests.length && (tests.length !== numTotal || tests.some(t => t.status === "other") ||
        tests.filter(t => t.status === "pass").length !== numPassed ||
        tests.filter(t => t.status === "fail").length !== numFailed)))
      throw new Error("Contradictory Vitest counters or incomplete outcomes");
    return {
      total: numTotal,
      passed: numPassed,
      failed: numFailed,
      skipped: numPending,
      todo: numTodo,
      tests,
      malformed: false
    };
  } catch {
    return { total: 0, passed: 0, failed: 0, skipped: 0, todo: 0, tests: [], malformed: true };
  }
}
