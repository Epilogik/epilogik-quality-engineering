# Playwright capability inventory (EQES 0.4.0)

## Certified platform (do not duplicate)

| Capability | Location | Behavior |
|---|---|---|
| Structured Playwright adapter | `runner/src/adapters/playwright-structured.ts` | Runs project `commands.e2e`; requires fresh JSON |
| JSON parser | `runner/src/evidence/playwright-json.ts` | Counts passed/failed/skipped/flaky; flaky after retry remains visible |
| Prerequisite probe | `runner/src/prerequisites.ts` | `playwright-chromium` → Chromium executable must be X_OK |
| Default check | `runner/src/checks.ts` `e2e` | Scopes: feature, regression, release; adapter `playwright` |
| axe-core named wrapper | `adapters` `axe-core` | Exit-code wrapper; prefer `adapter: playwright` when axe runs under Playwright |
| Linux execution | `scripts/host-qe.mjs` + `docker/Dockerfile` | Browsers **not** baked into image |

Artifact keys the adapter accepts (first current match wins):

1. `qe-results/playwright.json`
2. `test-results/results.json`
3. `playwright-report/results.json`

Missing JSON with required check → **BLOCKED** (not PASS).  
Zero completed tests (all skipped / empty) → **FAIL**.  
Browser missing messages → **BLOCKED** / **SKIPPED** by requiredness.

## Consumer capabilities (epilogik-web)

| Area | Status | Notes |
|---|---|---|
| Hermetic local smoke | Implemented | account/schedule/crm smoke, messages catalog, shell visual, EQES reliability |
| Homelab authenticated E2E | Existing (~88 specs / ~420 tests) | Gated `EPILOGIK_E2E_HOMELAB=1`; real Identity OTP |
| Public site mocked E2E | Existing | `playwright.public.config.ts` — **not** real-backend E2E |
| axe a11y (authenticated) | Existing | Homelab-gated product suites |
| axe a11y (hermetic) | Added | `eqes-local-a11y.spec.ts` signed-out surfaces |
| Visual baselines | Existing | Design-freeze + P01 shell; reviewed snapshots in-repo |
| Responsive hermetic | Added | `eqes-local-responsive.spec.ts` |
| Reliability hermetic | Added | `eqes-local-reliability.spec.ts` |
| Cross-browser | Opt-in | `EQES_E2E_CROSS_BROWSER=1` → Firefox/WebKit/Pixel 7 critical subset |
| EQES JSON evidence | Wired | `EQES_PLAYWRIGHT=1` / `PLAYWRIGHT_JSON_OUTPUT` |
| Browser install helper | Added | `scripts/eqes-ensure-playwright.mjs` (consumer cache) |

## Explicit non-claims

- Emulation ≠ physical iOS/Android certification
- Automated axe ≠ full WCAG audit
- Mocked public-site suite ≠ real-backend E2E
- Observe-mode exit 0 ≠ `gatePassed=true`
