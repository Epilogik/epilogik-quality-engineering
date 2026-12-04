# Adoption guide

## Current state (0.4.0; Linux execution)

Application repositories in the workspace are integrated with:

- pinned `epilogik-quality.yml`
- `scripts/qe.mjs`
- Cursor rule + skill
- `docs/eqes.md`

EQES runs **locally**. There is no GitHub Actions quality workflow.

See `adoption/ADOPTION-REPORT.md` and umbrella `docs/adoption/repository-inventory.md`.

## Onboard a new application

1. Choose profile/type (`web-ui`, `api`, `library`, …).
2. Copy a nearest config from `adoption/configs/` or `templates/project/epilogik-quality.yml`.
3. Replace commands with that repo’s real scripts.
4. Mark unavailable dimensions/checks `not_applicable` or `optional` deliberately.
5. Run:

```bash
export EQES_HOME=/path/to/epilogik-quality-engineering
node "$EQES_HOME/scripts/adopt-project.mjs" --project /path/to/app
node /path/to/app/scripts/qe.mjs doctor
node /path/to/app/scripts/qe.mjs test --scope quick
```

6. Keep `gate_mode: observe` until baselines are reviewed.
7. Only then consider `enforce` (owner approval). Deploy remains Homelab SSH — not GitHub Actions.

## Rollout governance

- Standard owner: Epilogik Engineering.
- Project owner: each application tech lead.
- Gate semantic changes require VERSION bump + migration notes.
- Do not weaken local quality expectations to make EQES look green.
