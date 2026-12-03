# EQES for this repository

Pinned EQES version: see `eqes.version` in `epilogik-quality.yml` and `.eqes/pin.json`.

EQES runs **locally** (developer / Cursor agent). Epilogik does not use GitHub Actions for quality or deploy.

## Local commands

```bash
node scripts/qe.mjs doctor
node scripts/qe.mjs test --scope quick
node scripts/qe.mjs test --scope feature --target "<feature>"
node scripts/qe.mjs test --scope regression
```

Reports: `qe-results/report.json` and `qe-results/report.html`.

## Cursor

Ask: "Run EQES", "Validate this feature against EQES", "Run regression tests before finishing".

## Upgrade

1. Update `eqes.version` in `epilogik-quality.yml`.
2. Point `EQES_HOME` at the matching central checkout (or clone tag from https://github.com/Epilogik/epilogik-quality-engineering).
3. Run `node "$EQES_HOME/runner/dist/index.js" install --project .`.
4. Re-run `doctor` and `test --scope quick`.
