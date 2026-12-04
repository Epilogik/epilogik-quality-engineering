export type BuildDiagnostics = {
  errorCount: number;
  warningCount: number;
  codes: Record<string, number>;
  msb3277: boolean;
  nu1510: boolean;
  summaryFromFooter: boolean;
};

/**
 * Parse MSBuild / dotnet build text output.
 * Prefer footer totals when present to avoid double-counting live lines.
 */
export function parseDotnetBuildLog(text: string): BuildDiagnostics {
  const codes: Record<string, number> = {};
  const footer =
    /(?<errors>\d+)\s+Error\(s\)\s+(?<warnings>\d+)\s+Warning\(s\)/i.exec(text) ||
    /Build (?:FAILED|succeeded)\.\s*(?<errors>\d+)\s+Error\(s\)\s*(?<warnings>\d+)\s+Warning\(s\)/i.exec(
      text
    );

  const bump = (code: string) => {
    codes[code] = (codes[code] ?? 0) + 1;
  };

  for (const m of text.matchAll(/\b(MSB\d{4}|NU\d{4}|CS\d{4})\b/g)) {
    bump(m[1]!);
  }

  let errorCount = 0;
  let warningCount = 0;
  let summaryFromFooter = false;
  if (footer?.groups) {
    errorCount = Number(footer.groups.errors);
    warningCount = Number(footer.groups.warnings);
    summaryFromFooter = true;
  } else {
    errorCount = (text.match(/\berror\s+(MSB|CS|NU)\d+/gi) ?? []).length;
    warningCount = (text.match(/\bwarning\s+(MSB|CS|NU)\d+/gi) ?? []).length;
  }

  return {
    errorCount,
    warningCount,
    codes,
    msb3277: Boolean(codes.MSB3277),
    nu1510: Boolean(codes.NU1510),
    summaryFromFooter
  };
}
