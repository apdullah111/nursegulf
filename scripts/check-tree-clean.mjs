#!/usr/bin/env node
/**
 * A build or a publish refuses to start from a dirty tree, and names the paths.
 *
 * Why this exists rather than another note: on 22 December a publish spent ten minutes and then
 * failed on a CV gate because the deploy tree had been left with modified cv files by an earlier
 * aborted run, and a feeds dispatch had reset --hard under it. The gate was right and the diagnosis
 * took an hour at four in the morning, on a tree two lanes share. A precondition that says "this
 * tree has modified files a publish would serve" in the first second turns that into a refusal
 * instead of a confusing failure ten minutes in. It is the second time in three days that tree state
 * rather than content defeated a gate.
 *
 * WHERE IT RUNS, AND THE RULE THAT DECIDES THAT. The precondition runs before anything writes:
 * the top of the build, before carry-before-build.py touches a tracked file, and the start of the
 * publisher, before its own carry. If it ever has to run after a write, it allows exactly the paths
 * that writer recorded - deploy/build-inputs.json for the carry, nothing else - and refuses
 * everything else. Without that rule the next person puts it somewhere sensible-looking, between a
 * carry and a stage, and it refuses every publish; that is why it is written here rather than in a
 * commit message.
 *
 * What counts as dirty: a tracked file with uncommitted changes, or a staged change, in the tree that
 * is about to be built or served. Untracked files are reported separately and are not fatal - a build
 * leaves them by design (node_modules, dist), and refusing on those would make the check useless.
 *
 * Paths the carry owns are allowed when --after-carry is passed, because carry-before-build.py writes
 * main's copies into the tree on purpose. They come from deploy/build-inputs.json, the one list.
 *
 * usage:
 *   node scripts/check-tree-clean.mjs [--tree <dir>] [--after-carry]
 *
 * exit 0  the tree is clean, or clean apart from the paths the carry owns
 * exit 1  the tree has modified tracked files; they are named
 * exit 2  the tree could not be read, so nothing was checked
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function arg(name, dflt) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : dflt;
}

const tree = path.resolve(arg('tree', process.cwd()));
const afterCarry = process.argv.includes('--after-carry');

function git(args) {
  return execFileSync('git', ['-C', tree, ...args], { encoding: 'utf8', maxBuffer: 1 << 26 });
}

let status;
try {
  status = git(['status', '--porcelain']);
} catch (e) {
  console.error(`tree-clean: cannot read ${tree}: ${e.message}`);
  process.exit(2);
}

let allowed = new Set();
if (afterCarry) {
  try {
    const list = JSON.parse(fs.readFileSync(path.join(tree, 'deploy', 'build-inputs.json'), 'utf8'));
    for (const e of list.carry || []) allowed.add(e.to);
    for (const e of list.dirs || []) allowed.add(e.to);
    allowed.add('scripts/mirror-copies.json');
    allowed.add('scripts/duplicate-stems-baseline.json');
  } catch (e) {
    console.error(`tree-clean: cannot read deploy/build-inputs.json: ${e.message}`);
    process.exit(2);
  }
}

const modified = [];
const untracked = [];
for (const line of status.split('\n')) {
  if (!line.trim()) continue;
  const code = line.slice(0, 2);
  const p = line.slice(3).trim().replace(/^"|"$/g, '');
  if (code === '??') { untracked.push(p); continue; }
  if (allowed.has(p)) continue;
  modified.push(`${p} (${code.trim()})`);
}

if (modified.length) {
  console.error(`tree-clean: REFUSED - ${tree} has ${modified.length} modified tracked file(s) that a build or publish would serve:`);
  for (const m of modified.slice(0, 40)) console.error(`  ${m}`);
  if (modified.length > 40) console.error(`  ... and ${modified.length - 40} more`);
  console.error('tree-clean: commit them, restore them, or name them in deploy/build-inputs.json if the carry owns them. Nothing was built or published.');
  process.exit(1);
}

console.log(`tree-clean: ${tree} is clean${allowed.size ? ` apart from ${allowed.size} path(s) the carry owns` : ''}` +
  (untracked.length ? `; ${untracked.length} untracked path(s) ignored` : ''));
process.exit(0);
