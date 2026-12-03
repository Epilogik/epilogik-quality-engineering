# Adoption guide

## Current state (0.2.0)

All discovered Epilogik application repositories in the workspace have been integrated with:

- pinned `epilogik-quality.yml`
- `scripts/qe.mjs`
- Cursor rule + skill
- observe-mode GitHub workflow
- `docs/eqes.md`

See `adoption/ADOPTION-REPORT.md` and umbrella `docs/adoption/repository-inventory.md`.

## Onboard a new application

1. Choose profile/type (`web-ui`, `api`, `library`, …).
2. Copy a nearest config from `adoption/configs/` or `templates/project/epilogik-quality.yml`.
3. Replace commands with that repo’s real scripts.
4. Mark unavailable dimensions/checks `not_applicable` or `optional` deliberately.
5. Run:

```bash
export EQES_HOME=/path/to/epilogik-quality-engineering
node "$EQES_HOME/scripts/adopt-project.mjs" --project /path/to/app --with-ci
node /path/to/app/scripts/qe.mjs doctor
node /path/to/app/scripts/qe.mjs test --scope quick
```

6. Keep `gate_mode: observe` until baselines are reviewed.
7. Only then consider `enforce` and branch protection (owner approval).

## Pilot order (executed)

1. Frontend/library: `epilogik-ui` — verified.
2. Backend/API: `epilogik-crm` — verified (unit baseline FAIL recorded).

## Rollout governance

- Standard owner: Epilogik Engineering.
- Project owner: each application tech lead.
- Gate semantic changes require VERSION bump + migration notes.
- Do not weaken existing CI gates to make EQES look green.
