# Execution levels ↔ EQES scopes

| Initiative level | EQES scope | Browser content |
|---|---|---|
| quick | `quick` | No Playwright (lint/typecheck/unit/boundaries) |
| regression (hermetic) | `feature` on `epilogik-quality.yml` **or** `feature` on `epilogik-quality.playwright.yml` | Hermetic e2e + a11y + visual + responsive + reliability |
| comprehensive | `regression` / `release` + optional Homelab/cross-browser env | Hermetic + security/perf commands + Homelab when env present |

## Gate semantics (unchanged 0.4.0)

- Missing browser / missing JSON / missing backend for a required check → **BLOCKED** or **FAIL**, never PASS.
- Flaky (failed then passed on retry) remains visible in Playwright JSON; see flaky policy proposal before changing enforcement.
- `gate_mode: observe` may exit 0 with failing gate — completion requires `gatePassed=true`.

## Commands (epilogik-web)

```bash
export EQES_HOME=…/epilogik-quality-engineering
cd products/web/epilogik-web

# Doctor
node scripts/qe.mjs doctor

# Playwright-focused remediation loop
EQES_NPM_CI=1 node "$EQES_HOME/scripts/host-qe.mjs" --project . test --scope feature --config epilogik-quality.playwright.yml

# Full-stack feature (includes static/unit + Playwright)
EQES_NPM_CI=1 node scripts/qe.mjs test --scope feature

# Cross-browser critical (opt-in)
EQES_E2E_CROSS_BROWSER=1 EQES_NPM_CI=1 node "$EQES_HOME/scripts/host-qe.mjs" --project . test --scope feature --config epilogik-quality.playwright.yml
```
