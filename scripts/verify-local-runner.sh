#!/bin/bash
# Run inside a disposable Linux container with the central checkout mounted at /eqes.
# Snapshot sources onto the Linux filesystem so a Windows bind mount isn't the build cache.
set -euo pipefail
central=${1:-/eqes}
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cd "$central"
tar -cf - VERSION runner/{src,test,package.json,package-lock.json,tsconfig.json} scripts schemas templates docker profiles standard docs/certification/0.4.0-closure/enforce-pilot.mjs | tar -xf - -C "$work"
cd "$work/runner"
npm ci --cache "$work/npm-cache" --prefer-online --no-audit --fund=false
npm run build
node ../scripts/certify-runner.mjs || status=$?
out=docs/certification/0.4.0-closure
if [[ -f "$central/$out/runner-linux-regression-rc.tap" && -f "$central/$out/final-runner-regression.json" ]]; then
  prior=$(sha256sum "$central/$out/runner-linux-regression-rc.tap" | cut -d' ' -f1)
  history="$central/$out/runner-regressions/$prior"
  mkdir -p "$history"
  cp -n "$central/$out/runner-linux-regression-rc.tap" "$central/$out/final-runner-regression.json" "$history/"
fi
cp "$work/$out/runner-linux-regression-rc.tap" "$work/$out/final-runner-regression.json" "$central/$out/"
if [[ ${status:-0} != 0 ]]; then exit "$status"; fi
node "$central/scripts/install-tested-dist.mjs" "$work/runner/dist" "$central"
