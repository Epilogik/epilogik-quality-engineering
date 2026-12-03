import test from "node:test";
import assert from "node:assert/strict";
import { decideGate, exitCodeForGate, informationalScore } from "../dist/gates.js";

test("required failure fails gate", () => {
  assert.equal(decideGate([{ required: true, status: "FAIL" }]).gate, "FAIL");
});

test("required blocked cannot pass", () => {
  assert.equal(decideGate([{ required: true, status: "BLOCKED" }]).gate, "BLOCKED");
});

test("optional failure does not fail gate", () => {
  assert.equal(
    decideGate([
      { required: false, status: "FAIL" },
      { required: true, status: "PASS" }
    ]).gate,
    "PASS"
  );
});

test("all required pass passes gate", () => {
  assert.equal(
    decideGate([
      { required: true, status: "PASS" },
      { required: true, status: "PASS" }
    ]).gate,
    "PASS"
  );
});

test("skipped required is blocked", () => {
  assert.equal(decideGate([{ required: true, status: "SKIPPED" }]).gate, "BLOCKED");
});

test("observe mode exits 0 even on FAIL", () => {
  assert.equal(exitCodeForGate("FAIL", "observe"), 0);
  assert.equal(exitCodeForGate("PASS", "enforce"), 0);
  assert.equal(exitCodeForGate("FAIL", "enforce"), 1);
  assert.equal(exitCodeForGate("BLOCKED", "enforce"), 1);
});

test("informational score ignores non pass/fail", () => {
  assert.equal(
    informationalScore([
      { status: "PASS" },
      { status: "FAIL" },
      { status: "BLOCKED" }
    ]),
    50
  );
});
