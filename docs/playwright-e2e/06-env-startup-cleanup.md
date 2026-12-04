# Environment startup / cleanup

## Hermetic (default EQES Playwright)

1. `scripts/eqes-ensure-playwright.mjs` installs Chromium if missing (`--with-deps` when permitted; browsers-only fallback).
2. Playwright `webServer` starts Next on `:3060` unless `PLAYWRIGHT_SKIP_WEBSERVER=1`.
3. Under `EQES_PLAYWRIGHT=1`, `reuseExistingServer` is false (fresh process; no stale host server).
4. Artifacts: `qe-results/playwright.json`, failure screenshots/traces/videos under Playwright output dirs.
5. Cleanup: stop webServer (Playwright teardown); do not delete shared Homelab DBs.

## Homelab-authenticated

1. Confirm Homelab Identity / product APIs healthy on LAN (do not deploy from this loop).
2. `EPILOGIK_E2E_HOMELAB=1` (+ usually `EPILOGIK_E2E_PROD_SERVER=1`).
3. OTP via DevExposeOtp or approved mailbox — never commit codes/`storageState`.
4. Specs create uniquely named synthetic data and restore where they mutate (existing Homelab pattern).
5. Scrub secrets from traces before archiving.

## Docker note

`localhost` inside `epilogik/eqes-linux:0.4.0` ≠ host loopback. Use `host.docker.internal` or Homelab DNS for out-of-container services.
