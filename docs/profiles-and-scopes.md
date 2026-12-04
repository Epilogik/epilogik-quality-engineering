# Profiles and scopes

## Scopes (what runs)

| Scope | Included check IDs |
|---|---|
| `quick` | `lint`, `typecheck`, `boundaries`, `unit` |
| `feature` | quick + `build`, `integration`, `e2e`, `contract`, `accessibility`, `visual`, `responsive`, `reliability` |
| `regression` | feature + `performance`, `security` |
| `release` | same matrix as regression; requiredness still comes from profile/config |

A `quick` run is **not** full certification. Reports include an explicit limitation stating only listed checks ran.

## Profiles (requiredness)

Profiles default from `application.type` (`PROFILE_QUALITY` in `runner/src/checks.ts`). Per-check or per-dimension keys in `quality:` override defaults.

| Profile | Functional (lint/unit/…) | typecheck / boundaries | Notes |
|---|---|---|---|
| `full-stack` / `web-ui` | required | optional by default | Configure real commands; promote typecheck/boundaries when available |
| `api` / `backend` / `worker` | required | typecheck N/A; boundaries optional | a11y/visual/responsive N/A |
| `library` | required | optional | |
| `contracts` / `infra` / `workflows` | mostly optional | N/A | |

Checks intentionally omitted for a scope are absent from the report's executed set — they are not implied `PASS`.

## Prerequisites

`environment.requires` entries are evaluated before dependent checks when declared.

| Declaration | Meaning |
|---|---|
| `node20` / `node22` | Node **major ≥ N** (forward-compatible; not an exact pin) |
| `node>=20` | Same minimum-major interpretation |
| `docker`, `dotnet`, `python`, `playwright-chromium` | Presence |

Unrecognized declarations are `SKIPPED` (not validated), not silent PASS.

Failed prerequisites that match a check's `requiresTools` block that check (`BLOCKED` if required).

## Aggregated vs decomposed static checks

Prefer separate commands:

```yaml
commands:
  lint: npm run lint
  typecheck: npm run typecheck
  boundaries: npm run check:boundaries
```

Projects may still point `lint` at an aggregate like `npm run gate:static` for compatibility; that yields **one** EQES check status for the whole aggregate. Decomposed keys report independently.
