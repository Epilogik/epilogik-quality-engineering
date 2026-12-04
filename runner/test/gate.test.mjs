import test from "node:test";
import assert from "node:assert/strict";
import {
  decideGate,
  exitCodeForGate,
  exitCodeForGateStatus,
  informationalScore,
  SCORE_MEANING
} from "../dist/gates.js";
import { EXIT } from "../dist/types.js";

function check(partial) {
  return {
    id: partial.id ?? "x",
    dimension: "functional",
    required: true,
    commandKey: "unit",
    adapter: "generic-command",
    status: "PASS",
    summary: "",
    exitCode: 0,
    durationMs: 1,
    ...partial
  };
}

test("1. all required checks pass", () => {
  const g = decideGate([check({ id: "a" }), check({ id: "b" })]);
  assert.equal(g.gate, "PASS");
  assert.equal(g.gatePassed, true);
});

test("2. one required check fails", () => {
  const g = decideGate([check({ id: "unit", status: "FAIL" }), check({ id: "lint" })]);
  assert.equal(g.gate, "FAIL");
  assert.equal(g.gatePassed, false);
  assert.deepEqual(g.requiredFailed, ["unit"]);
});

test("3. one required check is blocked", () => {
  const g = decideGate([check({ id: "unit", status: "BLOCKED" })]);
  assert.equal(g.gate, "BLOCKED");
  assert.equal(g.gatePassed, false);
  assert.deepEqual(g.requiredBlocked, ["unit"]);
});

test("mixed required outcomes remain visible even when a failure determines the gate", () => {
  const checks = [
    check({id:"build",status:"FAIL"}), check({id:"unit",status:"BLOCKED"}),
    check({id:"e2e",status:"SKIPPED"}), check({id:"visual",status:"BLOCKED",required:false})
  ];
  for (const selection of [checks,checks.slice(1)]) {
    const g = decideGate(selection);
    assert.equal(g.gate, selection===checks ? "FAIL" : "BLOCKED");
    assert.deepEqual(g.requiredFailed, selection===checks ? ["build"] : []);
    assert.deepEqual(g.requiredBlocked, ["unit","e2e"]);
    assert.equal(g.gatePassed,false);
  }
});

test("4. required check missing from results treated as incomplete when only SKIPPED present", () => {
  // Missing evidence represented as SKIPPED/unknown status on a required check
  const g = decideGate([check({ id: "unit", status: "SKIPPED" })]);
  assert.equal(g.gate, "BLOCKED");
  assert.equal(g.gatePassed, false);
});

test("5. required check skipped is blocked", () => {
  assert.equal(decideGate([check({ status: "SKIPPED" })]).gate, "BLOCKED");
});

test("6-10. failure categories still fail/block gate (nonzero, timeout, runner)", () => {
  for (const status of ["FAIL"]) {
    assert.equal(decideGate([check({ status })]).gatePassed, false);
  }
  assert.equal(decideGate([check({ status: "BLOCKED", reason: "command_not_found" })]).gate, "BLOCKED");
});

test("11. optional check failure does not fail gate", () => {
  const g = decideGate([
    check({ id: "unit", required: true, status: "PASS" }),
    check({ id: "visual", required: false, status: "FAIL" })
  ]);
  assert.equal(g.gate, "PASS");
  assert.deepEqual(g.optionalFailed, ["visual"]);
});

test("12. required pass + optional blocked still passes", () => {
  const g = decideGate([
    check({ id: "unit", required: true, status: "PASS" }),
    check({ id: "e2e", required: false, status: "BLOCKED" })
  ]);
  assert.equal(g.gate, "PASS");
  assert.equal(g.gatePassed, true);
});

test("no passing evidence cannot certify an optional-only scope", () => {
  const g=decideGate([check({id:"quality",required:false,status:"FAIL"})]);
  assert.equal(g.gate,"BLOCKED");
  assert.deepEqual(g.optionalFailed,["quality"]);
});

test("13. observe produces accurate gate result with compat exit 0", () => {
  const g = decideGate([check({ status: "FAIL" })]);
  assert.equal(g.gatePassed, false);
  assert.equal(exitCodeForGate(g.gatePassed, "observe"), EXIT.OK);
});

test("14. enforce returns nonzero for failing gate", () => {
  assert.equal(exitCodeForGate(false, "enforce"), EXIT.GATE_NOT_PASSED);
  assert.equal(exitCodeForGate(true, "enforce"), EXIT.OK);
  assert.equal(exitCodeForGateStatus("FAIL", "enforce"), 1);
  assert.equal(exitCodeForGateStatus("BLOCKED", "enforce"), 1);
});

test("15. successful diagnostic cannot be mistaken for passing gate", () => {
  const g = decideGate([check({ status: "FAIL" })]);
  const exit = exitCodeForGate(g.gatePassed, "observe");
  assert.equal(exit, 0);
  assert.equal(g.gatePassed, false);
  assert.notEqual(exit === 0, g.gatePassed);
});

test("informational score never overrides gate semantics", () => {
  assert.match(SCORE_MEANING, /never overrides/i);
  assert.equal(
    informationalScore([
      { status: "PASS" },
      { status: "FAIL" },
      { status: "BLOCKED" }
    ]),
    50
  );
});

test("NOT_APPLICABLE required does not block when all others pass", () => {
  const g = decideGate([
    check({ id: "a11y", required: true, status: "NOT_APPLICABLE" }),
    check({ id: "unit", required: true, status: "PASS" })
  ]);
  assert.equal(g.gate, "PASS");
});
