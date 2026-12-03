# EQES adoption report (0.2.0)

Date: 2026-12-03  
Status: **Implemented and verified** for central runner + app wiring; **observe mode** everywhere.  
Delivery: **Homelab SSH** (GitHub Actions workflows removed from the suite).

## 1. Inventory

See umbrella `docs/adoption/repository-inventory.md` and staged configs under `adoption/configs/`.

## 2. Central EQES

- Runner 0.2.0: YAML (`yaml`), schema validation (Ajv 2020), gates, redaction, JSON/HTML reports
- Commands: `doctor`, `test`, `sync`, `install`, `verify-pin`, `version`
- Published source: https://github.com/Epilogik/epilogik-quality-engineering `@v0.2.0`
- Self-tests: 10/10 passing

## 3. Application integration

Each repo: `epilogik-quality.yml`, `scripts/qe.mjs`, `.eqes/pin.json`, Cursor rule+skill, `docs/eqes.md`, gitignore for caches.

Repeated `qe sync` is idempotent.

## 4. Execution evidence

| Check | Result |
|---|---|
| Runner unit tests | PASS (10) |
| Pilot `epilogik-ui` doctor / quick | PASS |
| Invalid config | exit 2 |
| Enforce + failing required | gate FAIL, exit 1 |
| Missing required command | gate BLOCKED, exit 1 |
| Pilot `epilogik-crm` quick | unit FAIL baseline (observe exit 0) |

## 5. Outstanding

| Item | Needs |
|---|---|
| Promote `gate_mode: enforce` | Tech-owner approval (local/agent gate) |
| CRM unit baseline failure | App fix |
| `epilogik-ai` on agents without Python | Install Python toolchain |
| Full regression suites | Docker/NuGet where required |

## 6. Developer usage

```bash
node scripts/qe.mjs doctor
node scripts/qe.mjs test --scope quick
```

Cursor: “Run EQES”, “Validate this feature against EQES”, “Run regression tests before finishing”.
