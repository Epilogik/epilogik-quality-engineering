# EQES adoption report (0.2.0)

Date: 2026-12-03  
Status: **Implemented and verified** for central runner + app wiring; **observe mode** everywhere; remote publish **blocked** pending authorization.

## 1. Inventory

See `docs/adoption/repository-inventory.md` (umbrella) and staged configs under `adoption/configs/`.

17 application/platform repos integrated + central EQES tree.

## 2. Central EQES (changed/added)

- Runner 0.2.0: YAML (`yaml`), schema validation (Ajv 2020), gates, redaction, JSON/HTML reports
- Commands: `doctor`, `test`, `sync`, `install`, `verify-pin`, `version`
- Adapters: `generic-command`, `playwright`, `axe-core`, `lighthouse`, `dotnet` (execute real project commands)
- Distribution: pin via `eqes.version` + `scripts/qe.mjs` resolver (`EQES_HOME` / workspace sibling / `.eqes` cache)
- Docs: README, architecture, installation, configuration, adapters
- Self-tests: `runner` — 10/10 passing

## 3. Application integration

Each repo: `epilogik-quality.yml`, `scripts/qe.mjs`, `.eqes/pin.json`, Cursor rule+skill, `docs/eqes.md`, observe workflow `eqes.yml`, gitignore for caches.

Repeated `qe sync` is idempotent (unchanged files skipped; conflicts preserved).

## 4. Execution evidence

| Check | Result |
|---|---|
| Runner unit tests | PASS (10) |
| Pilot `epilogik-ui` doctor | PASS |
| Pilot `epilogik-ui` quick | PASS (lint+unit) |
| Invalid config | exit 2 |
| Enforce + failing required | gate FAIL, exit 1 |
| Missing required command | gate BLOCKED, exit 1 |
| Pilot `epilogik-crm` doctor | PASS |
| Pilot `epilogik-crm` quick | gate FAIL (unit); observe exit 0 — **baseline failure recorded, not hidden** |
| Idempotent sync | PASS |

Evidence logs: `adoption/evidence/` (local).

## 5. Outstanding blockers

| Item | Needs |
|---|---|
| Publish `Epilogik/epilogik-quality-engineering` remote + `v0.2.0` tags | Authorization |
| Set `EQES_REPO` on app repos for CI checkout | Authorization / org vars |
| Promote `gate_mode: enforce` + branch protection | Tech-owner approval after calibration |
| CRM unit baseline failure | App fix (NuGet/shared-dotnet/test), not EQES defect |
| `epilogik-ai` on this agent | Python not on PATH |
| Full regression/release suites on all apps | Time + Docker/NuGet credentials |

## 6. Developer usage

```bash
# from any integrated app
node scripts/qe.mjs doctor
node scripts/qe.mjs test --scope quick
node scripts/qe.mjs test --scope feature --target "<name>"
node scripts/qe.mjs test --scope regression
```

Cursor: “Run EQES”, “Validate this feature against EQES”, “Run regression tests before finishing”.

Reports: `qe-results/report.json`, `qe-results/report.html`.
