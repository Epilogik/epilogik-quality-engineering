# Configuration reference

File: `epilogik-quality.yml` (JSON Schema: `schemas/epilogik-quality.schema.json`).

## Required fields

- `standard: EQES`
- `standard_version` — policy document version (e.g. `"1.0"`)
- `application.name`, `application.type`
- `commands` — map of check keys to shell commands
- `quality` — dimension/check mode: `required` | `optional` | `not_applicable`

## Recommended fields

- `eqes.version` — pinned runner/standard package version
- `gate_mode` — `observe` (default) or `enforce`
- `profile` — usually matches `application.type`
- `reporting.directory` — default `qe-results`
- `environment.requires` — human-readable prerequisites

## Command keys

`build`, `lint`, `unit`, `integration`, `e2e`, `contract`, `accessibility`, `visual`, `responsive`, `performance`, `security`, `reliability`

Use real repository scripts. `REPLACE_ME` yields `BLOCKED` for required checks.

## Per-check quality overrides

```yaml
quality:
  functional: required
  e2e: not_applicable
  integration: optional
```

Keys may be dimension names or check ids.

## Scopes

| Scope | Typical checks |
|---|---|
| quick | lint, unit |
| feature | + build, integration, e2e, contract, a11y, visual, responsive, reliability |
| regression | feature set + performance/security as configured |
| release | full required matrix |
