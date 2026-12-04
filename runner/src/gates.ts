import { EXIT, type CheckResult, type GateEvaluation, type GateMode } from "./types.js";

/**
 * Authoritative gate evaluation. All exit-code and report gate fields must derive from this.
 */
export function decideGate(checks: CheckResult[]): GateEvaluation {
  const required = checks.filter((c) => c.required);
  const optionalFailed = checks.filter((c) => !c.required && c.status === "FAIL").map((c) => c.id);

  const failed = required.filter((c) => c.status === "FAIL");
  if (failed.length) {
    return {
      gate: "FAIL",
      gatePassed: false,
      reason: `Required check(s) failed: ${failed.map((c) => c.id).join(", ")}`,
      requiredFailed: failed.map((c) => c.id),
      requiredBlocked: [],
      optionalFailed
    };
  }

  const blocked = required.filter((c) => c.status === "BLOCKED");
  if (blocked.length) {
    return {
      gate: "BLOCKED",
      gatePassed: false,
      reason: `Required check(s) blocked (missing dependency/result): ${blocked.map((c) => c.id).join(", ")}`,
      requiredFailed: [],
      requiredBlocked: blocked.map((c) => c.id),
      optionalFailed
    };
  }

  // Required SKIPPED / unknown → BLOCKED (never PASS)
  const incomplete = required.filter(
    (c) => c.status !== "PASS" && c.status !== "NOT_APPLICABLE"
  );
  if (incomplete.length) {
    return {
      gate: "BLOCKED",
      gatePassed: false,
      reason: `Required check(s) incomplete: ${incomplete.map((c) => `${c.id}=${c.status}`).join(", ")}`,
      requiredFailed: [],
      requiredBlocked: incomplete.map((c) => c.id),
      optionalFailed
    };
  }

  if (!checks.some((c) => c.status === "PASS")) {
    return {
      gate: "BLOCKED",
      gatePassed: false,
      reason: "No successful applicable validation in this scope; N/A, skipped and failed optional checks are not passing evidence.",
      requiredFailed: [], requiredBlocked: [], optionalFailed
    };
  }

  return {
    gate: "PASS",
    gatePassed: true,
    reason: "All required applicable checks passed.",
    requiredFailed: [],
    requiredBlocked: [],
    optionalFailed
  };
}

/**
 * Process exit-code contract:
 * - observe_compat: always 0 for a completed diagnostic run (gatePassed may still be false).
 * - enforce: 0 iff gatePassed; otherwise GATE_NOT_PASSED (1).
 *
 * Runner/config errors use EXIT.RUNNER_ERROR (2) outside this function.
 */
export function exitCodeForGate(gatePassed: boolean, mode: GateMode): number {
  if (mode === "observe") return EXIT.OK;
  return gatePassed ? EXIT.OK : EXIT.GATE_NOT_PASSED;
}

/** @deprecated Prefer exitCodeForGate(gatePassed, mode). Kept for transitional call sites. */
export function exitCodeForGateStatus(
  gate: "PASS" | "FAIL" | "BLOCKED",
  mode: GateMode
): number {
  return exitCodeForGate(gate === "PASS", mode);
}

/**
 * Informational score: percentage of PASS among checks that executed as PASS or FAIL.
 * Explicitly NOT a quality percentage for the product — only a check outcome ratio.
 */
export function informationalScore(checks: CheckResult[]): number | null {
  const scored = checks.filter((c) => c.status === "PASS" || c.status === "FAIL");
  if (!scored.length) return null;
  const pass = scored.filter((c) => c.status === "PASS").length;
  return Math.round((pass / scored.length) * 100);
}

export const SCORE_MEANING =
  "Informational ratio of PASS among executed PASS+FAIL checks only. Does not measure product quality and never overrides the gate.";
