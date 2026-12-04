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
- `reporting.excerpt_chars` / `reporting.max_log_bytes` — evidence bounds
- `environment.requires` — tool constraints (`node20`, `node>=20`, `docker`, …)

## Command keys

`build`, `lint`, `typecheck`, `boundaries`, `unit`, `integration`, `e2e`, `contract`, `accessibility`, `visual`, `responsive`, `performance`, `security`, `reliability`

Prefer independent static commands over a single aggregate. `REPLACE_ME` yields `BLOCKED` for required checks.

An explicit command which only prints, inventories files or forces success is a configuration error, even if the check is optional. Leave a missing optional check unconfigured (`SKIPPED`); do not substitute `echo`, `true` or `git ls-files`. `git ls-files | xargs shellcheck` is different: ShellCheck actually examines the inputs. A build alone cannot be independent lint evidence. Different TRX output paths cannot turn identical test selections into separate suites. Keep `generic-command` for real custom validators; prove both a valid input and a deliberately invalid input rather than relying on command spelling.

For static profiles, `environment.not_applicable_reasons` maps check IDs or dimensions to explanations. Check IDs take precedence. When the map is declared, all N/A checks in scope must have a non-placeholder explanation. Each reason appears under `EQES_NOT_APPLICABLE_REASON` in JSON. A missing test for an applicable capability is not an N/A reason.

The distributed `runner/dist/semantic-files.js` command supports three offline checks: `json-schema-fixtures <draft-2020-12-schema> <fixture-dir>`, `compose-services <manifest-dir>` (service structure and local dependency references, not `docker compose up`), and `composite-actions <action-dir>` (metadata, input/output step references and Bash syntax, not an Actions run). Empty input sets fail. The runner sets `EQES_HOME` for configured commands when resolving from a workspace or installed distribution.

## Per-check quality overrides

```yaml
quality:
  functional: required
  typecheck: required
  boundaries: required
  e2e: not_applicable
  integration: optional
```

Keys may be dimension names or check ids.

## Scopes

| Scope | Typical checks |
|---|---|
| quick | lint, typecheck, boundaries, unit |
| feature | + build, integration, e2e, contract, a11y, visual, responsive, reliability |
| regression | feature set + performance/security as configured |
| release | full required matrix for the profile |

See `docs/profiles-and-scopes.md` and `docs/exit-codes-and-gates.md`.
