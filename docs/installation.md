# Installation, pinning, upgrade, rollback

EQES is executed **locally** (developer PC or agent). Epilogik does not run EQES via GitHub Actions.

## Developer machine (workspace)

```bash
cd epilogik-quality-engineering/runner
npm install && npm run build
export EQES_HOME="$(pwd)/.."   # Windows: $env:EQES_HOME = "…\epilogik-quality-engineering"
```

In an application:

```bash
node "$EQES_HOME/runner/dist/index.js" sync --project .
node "$EQES_HOME/runner/dist/index.js" install --project .   # optional local cache
node scripts/qe.mjs doctor
node scripts/qe.mjs test --scope quick
```

## Version pin

In `epilogik-quality.yml`:

```yaml
eqes:
  version: "0.2.0"
  source: "https://github.com/Epilogik/epilogik-quality-engineering"
```

`.eqes/pin.json` records the last synced version.

## Clean machine without the umbrella

```bash
git clone --depth 1 --branch v0.2.0 https://github.com/Epilogik/epilogik-quality-engineering.git
export EQES_HOME="$PWD/epilogik-quality-engineering"
cd "$EQES_HOME/runner" && npm install && npm run build
```

## Upgrade

1. Land the new EQES version in the central repo (`VERSION`) and tag it.
2. Update `eqes.version` in the application.
3. Point `EQES_HOME` at that version; run `sync` / `install`.
4. Run `doctor` and `test --scope quick`.
5. Review report diffs before promoting `gate_mode: enforce`.

## Rollback

1. Set `eqes.version` back to the previous pin.
2. Check out / point `EQES_HOME` at that tag.
3. Re-run `install` and `doctor`.

## Published source (0.2.0)

- Repo: https://github.com/Epilogik/epilogik-quality-engineering
- Tag: `v0.2.0`
