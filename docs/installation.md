# Installation, pinning, upgrade, rollback

## Developer machine (workspace)

```bash
cd epilogik-quality-engineering/runner
npm install && npm run build
export EQES_HOME="$(pwd)/.."   # or Windows: $env:EQES_HOME = "…\epilogik-quality-engineering"
```

In an application:

```bash
node "$EQES_HOME/runner/dist/index.js" sync --project .
node "$EQES_HOME/runner/dist/index.js" install --project .   # optional local cache
node scripts/qe.mjs doctor
```

## Version pin

In `epilogik-quality.yml`:

```yaml
eqes:
  version: "0.2.0"
  source: workspace   # until a published git remote exists
```

`.eqes/pin.json` records the last synced version.

## CI

1. Set repository variable `EQES_REPO` to the central EQES git URL (requires creating/publishing that remote).
2. Workflow checks out tag `v<pin>` when available.
3. Runs `qe test --gate-mode observe` until calibration is complete.

Without `EQES_REPO`, CI cannot resolve EQES unless a workspace monorepo checkout includes the central tree.

## Upgrade

1. Land the new EQES version in the central repo (`VERSION`).
2. Update `eqes.version` in the application.
3. Re-run `sync` / `install`.
4. Run `doctor` and `test --scope quick`.
5. Review report diffs before promoting `gate_mode: enforce`.

## Rollback

1. Set `eqes.version` back to the previous pin.
2. Check out / point `EQES_HOME` at that version.
3. Re-run `install` and `doctor`.

## Authorization blockers

- Creating `github.com/Epilogik/epilogik-quality-engineering` (or equivalent) remote
- Publishing release tags / packages
- Setting org-level `EQES_REPO` variables and branch protection
