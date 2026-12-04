export type EslintMessage = {
  ruleId: string | null;
  severity: number;
  message: string;
  line?: number;
  column?: number;
  filePath?: string;
};

export type EslintSummary = {
  files: number;
  errorCount: number;
  warningCount: number;
  fatalErrorCount: number;
  messages: EslintMessage[];
  malformed: boolean;
};

export function parseEslintJson(raw: string): EslintSummary {
  try {
    const data = JSON.parse(raw) as Array<{
      filePath?: string;
      errorCount?: number;
      warningCount?: number;
      fatalErrorCount?: number;
      messages?: Array<{
        ruleId?: string | null;
        severity?: number;
        message?: string;
        line?: number;
        column?: number;
      }>;
    }>;
    if (!Array.isArray(data)) {
      return { files: 0, errorCount: 0, warningCount: 0, fatalErrorCount: 0, messages: [], malformed: true };
    }
    let errorCount = 0;
    let warningCount = 0;
    let fatalErrorCount = 0;
    const messages: EslintMessage[] = [];
    for (const file of data) {
      errorCount += file.errorCount ?? 0;
      warningCount += file.warningCount ?? 0;
      fatalErrorCount += file.fatalErrorCount ?? 0;
      for (const msg of file.messages ?? []) {
        messages.push({
          ruleId: msg.ruleId ?? null,
          severity: msg.severity ?? 0,
          message: msg.message ?? "",
          line: msg.line,
          column: msg.column,
          filePath: file.filePath
        });
      }
    }
    return {
      files: data.length,
      errorCount,
      warningCount,
      fatalErrorCount,
      messages,
      malformed: false
    };
  } catch {
    return { files: 0, errorCount: 0, warningCount: 0, fatalErrorCount: 0, messages: [], malformed: true };
  }
}
