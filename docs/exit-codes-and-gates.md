# Exit codes, gate evaluation, and observe vs enforce

**Runner:** 0.4.0 · **Report schema:** 1.2.0 · **Execution OS:** Linux

## Authoritative evaluation

All gate and exit decisions derive from `decideGate(checks)` in `runner/src/gates.ts`.

| Gate | Meaning |
|---|---|
| `PASS` | Every required applicable check passed, and at least one check supplied passing evidence. |
| `FAIL` | At least one required check has status `FAIL`. |
| `BLOCKED` | No required check failed, but a required check is blocked or incomplete, or no check provided passing evidence. |

`gatePassed` is `true` only when `gate === "PASS"`.

Optional-check failures are recorded in `summary.optionalFailed` and do not fail the gate.

A required failure takes precedence over a blocked dependency for the gate and exit code. The report still lists **both** `summary.requiredFailed` and `summary.requiredBlocked`; a required check skipped as incomplete also appears in the second list. The numeric status counts and per-check rows retain their literal status.

A required check that is missing, skipped, times out, crashes, or cannot start **never** becomes `PASS`.

## Process exit codes

| Code | Constant | When |
|---|---|---|
| 0 | `EXIT.OK` | Observe: diagnostic completed. Enforce: `gatePassed`. |
| 1 | `EXIT.GATE_NOT_PASSED` | Enforce (or `--require-gate-pass`): gate did not pass. |
| 2 | `EXIT.RUNNER_ERROR` | Config/schema/runner error. |
| 3 | `EXIT.SYNC_CONFLICT` | Sync conflicts (local files preserved). |
| 4 | Unsupported runtime | The native runner rejected a non-Linux OS before executing a check. |

### observe (`processExitPolicy: observe_compat`)

- Report always contains the real `gate` / `gatePassed`.
- Process exit code is **0** when the diagnostic run completes, even if `gatePassed` is false.
- Machine consumers **must not** treat exit 0 as gate success.
- Use `report.gatePassed`, `qe-results/gate.env` (`EQES_GATE_PASSED`), or CLI `--require-gate-pass`.

### enforce (`processExitPolicy: enforce`)

- Exit 0 only when `gatePassed`.
- Required `FAIL` or blocking `BLOCKED` → exit 1.

### `--require-gate-pass`

Forces exit 1 when `!gatePassed`, even under observe. Preferred for local scripts that need a machine gate without changing project `gate_mode`.

## Informational score

`score` is the percentage of `PASS` among checks that finished as `PASS` or `FAIL`. It is **not** product quality and never overrides the gate. See `scoreMeaning` on every report.

## Certification

Runner self-tests live under `runner/test/` (`gate.test.mjs`, `certification.test.mjs`, …). Run:

```bash
cd runner && npm test
```
