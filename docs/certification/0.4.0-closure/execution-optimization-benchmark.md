# Execution optimization benchmark — EQES 0.4.0 (Linux)

The benchmark for OPT-03/04/05/07 is the paired Linux workspace-slice run, not the historical consumer or helper tests below. It answers two questions: which compiler work was actually reused, and did the same checks still detect changed behavior?

## Measured result

**Final executable `f93bc9f2…`, bounded slice only.** [Observed phases](opt-benchmark.json): serial-cold 45.081 s (PASS), parallel-cold 38.287 s (PASS), warm 11.518 s (PASS), changed-negative 31.161 s (FAIL), restored 32.044 s (PASS). Warm outputs were untouched; restoring the source reproduced all four hashes. The [previous run](opt-history/0e9ce059/opt-benchmark.json) remains available. These trials do not measure whole-application performance.

The [preceding measurement](opt-history/d070086f/opt-benchmark.json) used Linux/amd64, official local image `sha256:7fa19c6e…`, central runtime `d070086f…`, .NET SDK 10.0.404, TypeScript 5.9.3 and Node 22.23.5:

- Serial cold: **110.170 s, PASS**. Three TypeScript compilers ran in sequence (31.232 s for the frontend check).
- Two-worker cold: **65.496 s, PASS**. Peak two workers, 23.031 s for the frontend check; emitted DLL and JavaScript identical to serial cold. The .NET build was serial in both runs, so the overall difference is **not** attributable to parallelism alone.
- Two-worker warm: **14.921 s, PASS**. MSBuild skipped `CoreCompile`; all three TypeScript projects were up-to-date. The same six behavioral comparisons ran against unchanged artifact hashes and mtimes. Measured saving against two-worker cold: **50.575 s** in this sequence.
- Changed source: **62.500 s, expected FAIL**. The kernel DLL and activation JavaScript recompiled; photo and ID modules were reused. The emitted phone changed from `"123"` to `"0123"` and the banner result from `true` to `false`. The unchanged unit check failed and enforce exited 1.
- Restored source: **51.366 s, PASS**. Reverting the two edits restored all four original SHA-256 values.

The JSON's four hash positions identify the kernel DLL, `activation` (`bannerExclusivity.js`), `photo` (`customerPhoto.js`) and `ids` (`ids.js`), respectively. It is a compact extract: transient raw reports, logs and outputs were verified inside the container and not retained. Rerun the probe to obtain a new measurement, not to assume identical timings.

## Repeat the bounded probe

From the central repo: `node docs/certification/0.4.0-closure/run-opt-benchmark.mjs`. It requires the already-built, locally available official `epilogik/eqes-linux:0.4.0` image, central distribution (`runner/dist` plus installed dependencies including TypeScript), and the two local Git repositories. To reproduce an existing sample use `OPT_KERNEL_REV` and `OPT_WEB_REV` from its `sources[].commit`; otherwise the host snapshots each local `HEAD`. No fetch or install is performed.

The [host transport](run-opt-benchmark.mjs) copies only selected committed paths, a central runtime snapshot, and the [Linux probe](opt-linux-probe.mjs). No product checkout, Docker socket or package cache is mounted. The benchmark runs unprivileged with no network in private tmpfs, two CPUs and a 2 GiB limit. It replaces only the local JSON result after validating the whole series. The [JSON evidence](opt-benchmark.json) records the image ID, runtime/config hashes, source commits, commands, run IDs, output hashes, per-check timings and observed worker intervals.

The test scope is an explicit **benchmark configuration**, not either product's quality configuration. The central Linux host runs `doctor` then `test --scope feature --require-gate-pass`. Every measured run has the same three mandatory commands: .NET build, TypeScript compilation and behavioral checks against the emitted artifacts. The probe reads both `report.json` and `gate.env`, checks the run ID, gate, process exit and each mandatory check; it does not count process success as a passing gate.

