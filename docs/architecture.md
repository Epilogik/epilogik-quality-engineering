# EQES architecture

## Principles

1. **Central SoT** — normative standard, schemas, runner, profiles, and templates live in `epilogik-quality-engineering`.
2. **Thin app integration** — each application keeps config, Cursor rules/skills, launcher, pin, and optional observe-mode workflow.
3. **Pinned versions** — apps declare `eqes.version`; upgrades are explicit.
4. **Honest gates** — missing required results are `BLOCKED`, never `PASS`.
5. **Observe then enforce** — calibration uses non-blocking exit codes; merge blocking requires owner approval.

## Runtime flow

```text
Developer / CI / Cursor
        │
        ▼
 scripts/qe.mjs  ──resolve──►  EQES_HOME | workspace sibling | .eqes/runner
        │
        ▼
 qe doctor | qe test
        │
        ├─ YAML parse (yaml)
        ├─ JSON Schema validate (Ajv 2020)
        ├─ Adapter execution (configured commands)
        ├─ Gate decision (PASS|FAIL|BLOCKED)
        └─ qe-results/report.json + report.html
```

## Adapters

Adapters normalize tool-specific checks into EQES statuses. Current operational adapters execute **project-configured commands** and map exit codes. Named adapters (`playwright`, `axe-core`, `lighthouse`, `dotnet`) document prerequisites and never invent success without execution.

## Reports

Machine-readable JSON is validated against `schemas/report.schema.json`. HTML is human-readable. Secrets matching common patterns are redacted.
