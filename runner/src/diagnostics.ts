import type { FailureCategory } from "./types.js";

export type ParsedFailure = {
  failingTest?: string;
  failingFile?: string;
  assertion?: string;
  category: FailureCategory;
};

/**
 * Best-effort extraction from common runners (Vitest, Jest, pytest, dotnet).
 * Never invents fields the output does not contain.
 */
export function parseFailureDiagnostics(combinedOutput: string): ParsedFailure {
  const text = combinedOutput || "";

  // Vitest / Jest style: FAIL path/to/file.spec.ts > suite > test name
  const vitestFail = text.match(
    /FAIL\s+([^\s]+\.(?:test|spec)\.[jt]sx?)\s*(?:>\s*([^\n]+))?/i
  );
  if (vitestFail) {
    return {
      failingFile: vitestFail[1],
      failingTest: vitestFail[2]?.trim(),
      assertion: firstAssertion(text),
      category: "assertion"
    };
  }

  // Vitest summary: ❯ path (N)
  const vitestFile = text.match(/[×x✖]\s+([^\s]+\.(?:test|spec)\.[jt]sx?)/);
  const vitestName = text.match(/(?:×|x|✖|FAIL)\s+(.+?)(?:\s+\d+ms)?$/m);
  if (vitestFile || /AssertionError|expect\(/.test(text)) {
    return {
      failingFile: vitestFile?.[1],
      failingTest: vitestName?.[1]?.trim(),
      assertion: firstAssertion(text),
      category: "assertion"
    };
  }

  // pytest
  const pytest = text.match(/FAILED\s+([^\s]+)::([^\s]+)/);
  if (pytest) {
    return {
      failingFile: pytest[1],
      failingTest: pytest[2],
      assertion: firstAssertion(text),
      category: "assertion"
    };
  }

  // dotnet
  const dotnet = text.match(/Failed\s+([^\n]+)/i);
  if (dotnet && /\[FAIL\]|Failed!|Error Message/.test(text)) {
    return {
      failingTest: dotnet[1]?.trim(),
      assertion: firstAssertion(text),
      category: "assertion"
    };
  }

  if (/not recognized as an internal or external command|command not found|ENOENT/i.test(text)) {
    return { category: "command_not_found" };
  }

  return { category: "nonzero_exit", assertion: firstAssertion(text) };
}

function firstAssertion(text: string): string | undefined {
  const patterns = [
    /AssertionError[:\s]+([^\n]+)/i,
    /Error Message:\s*([^\n]+)/i,
    /Expected[:\s]+([^\n]+)/i,
    /E\s+\d+\s+[^\n]*Error[:\s]+([^\n]+)/i
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m?.[1]) return m[1].trim().slice(0, 500);
  }
  return undefined;
}

export function buildFailureSummary(opts: {
  exitCode: number | null;
  excerpt: string;
  parsed: ParsedFailure;
  logPath?: string;
}): string {
  const parts: string[] = [];
  parts.push(`Command failed with exit code ${String(opts.exitCode)}.`);
  if (opts.parsed.failingFile) parts.push(`File: ${opts.parsed.failingFile}.`);
  if (opts.parsed.failingTest) parts.push(`Test: ${opts.parsed.failingTest}.`);
  if (opts.parsed.assertion) parts.push(`Assertion: ${opts.parsed.assertion}.`);
  if (opts.logPath) parts.push(`Full log: ${opts.logPath}.`);
  if (opts.excerpt) parts.push(`Excerpt:\n${opts.excerpt}`);
  return parts.join(" ");
}
