# Web production build: Google Fonts prerequisite

This is a local diagnostic for the production Web build at `22d014780cada66ff602fbe910d6b780939a9070`, using EQES runtime `d070086f50fa6b91fb9d2a06fb7de4b65e315f9f91939cd01ad4693d89ec7b4f`. It does not replace the consumer regression gate or certify a deployment.

## Result

- **Original regression `332df0fb…`: FAIL.** The [build log](original-build.log) ends in webpack font-fetch errors. The [original gate summary](original-gate-summary.json) also records an independent required Commerce contract SHA mismatch and an optional audit policy failure (4 critical, 14 high). Neither was rerun here.
- **Scoped run `4b3c6e0e…`: FAIL, `gatePassed=false`, enforced exit 1.** With both public font hosts reachable, the [cold build log](qe-results/logs/4b3c6e0e-b827-49a7-8824-aa991271490d/build.log) shows the same Turbo task hash and cache miss as the original. Webpack **compiled successfully in 12.8 minutes** and [emitted four WOFF2 assets](compiler-output.json). The command then exceeded its unchanged 900,000 ms budget while running TypeScript; no final `BUILD_ID` was produced. This is a timeout, not a reported TypeScript error or a production-build pass.
- **Local E2E: BLOCKED, no browser tests executed.** It was selected because the original runner explicitly blocked it on `build`. The same dependency blocked it in the scoped run. Chromium launching during preparation does not certify E2E. Required unit and boundary checks were also blocked in the original and were outside this diagnostic.

The [native report](qe-results/report.json), [gate](qe-results/gate.env), [current pointer](qe-results/current.json) and [scoped receipt](scoped-receipt.json) agree. **What remains:** completing a cold production build within the configured budget and then running E2E. A timing investigation may use a separately labeled longer run; it would not change either recorded gate. The [runner fingerprint](runtime.json) identifies the requested executable reconstructed from `1ef2f8b`, not the later `0e9ce059…` executable.

## Why the original failure matters

`epilogik-quality.yml` selects `npm run build`. The root `package.json` invokes the Turbo build for `@epilogik/web-app`; `apps/app/package.json` runs `next build --webpack` with Next.js `16.2.11`. The localized root layout (`apps/app/src/app/[locale]/layout.tsx`) imports `documentClassName` and applies it to `<html>`. That value comes from `apps/app/src/app/fonts.ts`, which calls `DM_Sans` (400, 500, 600) and `Outfit` (600), both from `next/font/google` with the Latin subset.

There is **no separate Google Fonts npm package to install**. The loader is part of Next.js. The stylesheet and font binaries are **build-time network inputs** for this consumer; Next fetches them to emit self-hosted assets. A working npm registry or a successful DNS/HEAD probe is not a substitute. The original build was a cache miss, exhausted its DNS retries to `fonts.googleapis.com`, explicitly failed to fetch both families, and exited 1 with webpack errors. This was not an unrelated diagnostic.

## Isolation and interpretation

The original producer had downloaded dependencies into a private volume. `snapshot.json` records the source archive identities, lockfile comparisons, and browser launch. Only the toolchain and dependency directories were read from that volume, mounted read-only. Source came from the two original hash-verified input archives; the new volume did not contain `.next`, `.turbo`, or any previous EQES results.

The scoped check uses the native Linux `host-qe` launcher. The full consumer config stays unchanged. The diagnostic config mirrors its selected commands, adapters, timeouts, reporter and prerequisites, marking other checks out of scope. The isolated network allows the two public font TLS endpoints through fixed-target relays and uses no HTTP proxy. No Homelab, service database, Docker socket or deployment is involved. `public-assets.json` records actual stylesheet and font bodies by digest, not a reachability inference.
