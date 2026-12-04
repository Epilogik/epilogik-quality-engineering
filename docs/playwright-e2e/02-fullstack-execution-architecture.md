# Full-stack execution architecture

```
Windows/macOS host                     Linux EQES container (official)
─────────────────                     ──────────────────────────────
node scripts/qe.mjs  ──host-qe.mjs──►  epilogik/eqes-linux:0.4.0
                                       /eqes (certified runner, ro)
                                       /workspace = epilogik-web
                                       npm / playwright install (consumer)
                                       Next.js webServer :3060 (in-container)
                                              │
                   Homelab LAN APIs ◄──────────┤ (optional)
                   Identity / LifeOS / …       host.docker.internal / LAN DNS
```

## Modes

| Mode | Frontend | Backend | Auth | EQES config |
|---|---|---|---|---|
| Hermetic local | Next `webServer` in container/host | None / BFF stubs only | Signed-out + redirect | `epilogik-quality.playwright.yml` or main `e2e` cmds |
| Local PC + Homelab infra | Next on PC or container | Homelab Postgres/Redis/Rabbit + APIs | Real OTP | Homelab env + `EPILOGIK_E2E_HOMELAB=1` |
| Public mocked | Separate port 3062 | `e2e/public-site/mock-upstream.mjs` | N/A | Not mapped as real E2E gate |

## Networking rules

- Inside the EQES container, `localhost` is **not** the developer PC.
- Prefer `host.docker.internal` (host-qe already adds host-gateway) or Homelab DNS (`*.home.arpa`).
- Do not deploy apps to Homelab as part of this loop; consume already-running approved Homelab services only.
- LifeOS API certification remains `life-os-core` .NET EQES (`e2e: not_applicable`); browser LifeOS UX is certified via `epilogik-web` Playwright.

## Evidence flow

1. `eqes-ensure-playwright.mjs` verifies/installs Chromium.
2. Playwright writes **fresh** `qe-results/playwright.json` (JSON reporter).
3. Native `playwright` adapter parses JSON; copies evidence under `qe-results/logs/<runId>/`.
4. Gate from `qe-results/gate.env` + `report.json` (`gatePassed`).

## Component revisions to record per run

- EQES commit / runtime SHA
- `epilogik-web` git SHA
- `@playwright/test` version
- Browser channel versions from Playwright
- Optional: LifeOS / Identity Homelab image digests when Homelab mode is used
