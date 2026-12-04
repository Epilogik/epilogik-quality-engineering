# Flaky policy proposal (not enforced)

Current certified behavior: Playwright JSON marks failed-then-passed retries as **flaky**; adapter summary surfaces flaky count; a final failure still **FAIL**s.

## Proposal (requires suite approval before gate changes)

1. Record flaky tests in `report.json` structured fields (already partially present).
2. Quarantine list is **explicit** and time-bounded; quarantined tests cannot be the sole evidence for a required journey.
3. Do not auto-PASS on flaky; do not hide failed attempts.
4. Max retries for EQES Playwright: 1 (already set when `EQES_PLAYWRIGHT=1`).
5. Homelab OTP cooldown / HMR aborts are environment issues — fix env (`PROD_SERVER`) rather than raising retries.

Until approved, enforcement remains unchanged.
