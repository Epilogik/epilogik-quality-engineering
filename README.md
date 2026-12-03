# Epilogik Quality Engineering Standard (EQES)

Versioned, stack-agnostic quality engineering standard for Epilogik applications.
Central source of truth for policy, profiles, schemas, runner, Cursor integration, and adoption templates.

**Current version:** see `VERSION` (`0.2.0`).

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
  .github/workflows/eqes.yml      # observe-mode CI (optional)
  docs/eqes.md
```

Applications **do not** vendor the full EQES tree. They pin a version and resolve the runner via:

1. `EQES_HOME`
2. Workspace sibling `epilogik-quality-engineering/`
3. Optional CI checkout from repository variable `EQES_REPO` at tag `v<version>`
4. Local `qe install` cache under `.eqes/runner/` (gitignored)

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
# prepare epilogik-quality.yml with real commands, then:
node "$EQES_HOME/scripts/adopt-project.mjs" --project /path/to/app --with-ci
# or copy a staged config from adoption/configs/, then:
node "$EQES_HOME/runner/dist/index.js" install --project /path/to/app
```

In the app:

```bash
node scripts/qe.mjs doctor
node scripts/qe.mjs test --scope quick
node scripts/qe.mjs test --scope feature --target "checkout"
node scripts/qe.mjs test --scope regression
```

## CLI

| Command | Purpose |
|---|---|
| `qe doctor` | Validate YAML + schema + required commands |
| `qe test --scope …` | Execute checks; write `qe-results/` |
| `qe sync --project …` | Idempotent Cursor/template sync (conflicts preserved) |
| `qe install --project …` | Sync + install local runner cache |
| `qe verify-pin` | Confirm pin matches installed/workspace version |
| `qe version` | Print runner version |

`--gate-mode observe|enforce` overrides config. Observe exits 0 for CI calibration; enforce returns nonzero on FAIL/BLOCKED.

## Status model

- `PASS` — executed and met criteria
- `FAIL` — executed and failed
- `BLOCKED` — required check could not run / missing result
- `NOT_APPLICABLE` — excluded by profile/config
- `SKIPPED` — optional and not configured

Missing required results are never `PASS`.

## Distribution / versioning

- Semantic version in `VERSION` and `runner/package.json`
- Apps set `eqes.version` (e.g. `"0.2.0"`)
- **Blocked without authorization:** publishing GitHub releases / creating `Epilogik/epilogik-quality-engineering` remote and tags
- Until published: use workspace path or `EQES_HOME`

## Safety

- No production deploy or destructive data mutation
- Secrets redacted from reports
- Commands come only from repository config
- Do not enable branch protection on EQES until `gate_mode: enforce` is approved

## Documentation

- `docs/architecture.md` — system design
- `docs/installation.md` — install, pin, upgrade, rollback
- `docs/adoption.md` — onboarding
- `docs/configuration.md` — config reference
- `adoption/repository-inventory.md` — ecosystem inventory (when generated under umbrella `docs/adoption/`)
