// Recognize known false evidence, not arbitrary shell programs. A custom validator's
// contract must still be established by the validator and its failing controls.
function shellParts(command: string): { words: string[]; before: string }[] {
  const parts: { words: string[]; before: string }[] = [];
  let words: string[] = [], word = "", quote = "", before = "";
  const flushWord = () => { if (word) words.push(word); word = ""; };
  const flush = (next: string) => {
    flushWord();
    if (words.length) parts.push({ words, before });
    words = [];
    before = next;
  };
  for (let i = 0; i < command.length; i++) {
    const c = command[i]!;
    if (c === "\\" && quote !== "'" && i + 1 < command.length) { word += command[++i]; continue; }
    if (quote) { if (c === quote) quote = ""; else word += c; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === "#" && !word) { while (i + 1 < command.length && command[i + 1] !== "\n") i++; continue; }
    if (";|&\n".includes(c)) {
      const op = (c === "|" || c === "&") && command[i + 1] === c ? c + command[++i] : c;
      flush(op);
    } else if (/\s/.test(c)) flushWord();
    else word += c;
  }
  flush("");
  return parts;
}

function noEvidence(words: string[]): boolean {
  const [bin, arg, script] = words;
  if (!bin) return true;
  if (["true", ":", "echo", "printf", "ls", "pwd", "whoami", "cat", "wc"].includes(bin)) return true;
  if (bin === "exit" && arg === "0") return true;
  if (bin === "git" && arg === "ls-files" && !words.includes("--error-unmatch")) return true;
  if (bin === "node" && ["-e", "--eval"].includes(arg ?? "") &&
      /^(?:process\.exit\(\s*0\s*\)|console\.log\([^()]*\))\s*;?$/.test(script?.trim() ?? "")) return true;
  if (/^python(?:3)?$/.test(bin) && arg === "-c" &&
      /^(?:pass|(?:import sys;\s*)?sys\.exit\(0\)|print\([^()]*\))\s*;?$/.test(script?.trim() ?? "")) return true;
  if (/^(?:\/bin\/)?(?:ba)?sh$/.test(bin) && (arg === "-c" || arg === "-lc") && script) {
    return !!knownNoEvidenceReason(script);
  }
  return false;
}

export function knownNoEvidenceReason(command?: string | null): string | undefined {
  if (!command?.trim() || /\bREPLACE_ME\b/i.test(command)) return "missing or placeholder command";
  const parts = shellParts(command);
  if (!parts.length || parts.every(({ words }) => noEvidence(words))) {
    return "only prints, lists files, or succeeds without validating any input";
  }
  const last = parts.at(-1)!;
  if (["||", ";", "\n"].includes(last.before) &&
      (last.words[0] === "true" || last.words[0] === ":" ||
       (last.words[0] === "exit" && last.words[1] === "0") ||
       (last.before === "||" && noEvidence(last.words)))) {
    return "forces a successful exit even if validation fails";
  }
  return undefined;
}

export function incompatibleCapability(id: string, command: string | undefined, adapter?: string): string | undefined {
  if (!command) return;
  if (["unit", "integration", "e2e", "reliability"].includes(id) &&
      adapter && ["dotnet-build", "typescript", "eslint", "dependency-cruiser", "npm-audit"].includes(adapter)) {
    return `static adapter "${adapter}" does not validate executed ${id} tests`;
  }
  const parts = shellParts(command);
  if (id === "lint" && adapter !== "warning-baseline" && (adapter === "dotnet-build" ||
      (parts.length === 1 && /^(?:dotnet (?:build|publish)|(?:npm|pnpm) run build)(?: |$)/.test(parts[0]!.words.join(" "))))) {
    return "a build alone is not independent lint evidence";
  }
  if (id === "security" && parts.length === 1 &&
      /^(?:python(?:3)? -m )?pip(?:3)? check$/.test(parts[0]!.words.join(" "))) {
    return "pip check validates dependency consistency, not vulnerabilities";
  }
}
