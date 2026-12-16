#!/usr/bin/env node
// Sync canonical EQES skill copies from templates/project/.cursor to the
// umbrella root and every nested app repo, and keep `.eqes/` gitignored.
//
// Usage:
//   node scripts/sync-skill-copies.mjs           write missing/stale copies
//   node scripts/sync-skill-copies.mjs --check   report drift, exit 1 if any
//
// Canonical sources (edit these, never the copies):
//   templates/project/.cursor/skills/epilogik-quality-engineering/SKILL.md
//   templates/project/.cursor/rules/epilogik-quality.mdc
// Copies land in <repo>/.cursor/... plus an umbrella-root Muse mirror at
// .muse/skills/epilogik-quality-engineering/SKILL.md.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const eqesDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const workspace = resolve(eqesDir, '..');
const check = process.argv.includes('--check');

const templateCursor = join(eqesDir, 'templates/project/.cursor');
const relFiles = [
  'skills/epilogik-quality-engineering/SKILL.md',
  'rules/epilogik-quality.mdc',
];
const sources = relFiles.map((rel) => ({ rel, body: readFileSync(join(templateCursor, rel)) }));

function* nestedRepos() {
  for (const base of ['platform', 'products']) {
    const baseDir = join(workspace, base);
    if (!existsSync(baseDir)) continue;
    for (const group of readdirSync(baseDir)) {
      const groupDir = join(baseDir, group);
      if (!statSync(groupDir).isDirectory()) continue;
      // platform/<repo> is depth-1; products/<group>/<repo> is depth-2.
      if (existsSync(join(groupDir, '.git')) && existsSync(join(groupDir, '.cursor'))) yield groupDir;
      for (const name of readdirSync(groupDir)) {
        const repoDir = join(groupDir, name);
        if (statSync(repoDir).isDirectory() && existsSync(join(repoDir, '.cursor'))) yield repoDir;
      }
    }
  }
}

let drift = 0;
let written = 0;

function syncFile(label, dest, body) {
  const cur = existsSync(dest) ? readFileSync(dest) : null;
  if (cur && cur.equals(body)) return;
  drift++;
  if (check) {
    console.log(`DRIFT ${label}`);
    return;
  }
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, body);
  written++;
  console.log(`SYNC  ${label}`);
}

const repos = [...nestedRepos()];
for (const repoDir of [workspace, ...repos]) {
  const label = repoDir === workspace ? '(umbrella root)' : repoDir.slice(workspace.length + 1);
  for (const s of sources) syncFile(`${label} .cursor/${s.rel}`, join(repoDir, '.cursor', s.rel), s.body);
}

// Muse mirror at the umbrella root (workspace-level skill discovery).
syncFile(
  '(umbrella root) .muse/skills/epilogik-quality-engineering/SKILL.md',
  join(workspace, '.muse/skills/epilogik-quality-engineering/SKILL.md'),
  sources[0].body,
);

// Keep the synced local runner out of nested-repo git status.
for (const repoDir of repos) {
  const label = repoDir.slice(workspace.length + 1);
  const giPath = join(repoDir, '.gitignore');
  const gi = existsSync(giPath) ? readFileSync(giPath, 'utf8') : '';
  if (/(^|\n)\.eqes\/?\s*(\n|$)/.test(gi)) continue;
  drift++;
  if (check) {
    console.log(`DRIFT ${label} .gitignore (missing .eqes/)`);
    continue;
  }
  const sep = gi && !gi.endsWith('\n') ? '\n' : '';
  writeFileSync(giPath, `${gi}${sep}\n# EQES local runner (synced per repo, version-pinned in .eqes/pin.json)\n.eqes/\n`);
  written++;
  console.log(`SYNC  ${label} .gitignore (.eqes/)`);
}

console.log(
  check
    ? `check: ${drift} drifted item(s) across ${repos.length} nested repos + umbrella root`
    : `sync: ${written} file(s) updated, ${drift} stale/missing before sync, ${repos.length} nested repos + umbrella root`,
);
process.exit(check && drift > 0 ? 1 : 0);
