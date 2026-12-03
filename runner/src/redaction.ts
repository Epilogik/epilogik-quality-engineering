const SECRET_PATTERNS: RegExp[] = [
  /\b(api[_-]?key|token|password|secret|authorization|bearer)\b\s*[:=]\s*["']?[^\s"']+/gi,
  /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /\bghp_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bsk-[A-Za-z0-9]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g
];

export function redact(text: string): string {
  let out = text;
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, "[REDACTED]");
  }
  return out;
}

export function sanitizeEnv(include: boolean): Record<string, string> | undefined {
  if (!include) return undefined;
  const safe: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!value) continue;
    if (/(SECRET|TOKEN|PASSWORD|KEY|CREDENTIAL|CONNECTIONSTRING)/i.test(key)) {
      safe[key] = "[REDACTED]";
    } else {
      safe[key] = value.length > 200 ? `${value.slice(0, 200)}…` : value;
    }
  }
  return safe;
}
