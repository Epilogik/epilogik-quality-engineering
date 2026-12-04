# EQES for this repository

Pinned EQES version: see `eqes.version` in `epilogik-quality.yml` and `.eqes/pin.json`.

EQES runs on **Linux**. Windows/macOS launchers use Linux Docker; WSL2 is also supported. No GitHub Actions workflow is required.

## Local commands

```bash
node scripts/qe.mjs doctor
node scripts/qe.mjs test --scope quick
node scripts/qe.mjs test --scope feature --target "<feature>"
node scripts/qe.mjs test --scope regression
```

Match `qe-results/current.json`, `report.json` and `gate.env` by run ID; open `report.html` for the same result. Observe exit 0 does not mean PASS. A quick PASS is not regression certification.

## Cursor

Ask: "Run EQES", "Validate this feature against EQES", "Run regression tests before finishing".

## Upgrade

1. Update `eqes.version` in `epilogik-quality.yml`.
2. Point `EQES_HOME` at the matching central checkout or verified local distribution.
3. Run `node scripts/qe.mjs install` to sync the launcher. No runner copy is needed in this repository.
4. Re-run `doctor` and `test --scope quick`.
