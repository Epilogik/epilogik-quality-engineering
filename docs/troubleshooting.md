# Troubleshooting

## `EQES runner not found`

Build the central runner, then set `EQES_HOME` or open the app inside the Epilogik-Repos workspace:

```bash
cd epilogik-quality-engineering/runner && npm install && npm run build
export EQES_HOME=…/epilogik-quality-engineering
```

Optional: `node "$EQES_HOME/runner/dist/index.js" install --project .`

## Configuration invalid / exit 2

- YAML must parse (no duplicate keys).
- `standard` must be `EQES`.
- `application.type` must be an allowed enum value.
- Read the Ajv path messages from stderr.

## Gate BLOCKED

A required command is missing, still `REPLACE_ME`, or failed to start. Configure a real command or mark the check `not_applicable` with justification.

## Gate FAIL under observe still exits 0

Expected during calibration. Use `--gate-mode enforce` (or set `gate_mode: enforce`) for nonzero exit.

## CI cannot find EQES

Set repository variable `EQES_REPO` to the published central git URL, or run from a checkout that includes `epilogik-quality-engineering`. Creating that remote/tags requires authorization.

## Sync conflicts

`qe sync` will not overwrite customized managed files. Inspect the listed paths; use `--force` only if you accept `.eqes-backup` copies.

## Secrets in reports

Reports redact common token patterns. Keep `reporting.include_environment_variables: false`. Never put secrets in command strings committed to `epilogik-quality.yml`.
