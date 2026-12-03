# EQES for this repository

Pinned EQES version: see `eqes.version` in `epilogik-quality.yml` and `.eqes/pin.json`.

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
2. Point `EQES_HOME` at the matching central checkout (or publish/tag the central repo).
3. Run `node "$EQES_HOME/runner/dist/index.js" install --project .`.
4. Re-run `doctor` and `test --scope quick`.
