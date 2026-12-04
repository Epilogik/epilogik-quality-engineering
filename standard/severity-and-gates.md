# Severity and Quality Gate Policy

Normative process/exit semantics for the runner: `docs/exit-codes-and-gates.md` (runner 0.3.0+, report schema 1.1.0).

## Default rules

1. Required check exits non-zero -> `FAIL`.
2. Required command missing, start failure, or environment unavailable -> `BLOCKED`.
3. Explicitly irrelevant check with rationale -> `NOT_APPLICABLE`.
4. Optional check not run -> `SKIPPED`.
5. A report with any required `BLOCKED` / incomplete required check cannot be `PASS`.
6. Any unresolved S0/S1 finding fails the gate.
7. Quality score cannot override the gate (`score` is informational only).
8. Test execution does not authorize deployment or production mutation.
9. In `observe` mode, process exit 0 means diagnostic completion — not gate success. Use `gatePassed` / `gate.env` / `--require-gate-pass`.
10. In `enforce` mode, required `FAIL` or blocking `BLOCKED` yields nonzero exit.

## Baseline policy

- Store screenshot baselines in the application's version control or approved visual testing service.
- Never update a baseline automatically during ordinary test execution.
- Baseline updates require a separate reviewed change and rationale.
- Existing issues must be represented as explicit debt, not filtered out silently.

## Exceptions

Each exception must specify:
- check ID
- scope
- owner
- reason
- approved by
- expiry date

Missing or expired fields invalidate the exception.
