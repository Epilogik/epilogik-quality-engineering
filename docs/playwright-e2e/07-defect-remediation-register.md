# Defect remediation register

Separate **product** defects from **EQES platform** defects. Platform changes to the certified candidate require explicit approval.

| ID | Class | Surface | Summary | Status | Evidence |
|---|---|---|---|---|---|
| PW-EQES-001 | integration | epilogik-web | Playwright reporter did not emit `qe-results/playwright.json` for native adapter | corrected (config/scripts) | this initiative |
| PW-EQES-002 | integration | epilogik-web | EQES Linux image has no browsers; probe showed chromium missing | mitigated via `eqes-ensure-playwright.mjs` | docker probe |
| PW-EQES-003 | coverage | epilogik-web | Hermetic a11y/responsive/reliability gaps for signed-out surfaces | corrected (new specs) | `eqes-local-*.spec.ts` |
| PW-EQES-004 | platform-constraint | EQES 0.4.0 | `checks.reliability` hard-requires adapter=`dotnet-test`; browser reliability cannot use native Playwright adapter without candidate change | documented workaround: fold into `commands.e2e`; quality.reliability=not_applicable | `runner/src/runner.ts` |
| PW-EQES-005 | integration | epilogik-web | Declaring `environment.requires: playwright-chromium` blocked all e2e/a11y/visual/responsive checks before `eqes-ensure-playwright.mjs` could install browsers (run `1fb15f75…`) | corrected: require only `node>=20`; ensure script + adapter fail-closed | `qe-results/report.json` |
| PW-EQES-006 | test-infra | epilogik-web | `playwright.config.ts` used `import.meta.url`; Playwright loaded config as CJS → SyntaxError (run `a4a46c39…`) | corrected: env-based JSON path, no import.meta | accessibility/visual/e2e logs |
| PW-EQES-007 | test-infra / env | epilogik-web | Hermetic smokes timed out on Next `dev` "Compiling..." + auth gate "Checking whether you are already signed in..." (run `a23c73c3…`: a11y PASS; visual/responsive/e2e FAIL; 25 pass / 10 fail / 1 flaky on e2e) | mitigated: EQES uses `next start` after build, workers=1, longer timeouts, `awaitAuthGateSettled` | screenshots + e2e.log |
| PW-RUN-001 | product (open) | epilogik-web auth gate | Session-check card can linger when Identity is unreachable under parallel cold compile; needs bounded client timeout / fail-open for hermetic UX | open — mitigated for EQES via prod server | failure screenshots |
| PW-RUN-002 | product/UI | epilogik-web login mobile | P01 mobile visual baseline drifted (channel radios removed; register-business link present); 9% pixel diff on Linux (run `17d6b5a3…`) | corrected: reviewed + updated `p01-home-login-mobile-chromium-smoke-linux.png` | visual.log + actual/expected PNGs |
| PW-RUN-FIN-001 | product | epilogik-finance | Invalid culture `xx-invalid-culture` formatted US dates instead of falling back to pt-BR | corrected: `CultureInfo.GetCultureInfo(..., predefinedOnly: true)` | AppointmentPaymentDescriptionTests |
| PW-RUN-FIN-002 | product | epilogik-finance | Commission refusals uncatalogued; ActivationEndpoints injected FinanceDbContext; source-layout multi-type files; auth filter double Identity CheckAsync | corrected: ErrorMessages resx, activation via Wolverine, one-type-per-file splits, single membership CheckAsync | EQES regression `d4d289b0…` |
| PW-RUN-FIN-003 | test-infra | epilogik-finance EQES | Api.Tests Testcontainers failed without Docker sock in host-qe | corrected: `environment.requires: [docker-api]` + `EQES_DOCKER_SOCK=1` | gate.env regression |
| PW-RUN-FIN-004 | test/UI | epilogik-web finance-a11y | Transactions review filter asserted `role=radio` after DataWorkspace toolbar migration to buttons | corrected: assert `role=button` | finance-a11y.spec.ts |
| PW-RUN-FIN-005 | env | Homelab Playwright | OTP rate-limit + missing `COMMERCE_INTERNAL_API_KEY` blocked Finance Homelab journeys | mitigated: stable inbox persona + session cache; commerce key via Doppler/stg | remount log |
| PW-RUN-FIN-006 | test/env | epilogik-web Finance Homelab | Fresh OTP users hit workspace chooser; hub/title and create-button locators strict-mode collided | corrected: shared `resolveFinanceWorkspaceId` + seed in beforeEach; `.first()` title/create locators; a11y uses real FE/BE (no BFF fixtures) | finance-homelab 75/75; remount logs |
| PW-RUN-FIN-007 | env | LifeOS / kind-aware Homelab | Most Identity product principals lack `identity.workspace_directory.read`; `IDENTITY_PRINCIPAL_COMMERCE_API_KEY` returns 404 on nil id (authorized) | mitigated for remount: map Commerce Identity principal → `IDENTITY_INTERNAL_API_KEY` | entitlement-workspace-kind / lifeos / schedule desk-pay |
| PW-RUN-FIN-008 | product | epilogik-finance categories | FE calls `GET/DELETE /api/categories/{id}` (detail usage/canDelete); Homelab API only lists + PUT hierarchy → 405 | open — Homelab certifies create/edit/duplicate via list; `CreateCategoryHandler` now emits `code: category_duplicate`; GET detail still missing | finance-categories-icons-homelab |
| PW-RUN-FIN-009 | env | Homelab Identity OTP | Sustained remounts trip `too_many` OTP rate limit | mitigated: session cache + stable inboxes; rate-limit → skip/blocked (not PASS) | auth-helpers.ts |
| PW-RUN-XPROD-001 | test/env | schedule-homelab | Fresh OTP users had no workspace → catalog “No workspace”, missing tabs | corrected: `resolveScheduleWorkspaceId` + `seedWorkspaceId` in beforeEach | suite-cross-batch1-fix2 |
| PW-RUN-XPROD-002 | product/UI | epilogik-web | Locale-free `/settings/members` and catalog legacy paths missed next.config redirects (`localePrefix: never`) | corrected: locale-free redirects; Homelab SHA may still serve legacy until web redeploy | next.config.ts |
| PW-RUN-XPROD-003 | test | shared-contact | Asserted ProblemDetails `errorCode`; CRM emits suite `code` | corrected: dual-read `code ?? errorCode` | shared-contact-identity-homelab |
| PW-RUN-XPROD-004 | test/env | shared-contact S2 | Homelab kind-suite provisioning auto-grants CRM on Business create → deals 200 | corrected: revoke CRM/Finance/Health after create; assert registry-only then deals 403 | entitlement-helpers `revokeEdition` |
| PW-RUN-XPROD-005 | product | scheduleai-platform | `GetPayment` 503 when Payments disabled stripped desk-settlement `status`/`settledBy` | corrected: desk settlement sets `PaymentsAvailable=true`; controller allows SettledBy | fix/eqes-desk-pay-payment-status |
| PW-RUN-XPROD-006 | env | epilogik-finance Homelab | Outbox publish failed (RabbitMQ heartbeat EOF) → Schedule never saw desk pay | mitigated: restarted `epilogik-finance`; remount desk-pay PASS | Homelab docker restart |
| PW-RUN-XPROD-007 | test | customer-360 Homelab B | Schedule-first vs CRM create used incompatible names → ADR 0076 separate parties | corrected: same display name on both creates | customer-360 remount A–F + menu PASS |
| PW-RUN-XPROD-008 | product | scheduleai-platform develop | ADR 0076 (shared phone, optional phone, CRM reconcile) was not on develop ancestry → sync projected 3/5 and skipped no-phone | corrected + Homelab certified: `sha-ebbe524` platform+workers; sync 21–24 PASS | unit ApplyCrm* 21/21; remount after deploy |
| PW-RUN-XPROD-009 | test/env | customer-sync 23 | Business kind auto-grants CRM → deals 200; catalog create needed professional email | corrected: `revokeEdition` CRM/Finance/Health; ensureCatalog email/price | remount 23/24 PASS |
| PW-RUN-XPROD-010 | test/UI | account-homelab | Assertions required `main h1` / visible heading; Homelab TopBar titles are `md:hidden` paragraphs | corrected: Primary nav + `main` toContainText | account remount 11/11 |
| PW-RUN-XPROD-011 | EQES host-qe | host-qe.mjs | Homelab env (`EPILOGIK_E2E_HOMELAB`, API keys, OTP dir) not forwarded into Linux container → zero executed / connect failures to LAN | mitigated: forward allowlist + OTP mount + `app.home.arpa` add-host; Docker Desktop still cannot reach Homelab LAN for `apiRequestContext` — certify Homelab FE/BE via native host Playwright | suite-cross-eqes-regression3 129p/25f (connect) |
| PW-RUN-* | product | (fill on failure) | Application defects found during EQES Playwright runs | open/fixed/verified | `qe-results/` |

## Platform defects (approval required before candidate change)

| ID | Summary | Proposed change | Approval |
|---|---|---|---|
| EQES-PLAT-REL-001 | Allow `reliability` check to use `playwright` (or structured generic) evidence for web-ui/full-stack | Relax adapter lock in `runner.ts` for non-.NET profiles | **requested — do not implement until approved** |

Adapter behavior (BLOCKED on missing JSON / FAIL on zero tests) is treated as correct.
