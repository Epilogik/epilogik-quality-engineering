# EQES 0.4.0 + Playwright E2E (consumer integration)

Pinned EQES candidate: `ab07db95d0d32e59424485f2db23667c7e2f5133`  
Runtime SHA-256: `f93bc9f2f00a613cbe5071e752b0328693344d5365b298f3c70ff12544919c64`

This pack documents **consumer** Playwright integration with the **certified** native adapter. It does not redesign EQES 0.4.0 or introduce a second runner.

| Doc | Purpose |
|---|---|
| [01-capability-inventory.md](./01-capability-inventory.md) | What the native adapter already does |
| [02-fullstack-execution-architecture.md](./02-fullstack-execution-architecture.md) | Local / Docker / Homelab networking |
| [03-journey-coverage-matrix.md](./03-journey-coverage-matrix.md) | Journeys from real LifeOS/Web specs |
| [04-browser-device-matrix.md](./04-browser-device-matrix.md) | Chromium primary + opt-in cross-browser |
| [05-scopes-and-gates.md](./05-scopes-and-gates.md) | quick / feature / regression mapping |
| [06-env-startup-cleanup.md](./06-env-startup-cleanup.md) | Startup, seed, cleanup |
| [07-defect-remediation-register.md](./07-defect-remediation-register.md) | Defects found / fixed / open |
| [08-flaky-policy-proposal.md](./08-flaky-policy-proposal.md) | Proposed flaky handling (not enforced) |
| [09-certification-status.md](./09-certification-status.md) | Gate outcomes and blockers |

Primary consumer: `products/web/epilogik-web`  
Native adapter: `runner/src/adapters/playwright-structured.ts` + `runner/src/evidence/playwright-json.ts`
