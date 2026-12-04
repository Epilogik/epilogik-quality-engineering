# User journey coverage matrix (from implementation)

Counts below are **inventory**, not a fresh run result. Refresh after each EQES Playwright execution using report JSON.

## Spec inventory (epilogik-web `apps/app/e2e`)

| Bucket | Spec files (approx) | Tests (approx `test(`) |
|---|---|---|
| Homelab-authenticated | 88 | ~420 |
| Local / hermetic (filename) | 31 | ~144 |
| EQES hermetic gate subset | 9 files (smoke+eqes-local+shell) | see latest report |

## LifeOS journeys (real specs only)

| Journey | Spec | Backend need | EQES hermetic | Homelab |
|---|---|---|---|---|
| Focus / Today | `lifeos-focus-homelab.spec.ts` | LifeOS + Identity | no | yes |
| Capture / Inbox | `lifeos-inbox-homelab.spec.ts` | LifeOS + Identity | no | yes |
| Organize | `lifeos-organize-homelab.spec.ts` | LifeOS + Identity | no | yes |
| Plan | `lifeos-plan-homelab.spec.ts` | LifeOS + Identity | no | yes |
| Reviews | `lifeos-reviews-homelab.spec.ts` | LifeOS + Identity | no | yes |
| Settings | `lifeos-settings-homelab.spec.ts` | LifeOS + Identity | no | yes |
| Chat | `lifeos-chat-homelab.spec.ts` | LifeOS + Identity | no | yes |
| PWA | `lifeos-pwa-homelab.spec.ts` | LifeOS + Identity | no | yes |
| App switcher | `lifeos-appswitcher-homelab.spec.ts` | Suite shell | no | yes |
| Finance deeplink | `lifeos-finance-deeplink-homelab.spec.ts` | LifeOS + Finance | no | yes |
| Design-freeze visual | `lifeos-design-freeze-visual.spec.ts` | Homelab | no | yes |
| Axe a11y | `lifeos-a11y.spec.ts` | Homelab | no | yes |

## Suite shell / auth (hermetic EQES)

| Journey | Spec | Notes |
|---|---|---|
| Signed-out / login / locale / returnUrl hardening | `account-smoke.spec.ts` | Hermetic |
| Schedule unauth smoke | `schedule-smoke.spec.ts` | Hermetic |
| CRM unauth smoke | `crm-smoke.spec.ts` | Hermetic |
| Message catalogs | `messages-catalog.spec.ts` | Hermetic |
| P01 visual login redirect | `shell-p01-visual-smoke.spec.ts` | Hermetic + baselines |
| Local a11y signed-out | `eqes-local-a11y.spec.ts` | Hermetic axe |
| Local responsive | `eqes-local-responsive.spec.ts` | Hermetic viewports |
| Local reliability | `eqes-local-reliability.spec.ts` | 404 / dup submit / auth redirect |

## AuthZ

Dedicated Homelab personas and OTP mailbox flows live in `auth-*-homelab.spec.ts`, `health-clinical-authz-homelab.spec.ts`, etc. Credentials and `storageState` must never be committed; scrub traces/screenshots.
