export type TsDiagnostic = {
  code: string;
  file?: string;
  line?: number;
  column?: number;
  message: string;
};

export type TsSummary = {
  errorCount: number;
  diagnostics: TsDiagnostic[];
};

/** Parse `tsc --pretty false` / `tsc -b` text output. */
export function parseTypeScriptOutput(text: string): TsSummary {
  const diagnostics: TsDiagnostic[] = [];
  const lineRe =
    /(?:^|\n)([^\s].*?)\((\d+),(\d+)\):\s+error\s+(TS\d+):\s+([^\n]+)/g;
  let m: RegExpExecArray | null;
  while ((m = lineRe.exec(text))) {
    diagnostics.push({
      file: m[1],
      line: Number(m[2]),
      column: Number(m[3]),
      code: m[4]!,
      message: m[5]!.trim()
    });
  }
  // Alternate: error TS####: message (no location)
  if (!diagnostics.length) {
    const alt = /error\s+(TS\d+):\s+([^\n]+)/g;
    while ((m = alt.exec(text))) {
      diagnostics.push({ code: m[1]!, message: m[2]!.trim() });
    }
  }
  const footer = /Found\s+(\d+)\s+error/.exec(text);
  const errorCount = footer ? Number(footer[1]) : diagnostics.length;
  return { errorCount, diagnostics };
}
