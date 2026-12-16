---
name: epilogik-quality-engineering
description: Run EQES for any Epilogik app, feature, API, or UI change. Use when asked to test, validate, regress, certify, or "Run EQES". Includes Playwright E2E remediation loops.
---

# EQES (umbrella) — 0.4.0 Linux-only execution

1. Prefer the **nested app repo** `epilogik-quality.yml` and `scripts/qe.mjs`.
2. Resolve central EQES via `EQES_HOME` or workspace `epilogik-quality-engineering/` (local **0.4.0**).
3. **Execution OS is Linux only.** Host Windows/macOS must use `scripts/host-qe.mjs` (Docker Linux) or WSL2. Never run native quality checks through Windows/macOS Node as the EQES runtime.
4. Flow: `doctor` → scoped `test` → read `qe-results/report.json` **and** `qe-results/gate.env`.
5. Observe mode may exit **0** while the gate is FAIL/BLOCKED. Completion requires `gatePassed=true`.
6. A `quick` PASS is not full application certification.
7. For an isolated application change, implement it, run targeted checks and its required EQES scope, inspect structured evidence, fix introduced defects and rerun affected checks. Report the actual application gate and scope. Broaden validation for central runner, shared library/contract/infrastructure or multi-product changes; do not routinely run the whole suite.
8. Deployment needs its own authorization; a gate PASS does not authorize it. Do not wait on GitHub Actions.

```bash
export EQES_HOME=…/epilogik-quality-engineering
cd <app-repo>
# Preferred: project launcher (auto-selects Linux container on Windows/macOS hosts)
node scripts/qe.mjs doctor
node scripts/qe.mjs test --scope quick
# Or explicit host launcher:
node "$EQES_HOME/scripts/host-qe.mjs" --project . test --scope regression
```

See `epilogik-quality-engineering/docs/linux-execution.md`.
Playwright pack: `epilogik-quality-engineering/docs/playwright-e2e/`.

## Playwright / browser E2E remediation (natural language)

When the user asks to run Playwright through EQES, certify UI E2E, or remediate browser failures:

1. **Reuse** the native `playwright` adapter (`qe-results/playwright.json`). Do not create another EQES runner or EQES 0.5.0.
2. Prefer the consumer repo that owns the UI (e.g. `epilogik-web`): hermetic cmds `npm run test:e2e:eqes*` or focused config `epilogik-quality.playwright.yml`.
3. On Windows/macOS: `EQES_NPM_CI=1 node "$EQES_HOME/scripts/host-qe.mjs" --project <web> test --scope feature --config epilogik-quality.playwright.yml`.
4. Ensure browsers via consumer `scripts/eqes-ensure-playwright.mjs` (not by baking into the certified image).
5. Autonomous loop: classify failure (product vs test vs env vs EQES platform) → fix properly → add/adjust regression → re-run affected checks → update `docs/playwright-e2e/07-defect-remediation-register.md`.
6. Never weaken assertions, hide failures, commit secrets/`storageState`, or present mocked public-site tests as real-backend E2E.
7. Homelab AuthZ needs `EPILOGIK_E2E_HOMELAB=1` + real OTP; do not deploy apps to Homelab from this loop.
8. Cross-browser: opt-in `EQES_E2E_CROSS_BROWSER=1`. Emulation ≠ physical device / full WCAG certification.
9. Report actual counts: unique journeys, unique tests, browser-specific executions, passed/failed/skipped/flaky, and `gatePassed`.
