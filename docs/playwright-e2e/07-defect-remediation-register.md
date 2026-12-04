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
| PW-RUN-* | product | (fill on failure) | Application defects found during EQES Playwright runs | open/fixed/verified | `qe-results/` |

## Platform defects (approval required before candidate change)

| ID | Summary | Proposed change | Approval |
|---|---|---|---|
| EQES-PLAT-REL-001 | Allow `reliability` check to use `playwright` (or structured generic) evidence for web-ui/full-stack | Relax adapter lock in `runner.ts` for non-.NET profiles | **requested — do not implement until approved** |

Adapter behavior (BLOCKED on missing JSON / FAIL on zero tests) is treated as correct.
