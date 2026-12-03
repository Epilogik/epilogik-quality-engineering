# Epilogik Quality Engineering Standard (EQES)

Versioned, stack-agnostic quality engineering standard for Epilogik applications.
Central source of truth for policy, profiles, schemas, runner, Cursor integration, and adoption templates.

**Current version:** see `VERSION` (`0.2.0`).  
**Published:** https://github.com/Epilogik/epilogik-quality-engineering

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
3. Local `qe install` cache under `.eqes/runner/` (gitignored)
4. Git clone of a tagged release when needed for a clean machine

**Delivery is Homelab/Hostinger over SSH — not GitHub Actions.** EQES runs on developer machines and agents.

## Quick start (central)

Requirements: Node.js 20+.

```bash
cd runner
npm install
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
| `qe install --project …` | Sync + install local runner cache |
| `qe verify-pin` | Confirm pin matches installed/workspace version |
| `qe version` | Print runner version |

`--gate-mode observe|enforce` overrides config. Observe exits 0 for calibration; enforce returns nonzero on FAIL/BLOCKED.

## Status model

- `PASS` — executed and met criteria
- `FAIL` — executed and failed
- `BLOCKED` — required check could not run / missing result
- `NOT_APPLICABLE` — excluded by profile/config
- `SKIPPED` — optional and not configured

Missing required results are never `PASS`.

## Safety

- No production deploy or destructive data mutation
- Secrets redacted from reports
- Commands come only from repository config

## Documentation

- `docs/architecture.md` — system design
- `docs/installation.md` — install, pin, upgrade, rollback
- `docs/adoption.md` — onboarding
- `docs/configuration.md` — config reference
