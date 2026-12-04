# Epilogik Quality Engineering Standard (EQES)

Versioned, stack-agnostic quality engineering standard for Epilogik applications.
Central source of truth for policy, profiles, schemas, runner, Cursor integration, and adoption templates.

- **Current version:** see `VERSION` (`0.4.0`).
- **Report schema:** `1.2.0`.
- **Upstream repository:** https://github.com/Epilogik/epilogik-quality-engineering. A local candidate is not a published release.

## Architecture

```text
epilogik-quality-engineering/     # central SoT (this repo)
  standard/                       # normative policy
  runner/                         # Node.js CLI (qe)
  schemas/                        # config + report JSON Schema
  profiles/                       # default matrices
  templates/project/              # files synced into apps
  scripts/adopt-project.mjs       # idempotent onboarding
  docs/                           # operator docs

application-repo/
  epilogik-quality.yml            # pinned version + real commands
  scripts/qe.mjs                  # launcher (no absolute machine paths)
  .eqes/pin.json                  # sync pin
  .cursor/rules|skills/...        # Cursor integration
  docs/eqes.md
```

Applications **do not** vendor the full EQES tree. They pin a version and resolve the runner via:

1. `EQES_HOME`
2. Workspace sibling `epilogik-quality-engineering/`
3. A verified local central distribution, selected with `EQES_HOME`. `qe install` syncs the launcher; it does not copy the runner into consumers.

**Delivery is Homelab/Hostinger over SSH — not GitHub Actions.** EQES runs on developer machines and agents.

## Quick start (central)

Use Linux, WSL2 or the Linux toolchain container. Native Windows/macOS Node is a host launcher only.

```bash
cd runner
npm ci
npm run build
npm test
node dist/index.js doctor --config ../templates/project/epilogik-quality.yml
```

## Integrate an application

```bash
export EQES_HOME=/path/to/epilogik-quality-engineering
node "$EQES_HOME/scripts/adopt-project.mjs" --project /path/to/app
node /path/to/app/scripts/qe.mjs doctor
node /path/to/app/scripts/qe.mjs test --scope quick
```

## CLI

| Command | Purpose |
|---|---|
| `qe doctor` | Validate YAML + schema + required commands |
| `qe test --scope …` | Execute checks; write `qe-results/` |
| `qe sync --project …` | Idempotent Cursor/template sync |
| `qe install --project …` | Sync consumer launcher + reference the central runner |
| `qe verify-pin` | Confirm pin matches installed/workspace version |
| `qe version` | Print runner version |

`--gate-mode observe|enforce` overrides config. `--require-gate-pass` forces nonzero exit when the gate did not pass (even under observe).

Observe (`observe_compat`) exits 0 for diagnostic completion; **read `gatePassed` / `qe-results/gate.env`**, not the process exit code, for gate success. Enforce returns exit 1 on FAIL/BLOCKED.

## Status model

- `PASS` — executed and met criteria
- `FAIL` — executed and failed
- `BLOCKED` — required check could not run / missing result
- `NOT_APPLICABLE` — excluded by profile/config
- `SKIPPED` — optional and not configured

Missing required results are never `PASS`. Decomposed static checks: `lint`, `typecheck`, `boundaries`.

## Safety

- No production deploy or destructive data mutation
- Secrets redacted from reports; HTML escapes log content
- Commands come only from repository config
- Full check logs under `qe-results/logs/<runId>/`

## Documentation

- `docs/architecture.md` — system design
- `docs/exit-codes-and-gates.md` — gate + exit contract
- `docs/profiles-and-scopes.md` — profiles, scopes, prerequisites
- `docs/artifacts-and-security.md` — logs, retention, security
- `docs/installation.md` — install, pin, upgrade, rollback
- `docs/adoption.md` — onboarding
- `docs/configuration.md` — config reference
- `docs/HARDENING-0.3.0.md` — 0.3.0 hardening evidence
- [Local release certification](docs/certification/0.4.0-closure/08-final-acceptance-report.md) — current verdicts and scope
- [Release readiness](docs/certification/0.4.0-closure/09-release-readiness.md) — authorization and limitations
- `docs/00-workspace-quality-inventory.md` — workspace inventory
