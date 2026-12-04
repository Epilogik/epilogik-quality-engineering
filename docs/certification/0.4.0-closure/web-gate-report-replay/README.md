# Web gate reporting replay

The [verified replay receipt](d54ac8c4-979d-4716-a933-94d172c17cd8/receipt.json) is a **reporting replay**, not a new Web regression. It distinguishes replay `d54ac8c4-979d-4716-a933-94d172c17cd8` and executable `f93bc9f2…` from the historical Web product run `343c2ff0-ec5e-48b3-8cd6-55c0548c4940` and its original executable `0e9ce059…`. The [corrected report](d54ac8c4-979d-4716-a933-94d172c17cd8/corrected.report.html) keeps the product execution metadata from the [original](d54ac8c4-979d-4716-a933-94d172c17cd8/original.report.html); it is not evidence that the new executable ran any Web checks.

- `original.report.{json,html}`, `original.current.json`, and `original.gate.env` are byte copies from the retained run. The two `*.summary.json` files compare its gate, exit policy and summary to the replay. Both HTML files resolve their relative links against the same copied native logs.
- `corrected.report.{json,html}` came from the compiled production `decideGate`, `htmlReport` (the renderer) and `writeReports`. Only `/summary/requiredBlocked` and its single rendered line differ. The report still says **FAIL**: the build timed out and the Commerce contract checksum assertion failed. The three blocked checks did not execute.
- `native-checksums.json` compares producer digests with independently read source bytes before and after the replay, and with the evidence copies. `SHA256SUMS` covers the entire receipt directory except itself; run `sha256sum -c SHA256SUMS` inside that directory.
- `fixture/` is separate synthetic Linux CLI evidence. Its intentionally invalid `input.mjs` makes `node --check` fail; the dependent unit command must not run. Its doctor, strict process exit, report, HTML, native compiler log and gate belong to the fixture UUID only.

To reproduce with the same compiled central runtime and retained source bytes, run the following from the suite root in a Docker-capable POSIX shell. The image must already exist locally. The output receives a fresh replay UUID. The only writable host mount is this evidence directory; `/suite` is an isolated tmpfs used for rendering the historical relative log paths, **not** the real product tree.

```sh
central="$PWD/epilogik-quality-engineering"
replay=docs/certification/0.4.0-closure/web-gate-report-replay
image=sha256:dcc5531e97840b9b5e794f2814476b21571c5124a3fca2267d73041f56e7580e
docker run --rm --pull never --network none --read-only --tmpfs /tmp --tmpfs /suite \
  --mount "type=bind,source=$central,target=/central,readonly" \
  --mount "type=bind,source=$PWD/products/web/epilogik-web/qe-results,target=/retained,readonly" \
  --mount "type=bind,source=$central/$replay,target=/out" \
  --env "REPLAY_IMAGE_ID=$image" --env NODE_COMPILE_CACHE=/tmp/compile \
  --entrypoint node "$image" "/central/$replay/replay.mjs"
```
