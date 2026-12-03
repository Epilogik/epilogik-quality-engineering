---
name: epilogik-quality-engineering
description: Run the Epilogik Quality Engineering Standard for any application, feature, screen, component, API, worker, or user journey. Use whenever asked to test, validate, audit, regress, or certify software, or when the user says Run EQES / Validate this feature against EQES / Run regression tests.
---

# EQES execution workflow

## Resolve the runner (in order)

1. Project launcher: `node scripts/qe.mjs <args>` if present.
2. Installed pin: `node .eqes/runner/dist/index.js <args>`.
3. Workspace central: `$EQES_HOME/runner/dist/index.js` or sibling `epilogik-quality-engineering/runner/dist/index.js`.

Never invent a parallel ad-hoc test process that claims to be EQES.

## Commands

```bash
node scripts/qe.mjs doctor
node scripts/qe.mjs test --scope quick
node scripts/qe.mjs test --scope feature --target "<feature>"
node scripts/qe.mjs test --scope regression
node scripts/qe.mjs test --scope release --gate-mode enforce
```

## Workflow

1. Resolve scope from the user request:
   - `quick`: fast checks for the current change.
   - `feature`: changed feature plus impacted dependencies and journeys.
   - `regression`: configured application regression suite.
   - `release`: all required release gates.
2. Read `epilogik-quality.yml` and `.eqes/pin.json`.
3. Run `doctor` first if configuration/runner readiness is unknown.
4. Run the pinned EQES CLI for the requested scope.
5. Inspect `qe-results/report.json` and `report.html`; identify failures and blocked checks.
6. If the user authorized fixes, fix the defect, rerun the failed check, then run impacted regression checks.
7. Return a concise summary: scope, gate, gate mode, checks executed, failures, blocked checks, evidence locations, residual risks.

## Natural-language mapping

| User asks | Scope |
|---|---|
| Run EQES / quick checks | `quick` |
| Validate this feature against EQES | `feature` (+ `--target`) |
| Run regression tests before finishing | `regression` |
| Validate the UI quality | `feature` or `regression` focusing a11y/visual/responsive |
| Validate the API and contracts | `feature`/`regression` with contract checks |
| Fix the failures and run the checks again | fix → rerun failed → rerun impacted regression |

## Never

- Fabricate a test result or claim a check ran when only planned.
- Silently skip a required check.
- Call blocked checks passed.
- Auto-approve screenshot baselines.
- Deploy or mutate production as part of testing.
- Declare certification when `gate` is FAIL or BLOCKED, or when `gate_mode=observe` still has failing required checks.
