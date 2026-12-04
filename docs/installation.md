# Install and pin the central runner

EQES 0.4.0 executes on Linux. On Windows or macOS, use `scripts/host-qe.mjs` with Linux Docker, or work inside WSL2. Use one central checkout or unpacked local distribution; consumer repos carry a config and launcher, not another runner. There is no published 0.4.0 tag or image implied by these instructions.

On Linux, build the selected central source with `npm ci && npm run build` in `runner/`. Set `EQES_HOME` to its root. With a Linux Docker image already built, Windows PowerShell can build the central `dist` from the EQES checkout with:

```powershell
docker run --rm --user 0:0 -v "${PWD}:/eqes" -w /eqes/runner epilogik/eqes-linux:0.4.0 bash -lc 'npm ci && npm run build'
```

For a prepared local distribution, run `sha256sum -c SHA256SUMS` from the archive directory and extract `eqes-0.4.0-runtime.tar.gz` into a new central directory. Set `EQES_HOME` to that directory, then run `npm ci --omit=dev --ignore-scripts` in `$EQES_HOME/runner`. No source build or vendored consumer runner is needed. Use `node "$EQES_HOME/scripts/adopt-project.mjs" --project /path/to/consumer`; keep the consumer's own quality configuration. The source archive is a separate, full Git snapshot and has a top-level `epilogik-quality-engineering/` directory.

The local 0.4.0 candidate adds a separate Python toolchain, structured coverage and reliability evidence, and stricter handling of missing tools, placeholders and interrupted runs. Image IDs identify local toolchains, not a published registry release. The archive smoke covers only one isolated consumer's quick scope; it does not certify applications or private-feed availability.

In the consumer, `eqes.version` and `.eqes/pin.json` should agree with the central `VERSION`. Run `node scripts/qe.mjs doctor`, then `node scripts/qe.mjs test --scope quick`. Compare the run ID and gate in `qe-results/current.json`, `report.json` and `gate.env`. Exit 0 in observe mode is not evidence that the gate passed.

`qe install` syncs managed launcher files and records central resolution. It does not vendor the runner or delete old caches. To roll back, select the previous verified central distribution, restore its corresponding application pin/config and repeat the scoped run. See [Linux execution](linux-execution.md) for capability selection and [local release readiness](certification/0.4.0-closure/09-release-readiness.md).
