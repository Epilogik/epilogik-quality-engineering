# Browser / device coverage matrix

| Project | When | Viewport / device | Role |
|---|---|---|---|
| `chromium-smoke` | Always (default) | Desktop Chrome | Primary functional / visual / a11y |
| `chromium-homelab` | `EPILOGIK_E2E_HOMELAB=1` | Desktop Chrome | Authenticated real-backend |
| `firefox-critical` | `EQES_E2E_CROSS_BROWSER=1` | Desktop Firefox | Critical smoke subset |
| `webkit-critical` | `EQES_E2E_CROSS_BROWSER=1` | Desktop Safari | Critical smoke subset |
| `mobile-chrome-critical` | `EQES_E2E_CROSS_BROWSER=1` | Pixel 7 emulation | Critical mobile subset |
| `public-360` / `public-1280` | `test:e2e:public` | 360×780 / 1280×900 | Mocked public site only |

## Version recording

Record from each Linux run:

- `playwright` / `@playwright/test` package version
- Chromium/Firefox/WebKit revision from Playwright
- EQES image: `epilogik/eqes-linux:0.4.0` digest

## Policy

- Primary gate: Chromium desktop.
- Cross-browser failures are reported; do not weaken Chromium assertions to match other engines without a product decision.
- Mobile/tablet numbers from emulation are **not** physical device certification.
