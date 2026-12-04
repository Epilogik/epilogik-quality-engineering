# Certification status (living)

Update after each authoritative EQES + Playwright run. Do not invent PASS.

| Surface | Status | Notes |
|---|---|---|
| EQES platform 0.4.0 candidate | CERTIFIED (prior closure) | commit `ab07db95…`; do not modify without approval |
| Playwright native adapter | CERTIFIED (prior) | structured JSON + flaky visibility |
| epilogik-web hermetic Playwright via EQES | PENDING / NOT CERTIFIED until fresh Linux gate | see latest `qe-results/gate.env` |
| epilogik-web Homelab Playwright | NOT CERTIFIED in this loop unless executed | needs Identity OTP + LAN |
| Cross-browser / mobile emulation | NOT CERTIFIED unless `EQES_E2E_CROSS_BROWSER=1` run | |
| LifeOS .NET API EQES | separate consumer `life-os-core` | `e2e: not_applicable` |
| Full WCAG / physical devices | NOT CERTIFIED | automation limitations |

## Latest run placeholders

- Run id:
- `gatePassed`:
- Unique journeys exercised:
- Unique tests / browser-specific executions:
- passed / failed / skipped / flaky:
- a11y violations / visual diffs / responsive defects:
- Duration:
- Report paths:
