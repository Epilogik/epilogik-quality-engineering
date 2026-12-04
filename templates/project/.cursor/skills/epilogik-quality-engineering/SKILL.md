---
name: epilogik-quality-engineering
description: Run EQES for any Epilogik app, feature, API, or UI change. Use when asked to test, validate, regress, certify, or "Run EQES".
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
