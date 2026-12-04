# EQES 0.4.0 — Linux execution contract

## Decision

Linux is the **only** official EQES execution operating system.

| Layer | Supported |
|---|---|
| EQES execution OS | Linux only (native, Linux container, WSL2) |
| Developer host OS | Windows, macOS, or Linux (host ≠ execution) |
| Application target OS | Unchanged — product apps keep their own targets |

Native Windows and macOS runner implementations are **not supported**. Invoking `runner/dist/index.js` on those platforms exits with code **4** and runs no checks.

## Toolchain (official image)

Both images mount the same central runner at `/eqes:ro`; neither contains a copy of it.
Build locally with `docker build -t epilogik/eqes-linux:0.4.0 -f docker/Dockerfile docker` and
`docker build -t epilogik/eqes-linux-python:0.4.0 -f docker/Dockerfile.python docker`.
The base image manifests are pinned by digest in each Dockerfile.

| Tool | Version family |
|---|---|
| Standard base | Ubuntu 24.04 (.NET SDK image) |
| Python base | CPython 3.12 Linux (separate `epilogik/eqes-linux-python:0.4.0`, no .NET prerequisite) |
| .NET SDK | 10.x |
| Node.js | 22.x |
| Package managers | npm (lockfiles respected); NuGet via SDK |
| User | non-root `eqes` (uid 10001) |
| Working directory | `/workspace` (mounted consumer) |
| Central EQES | `/eqes` (read-only mount) |

Browsers/Playwright: install inside the consumer project as today (`npx playwright install` when e2e is in scope). Not baked into the base image by default.

## Host launcher

```bash
# From any host with Docker (Windows/macOS) or native Linux:
export EQES_HOME=/path/to/epilogik-quality-engineering
node "$EQES_HOME/scripts/host-qe.mjs" --project /path/to/consumer test --scope quick
```

- Linux host → native Node runner
- Windows/macOS → Docker Linux image (builds image on first use)
- Set `EQES_CONTAINER=1` to exercise Docker on Linux. `environment.capability` is validated by the config schema: absent means `standard`; `python` selects the named Python image. `--image`/`EQES_LINUX_IMAGE` overrides must already have the matching capability, Linux and EQES-version labels. The runner resolves once from the central checkout. An invalid pin/image/capability is a launcher/configuration error (2); it is not a failed product test.

### Python

The AI consumer pins Python `>=3.12 <3.15` in the project manifests; its certified wheel lock targets **Linux/amd64 CPython 3.12**. The project selects `environment.capability: python`, `environment.python_restore: scripts/eqes_python_restore.py` and explicitly declares required modules. For `test`, the container creates an empty virtual environment under `/tmp`, restores wheel-only hash-locked third-party packages, then installs local workspace wheels offline. A restore failure or missing mandatory prerequisite blocks execution of configured checks; observe mode may still exit 0. `doctor` checks configuration, not package installation.

From `products/ai/epilogik-ai`, run `node scripts/qe.mjs doctor` then `node scripts/qe.mjs test --scope regression`. The project launcher defaults to the central Python container even on Linux; `EQES_CONTAINER=0` on Linux selects an already provisioned native environment. Artifacts under `qe-results/logs/<runId>/` include JUnit XML, Ruff/Pyright JSON and coverage.py Cobertura XML. An all-skipped pytest suite is BLOCKED, not PASS. Coverage is scoped to the declared source and tests, not the whole monorepo. The lock regeneration command is `python scripts/eqes_python_restore.py --lock` in the matching image; review lock changes as consumer changes.

### NuGet / Homelab private packages

`host-qe` mounts the host NuGet global-packages folder (`%USERPROFILE%\.nuget\packages` or `$HOME/.nuget/packages`, overridable via `NUGET_PACKAGES`) into the container as `/nuget/packages` and sets `NUGET_PACKAGES` accordingly.

`RestoreIgnoreFailedSources=false`. Cached success does **not** certify a clean installation. Set `EQES_CLEAN_RESTORE=1` to disable the host NuGet mount; for certification also start with a clean source snapshot (no `obj`, `bin`, pre-existing assets or sibling-project bypass). `EPILOGIK_NUGET_TOKEN` is forwarded by name only if supplied, to the standard capability only. `EQES_NUGET_CA` can point at the operator-trusted public CA PEM: this augments the container's trusted bundle without disabling TLS. Never pass an unverified root, a private key, or credentials in image build arguments.

### Node.js consumers from Windows/macOS hosts

Windows `node_modules` is not Linux-compatible. For JS/frontend consumers, run with a fresh Linux install:

```bash
EQES_NPM_CI=1 node "$EQES_HOME/scripts/host-qe.mjs" --project … test --scope quick
```

Monorepos that `file:`-link sibling packages (e.g. epilogik-web → platform/epilogik-ui) use a bounded workspace root. The launcher auto-detects `EQES_WORKSPACE_ROOT` / `platform/epilogik-ui` / `epilogik-quality-engineering` parents. The standard workspace is read-only except the selected project. The Python image sees the project at its workspace-relative path plus `platform/shared-dotnet` read-only when available for cross-language contract tests; it does not mount the entire workspace. A standalone Python checkout still has a normal nested path without an invented sibling. On Docker Desktop the process runs as container root for bind-mount writes; the image default is unprivileged `eqes`. Historical TRX is never removed. CLI arguments are passed as an argv vector, never re-evaluated by a shell.

For .NET workspace builds, the launcher copies the current `platform/shared-dotnet` sibling source (excluding `.git`, builds and caches) into a private tmpfs at its original relative path. MSBuild may write sibling `obj`/`bin` there without changing another checkout. This workspace mode exercises project references, not private NuGet package availability; use a standalone checkout for the latter.

### Time zone

`host-qe` sets `TZ` inside the Linux container (default `America/Sao_Paulo`, overridable via `EQES_TZ` / `TZ`) so locale-calendar product tests match Homelab expectations under otherwise-UTC container clocks.

### Testcontainers

`docker-cli` probes `docker --version`; `docker-api` (also legacy `docker`) makes an actual bounded `GET /version` over the Unix socket, checking a valid Engine and API version. A missing socket, permission denial, wrong protocol or unreachable daemon blocks mandatory work. The CLI is neither necessary nor sufficient for the API probe. The probe verifies connectivity, not whether arbitrary Testcontainers workloads can start an image, assign ports or clean up resources.

Prefer native Linux or WSL2 for trusted Testcontainers work. To expose the host daemon, the consumer must explicitly declare `environment.requires: [docker-api]` **and** the operator must opt in:

```bash
EQES_DOCKER_SOCK=1 node "$EQES_HOME/scripts/host-qe.mjs" --project … test --scope regression
```

Socket access grants the ability to control the host daemon, including making new mounts; even a read-only socket bind would **not** make API operations read-only. Never enable it for untrusted source, unreviewed PRs or shared production daemons. No privileged mode is requested. Use disposable isolated test resources and let the owning test suite remove only what it created; EQES does not prune user containers, volumes or caches. Remote TCP Docker daemons are not supported by this preflight.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Observe diagnostic completed, or enforce/`--require-gate-pass` with `gatePassed=true` |
| 1 | Gate did not pass under enforce / `--require-gate-pass` |
| 2 | Runner/config/schema error |
| 3 | Sync conflicts |
| 4 | Unsupported native OS |

Always read `qe-results/gate.env` / `report.gatePassed`. Observe exit 0 ≠ certification.
