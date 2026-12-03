---
name: epilogik-quality-engineering
description: Run EQES for any Epilogik app, feature, API, or UI change. Use when asked to test, validate, regress, certify, or "Run EQES".
---

# EQES (umbrella)

1. Prefer the **nested app repo** `epilogik-quality.yml` and `scripts/qe.mjs` for the deployable you are changing.
2. Resolve runner: `EQES_HOME`, workspace `epilogik-quality-engineering/`, or clone tag `v0.2.0` from https://github.com/Epilogik/epilogik-quality-engineering
3. Run `doctor` then the requested scope (`quick` / `feature` / `regression` / `release`) **locally** — not via GitHub Actions.
4. Inspect `qe-results/report.json`. Never claim PASS without execution evidence.
5. Observe mode may exit 0 while gate is FAIL/BLOCKED — report that honestly.
6. Deploy remains Homelab/Hostinger over SSH (`docs/architecture/delivery-homelab.md`).

```bash
export EQES_HOME=…/epilogik-quality-engineering
cd <app-repo>
node scripts/qe.mjs doctor
node scripts/qe.mjs test --scope quick
```
