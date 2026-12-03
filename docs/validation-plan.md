# Validation plan and evidence (0.2.0)

## Runner self-tests

```bash
cd runner && npm test
```

Result on 2026-12-03: **10/10 PASS** (gates, observe/enforce exit codes, YAML+schema load/reject).

## Negative controls

| Case | Expected | Observed |
|---|---|---|
| Invalid YAML/schema | exit 2 | exit 2 |
| Required command fails + enforce | gate FAIL, exit 1 | verified on epilogik-ui temp config |
| Required command missing + enforce | gate BLOCKED, exit 1 | verified |
| Observe + FAIL | gate FAIL, exit 0 | CRM quick pilot |

## Pilots

| App | doctor | quick | Notes |
|---|---|---|---|
| epilogik-ui | PASS | PASS | lint=typecheck, unit=vitest |
| epilogik-crm | PASS | FAIL (unit) | Baseline failure preserved; observe exit 0 |
| epilogik-web | PASS | not fully timed in this session | Config schema-valid |

## Idempotency

Re-running `qe sync` on epilogik-ui left Cursor files unchanged and only refreshed `.eqes/pin.json`.

## Still requiring external authorization / environment

- Publish EQES git remote and version tags
- `EQES_REPO` CI variable
- Full Docker/NuGet-authenticated suites on all .NET services
- Python toolchain for epilogik-ai on agents without Python
