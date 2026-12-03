# Validation plan and evidence (0.2.0)

## Runner self-tests

```bash
cd runner && npm test
```

Result: **10/10 PASS** (gates, observe/enforce exit codes, YAML+schema load/reject).

## Negative controls

| Case | Expected | Observed |
|---|---|---|
| Invalid YAML/schema | exit 2 | exit 2 |
| Required command fails + enforce | gate FAIL, exit 1 | verified |
| Required command missing + enforce | gate BLOCKED, exit 1 | verified |
| Observe + FAIL | gate FAIL, exit 0 | CRM quick pilot |

## Pilots

| App | doctor | quick | Notes |
|---|---|---|---|
| epilogik-ui | PASS | PASS | lint=typecheck, unit=vitest |
| epilogik-crm | PASS | FAIL (unit) | Baseline failure preserved; observe exit 0 |
| epilogik-web | PASS | config schema-valid | |

## Idempotency

Re-running `qe sync` leaves Cursor files unchanged when content matches.

## Environment notes

- Full Docker/NuGet-authenticated suites on all .NET services may still be blocked on agent machines.
- Python toolchain required for `epilogik-ai` where configured.
