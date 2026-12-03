import type { CheckResult, GateMode } from "./types.js";

export function decideGate(checks: CheckResult[]): {
  gate: "PASS" | "FAIL" | "BLOCKED";
  reason: string;
} {
  const required = checks.filter((c) => c.required);

  const failed = required.filter((c) => c.status === "FAIL");
  if (failed.length) {
    return {
      gate: "FAIL",
      reason: `Required check(s) failed: ${failed.map((c) => c.id).join(", ")}`
    };
  }

  const blocked = required.filter((c) => c.status === "BLOCKED");
  if (blocked.length) {
    return {
      gate: "BLOCKED",
      reason: `Required check(s) blocked (missing dependency/result): ${blocked.map((c) => c.id).join(", ")}`
    };
  }

  const incomplete = required.filter(
    (c) => c.status !== "PASS" && c.status !== "NOT_APPLICABLE"
  );
  if (incomplete.length) {
    return {
      gate: "BLOCKED",
      reason: `Required check(s) incomplete: ${incomplete.map((c) => `${c.id}=${c.status}`).join(", ")}`
    };
  }

  return {
    gate: "PASS",
    reason: "All required applicable checks passed."
  };
}

/** Observe mode never fails the process for gate status; enforce uses gate outcome. */
export function exitCodeForGate(gate: "PASS" | "FAIL" | "BLOCKED", mode: GateMode): number {
  if (mode === "observe") return 0;
  return gate === "PASS" ? 0 : 1;
}

export function informationalScore(checks: CheckResult[]): number | null {
  const scored = checks.filter((c) => c.status === "PASS" || c.status === "FAIL");
  if (!scored.length) return null;
  const pass = scored.filter((c) => c.status === "PASS").length;
  return Math.round((pass / scored.length) * 100);
}
