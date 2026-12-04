#!/bin/bash
# Verify the final runner independently of uncommitted sources and installed dist.
set -euo pipefail
central=${1:-/eqes}
out=docs/certification/0.4.0-closure
cd "$central"
candidate="$central/$out/local-candidate.json"
if [[ $# == 3 ]]; then
  commit=$2; expected=$3
  [[ $commit =~ ^[0-9a-f]{40}$ && $expected =~ ^[0-9a-f]{64}$ ]]
else
  commit=$(node -p 'require(process.argv[1]).commit' "$candidate")
  expected=$(node -p 'require(process.argv[1]).runtimeSha256' "$candidate")
fi
tree=$(git -c safe.directory="$central" rev-parse --verify "${commit}^{tree}")
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
git -c safe.directory="$central" archive "$commit" | tar -xf - -C "$work"
mkdir -p "$work/$out"
cd "$work/runner"
npm ci --cache "$work/clean-cache" --prefer-online --no-audit --fund=false
npm run build
node ../scripts/certify-runner.mjs
cd "$work"
export EQES_VERIFIED_COMMIT="$commit" EQES_VERIFIED_TREE="$tree" EQES_EXPECTED_RUNTIME="$expected"
node --input-type=module - "$out" <<'JS'
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const dir=process.argv[2],file=`${dir}/final-runner-regression.json`;
const r=JSON.parse(readFileSync(file));
assert.ok(r.complete && r.exitCode === 0 && r.tests > 0 && r.tests === r.passed && r.failed === 0);
assert.equal(r.runtimeSha256,process.env.EQES_EXPECTED_RUNTIME);
assert.equal(r.logSha256,createHash('sha256').update(readFileSync(`${dir}/${r.log}`)).digest('hex'));
Object.assign(r,{sourceCommit:process.env.EQES_VERIFIED_COMMIT,sourceTree:process.env.EQES_VERIFIED_TREE,source:"git archive; independent Linux npm ci and TypeScript build"});
writeFileSync(file,JSON.stringify(r,null,2)+'\n');
JS
if [[ -f "$central/$out/runner-linux-regression-rc.tap" ]]; then
  prior=$(sha256sum "$central/$out/runner-linux-regression-rc.tap" | cut -d' ' -f1)
  mkdir -p "$central/$out/runner-regressions/$prior"
  cp -n "$central/$out/runner-linux-regression-rc.tap" "$central/$out/final-runner-regression.json" "$central/$out/runner-regressions/$prior/"
fi
for f in runner-linux-regression-rc.tap final-runner-regression.json; do
  cp "$out/$f" "$central/$out/$f.$$.tmp"
  mv "$central/$out/$f.$$.tmp" "$central/$out/$f"
done