- **OPT-03 — .NET.** Normal `dotnet build` of `Epilogik.Shared.Kernel`, including its real `.csproj` and `Directory.Build.props`. MSBuild must execute `CoreCompile` cold, explicitly skip it as up-to-date warm, and execute it again after changing the copied source. A separately built executable loads the emitted DLL by path and invokes the production method. No `--no-build`, imported build artifacts, shared NuGet cache or EQES fingerprint-helper substitution.
- **OPT-04 — frontend.** Three independent, strict TypeScript build-mode projects compile committed workspace modules (activation banner, customer photo URL and pilot ID). Each has separate JavaScript output and `.tsbuildinfo`. The probe checks the compiler's own build decision for every input, the emitted JS hashes/mtimes and actual execution of its exports. In the changed case, the two unaffected projects must remain up-to-date. This is in-place TypeScript reuse, not a Turbo cache restore or a whole Next.js build.
- **OPT-05 — bounded parallelism.** The same three compiler invocations run through Node's test worker pool, once with a limit of one and once with a limit of two from reset build outputs. Monotonic intervals bracket the real compiler processes; the probe requires observed peaks of exactly one and two, respectively. All phases enforce the configured ceiling. This tests command-level concurrency, not parallel execution of EQES check IDs.
- **OPT-07 — equivalent checks and invalidation.** Serial cold and parallel cold must emit identical artifacts. Parallel cold and warm must agree byte-for-byte, with unchanged warm modification times. The probe then introduces two behavior changes while retaining the original assertions. Both builds must succeed, both changed artifacts must differ, and the same unit check must reject both changes (`FAIL`, exit 1). Reverting only those edits must restore the original artifact bytes and passing gate.

Cold means empty workspace output/build-info/package directories, not a cold kernel page cache or a freshly downloaded toolchain. Setup, snapshots, Docker startup and `doctor` are outside the measured report durations. A single sequence does not establish a general speedup or a distribution; concurrent host load and order can affect timings. There is no product-wide regression, Turbo hit-rate, lockfile/SDK/TFM invalidation, cross-machine reuse, full product test selection, or statistical performance claim.

## Historical single-run context (not a paired comparison)

### Runner self-test

| Metric | Value |
|---|---|
| Image | `epilogik/eqes-linux:0.4.0` |
| Result | **76/76 PASS** |
| Wall clock | ~61.1 s (`runner-linux-regression-fault.log`) |
| Includes | fault-hardening HARD-11/16/18/20 |

### LifeOS regression (Linux, `EQES_DOCKER_SOCK=1`)

| Check | Duration |
|---|---|
| build | 77.2 s |
| lint | 101.7 s |
| boundaries | 59.6 s |
| architecture | 61.8 s |
| unit | 209.1 s |
| integration | 251.8 s |
| **Gate** | **PASS** (`runId=f47f3970-…`) |

Notes: architecture/boundaries share 27 intentional TRX identities (`lifeos-test-inventory.json`); unique accounting verified via `unique-tests.ts`. Dependency graph orders build before unit/integration.

### epilogik-web quick (Linux, `EQES_NPM_CI=1`, workspace root mount)

| Check | Duration |
|---|---|
| lint | 169.5 s |
| typecheck | 153.3 s |
| boundaries | 146.1 s |
| unit | 876.8 s |
| **Gate** | **PASS** (`runId=3de939de-…`) |
| Host wall (incl. npm ci) | ~1553 s |

### Historical configuration and helper evidence

| Area | Change | Safety |
|---|---|---|
| Duplicate lint=build | Consumers: `lint: not_applicable` (no false independent lint) | Preserves compile via `build` |
| Identical unit=integration | Consumers: `integration: not_applicable` until distinct suite | Avoids double-count / false capability claims |
| Dependency graph | Existing orchestration; skip on dependency FAIL | Verified in tests |
| Build reuse helper | `build-reuse.ts` has unit/fault tests of fingerprint comparison | Helper-only: neither a consumer invocation nor proof of actual build reuse |
| Turbo concurrency | historical web unit `--concurrency=2` | A configured ceiling; that run did not measure simultaneous workers or cache hits |
| NuGet cache mount | historical host package cache | Dependency availability is not compiled-output reuse or clean-restore evidence |

### Historical duplicate / overlap residual

| Item | Count / status |
|---|---|
| Unintended overlapping tests (LifeOS) | 0 (27 intentional shared_evidence only) |
| Duplicate commands remaining (patched set) | 0 for lint=build / unit=integration aliases |
| Mandatory evidence failures (web quick-14) | 0 |

The historical measurements do not certify all OPT requirements as a group. OPT-01 (baseline), OPT-02 (dependency ordering) and OPT-06 (cancellation) have distinct evidence paths in the closure matrix; they are not re-certified by this probe.
