# Certification status (living)

Update after each authoritative EQES + Playwright run. Do not invent PASS.

| Surface | Status | Notes |
|---|---|---|
| EQES platform 0.4.0 candidate | CERTIFIED (prior closure) | commit `ab07db95…`; runtime SHA-256 `f93bc9f2…`; not modified |
| Playwright native adapter | CERTIFIED (prior) | structured JSON + flaky visibility |
| epilogik-web hermetic Playwright via EQES | **CERTIFIED WITH LIMITATIONS** | run `143a8a07-aaef-4207-89db-13a2ac48b6fe`; `gatePassed=true`; Chromium-only; signed-out / unauth journeys |
| epilogik-web Homelab Playwright | NOT CERTIFIED in this loop | needs Identity OTP + LAN; ~88 specs inventory only |
| Cross-browser / mobile emulation | NOT CERTIFIED | opt-in `EQES_E2E_CROSS_BROWSER=1` not executed this loop |
| LifeOS .NET API EQES | separate consumer | `life-os-core` `e2e: not_applicable` |
| Full WCAG / physical devices | NOT CERTIFIED | axe critical/serious only on hermetic surfaces |

## Latest authoritative hermetic run

| Field | Value |
|---|---|
| Run id | `143a8a07-aaef-4207-89db-13a2ac48b6fe` |
| Scope / config | `feature` / `epilogik-quality.playwright.yml` |
| `gatePassed` | **true** |
| Web commit | `fa1f9222e3df6d8763ac09434cbbe60d0fedb252` |
| EQES runtime SHA-256 | `f93bc9f2f00a613cbe5071e752b0328693344d5365b298f3c70ff12544919c64` |
| Duration (EQES checks) | 461173 ms (~7.7 min; excludes host npm ci) |
| Browser | Chromium (Playwright 1.62.1) desktop; mobile viewport in visual/responsive |

### Counts (do not confuse unique tests with browser-specific executions)

| Check | Unique tests | Passed | Failed | Skipped | Flaky | Browser executions |
|---|---|---|---|---|---|---|
| accessibility | 3 | 3 | 0 | 0 | 0 | 3 |
| visual | 3 | 3 | 0 | 0 | 0 | 3 |
| responsive | 6 | 6 | 0 | 0 | 0 | 6 |
| e2e | 36 | 36 | 0 | 0 | 0 | 36 |
| **Sum of check executions** | — | — | — | — | — | **48** |
| **Approx unique hermetic cases** | **45** | — | — | — | — | (e2e 36 + a11y 3 + responsive 6; visual ⊂ e2e) |

Unique journeys exercised (hermetic): signed-out/login/locale/returnUrl hardening, schedule/crm unauth redirects, message catalogs, P01 visual login, signed-out a11y, responsive login/signed-out viewports, reliability 404 / dup-submit / profile redirect.

### Evidence paths

- `products/web/epilogik-web/qe-results/report.json`
- `products/web/epilogik-web/qe-results/report.html`
- `products/web/epilogik-web/qe-results/gate.env`
- `products/web/epilogik-web/qe-results/logs/143a8a07-aaef-4207-89db-13a2ac48b6fe/`
- Host log: `artifacts/eqes-playwright-feature-5.log`

### Before → after (hermetic EQES Playwright)

| Milestone | Gate | Notes |
|---|---|---|
| `1fb15f75…` | BLOCKED | playwright-chromium prereq before install |
| `a4a46c39…` | FAIL | import.meta CJS config |
| `a23c73c3…` | FAIL | a11y PASS; cold Next timeouts (25/36 e2e) |
| `17d6b5a3…` | FAIL | a11y+responsive PASS; 35/36 e2e; visual baseline drift |
| `143a8a07…` | **PASS** | all required Playwright checks green |

### Remaining blockers for broader claims

1. Homelab-authenticated LifeOS/Schedule/CRM/Health journeys not re-executed in this loop.
2. Firefox/WebKit/Pixel-7 critical matrix not run.
3. Full-stack `epilogik-quality.yml` (lint/unit/typecheck/contracts + Playwright) not re-certified here — use for release claims.
4. EQES platform: `reliability` check locked to `dotnet-test` (EQES-PLAT-REL-001 approval requested).
5. Auth-gate hang under unreachable Identity remains a product follow-up (PW-RUN-001).
6. `next start` warns about `output: standalone` — operational note, not a gate failure.
