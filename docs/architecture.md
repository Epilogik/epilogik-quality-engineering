# EQES architecture

## Principles

1. **Central SoT** — normative standard, schemas, runner, profiles, and templates live in `epilogik-quality-engineering`.
2. **Thin app integration** — each application keeps config, Cursor rules/skills, launcher, pin, and local docs.
3. **Pinned versions** — apps declare `eqes.version`; upgrades are explicit.
4. **Honest gates** — missing required results are `BLOCKED`, never `PASS`.
5. **Observe then enforce** — calibration uses observe_compat exit 0; enforce / `--require-gate-pass` for local gates. Delivery remains Homelab SSH, not GitHub Actions.
6. **Linux execution** — developer and agent hosts run EQES inside Linux; Windows/macOS delegate to Docker or WSL2.

## Runtime flow

```text
Developer / Cursor agent
        │
        ▼
 scripts/qe.mjs  ──resolve──►  central EQES_HOME | workspace sibling
        │
        ▼
 qe doctor | qe test
        │
        ├─ YAML parse (yaml) + JSON Schema (Ajv 2020)
        ├─ Prerequisite evaluation (profile-aware declarations)
        ├─ Stable-order check loop (lint / typecheck / boundaries / unit / …)
        ├─ Adapters → process runner (full log spill + bounded excerpt)
        ├─ decideGate → gate, gatePassed, processExitCode
        └─ qe-results/report.json + report.html + gate.env + logs/<runId>/
```

## Gate contract

See `docs/exit-codes-and-gates.md`. Report fields `gatePassed` and `processExitPolicy` distinguish diagnostic completion from quality-gate success.

## Adapters

Adapters normalize tool-specific checks into EQES statuses. Operational adapters execute **project-configured commands** and map exit codes / timeouts / start errors. Named adapters (`playwright`, `axe-core`, `lighthouse`, `dotnet`) document prerequisites and never invent success without execution.

## Reports

- Schema version: `schemaVersion` on the report (1.2.0 for runner 0.4.0).
- JSON validated against `schemas/report.schema.json`.
- HTML generated from the same in-memory `RunReport`.
- Secrets matching common patterns are redacted; log text is HTML-escaped.

## Profiles and scopes

See `docs/profiles-and-scopes.md`.

## Self-certification

`cd runner && npm test` runs gate, prerequisite, diagnostics, config, and end-to-end certification fixtures (including an intentional exit-mapper mutation check).
