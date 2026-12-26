#!/usr/bin/env node
/* A COMMIT THAT REPLACES THE TREE IS NOT A CHANGE, IT IS A DISCONNECTION (26 December 2026).
 *
 * The failure this exists for, 25 December: two commits in the source worktree landed as ROOT commits
 * because that clone's history is shallow and got disconnected - `git add -A` staged all 5,336 files
 * as new - and a later `git revert` of one then deleted all 5,336 files from source. Nothing refused
 * either commit. The only reason it was caught is that someone read the diff.
 *
 * The question is not "is the diff large" - a genuine content batch can be large - but "does this
 * commit add or delete most of a tree that already has history". A branch with 5,000 files that gains
 * 5,336 new ones did not gain content; it lost its past.
 *
 *   node scripts/check-commit-shape.mjs                 # HEAD against its parent
 *   node scripts/check-commit-shape.mjs --rev <sha>     # a named commit
 *   node scripts/check-commit-shape.mjs --staged        # the index against HEAD, for a pre-commit hook
 *   node scripts/check-commit-shape.mjs --self-test     # reproduces the disconnection in a scratch repo
 *
 * Exit 0 plausible, 1 refuse, 2 cannot judge (reported as a refusal: a root commit on a branch with
 * history is exactly the case this is for).
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SHARE = 0.20;
const FLOOR = 50;

const git = (a, cwd) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const countFiles = (rev, cwd) => git(['ls-tree', '-r', '--name-only', rev], cwd).split('\n').filter(Boolean).length;

function judge({ rc, why, parentCount, added, deleted }) {
  const problems = [];
  /* "Cannot judge" is its own answer: a root commit on a branch that has history is the disconnection
     itself, not a diff too large to measure. */
  if (rc === 2) return [why];
  if (parentCount >= FLOOR && added >= FLOOR && added / parentCount > SHARE) {
    problems.push(`this commit adds ${added} files as new and the branch has ${parentCount} already (${Math.round(100 * added / parentCount)}% of it); that is not a change, that is a disconnection`);
  }
  if (parentCount >= FLOOR && deleted >= FLOOR && deleted / parentCount > SHARE) {
    problems.push(`this commit deletes ${deleted} of the branch's ${parentCount} files (${Math.round(100 * deleted / parentCount)}%); that is not an edit, that is the tree going away`);
  }
  return problems;
}

function counts(cwd, parent, rev) {
  const parentCount = countFiles(parent, cwd);
  const lines = git(['diff', '--name-status', parent, rev], cwd).split('\n').filter(Boolean);
  let added = 0, deleted = 0;
  for (const l of lines) {
    const f = l.split('\t')[0];
    if (f.startsWith('A')) added++; else if (f.startsWith('D')) deleted++;
  }
  return { parent, parentCount, added, deleted, rc: 0 };
}

function inspect(rev, cwd) {
  let parent;
  try { parent = git(['rev-parse', `${rev}^`], cwd).trim(); }
  catch { return { rc: 2, why: `${rev} has no parent: a root commit on a branch with history is the disconnection this refuses`, parentCount: 0, added: 0, deleted: 0 }; }
  return counts(cwd, parent, rev);
}

function inspectStaged(cwd) {
  let parent;
  try { parent = git(['rev-parse', 'HEAD'], cwd).trim(); }
  catch { return { rc: 2, why: 'there is no HEAD to compare the index against', parentCount: 0, added: 0, deleted: 0 }; }
  return counts(cwd, parent, null);
}

const args = process.argv.slice(2);
const at = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };

if (args.includes('--self-test')) {
  const dir = mkdtempSync(join(tmpdir(), 'shape-'));
  const run = (a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  let fails = 0;
  const check = (label, want, got) => { if (want === got) console.log(`ok    ${label}`); else { console.log(`FAIL  ${label}: wanted ${want}, got ${got}`); fails++; } };
  run(['init', '-q', '-b', 'main']);
  run(['config', 'user.email', 't@t']); run(['config', 'user.name', 't']);
  mkdirSync(join(dir, 'a'));
  for (let i = 0; i < 200; i++) writeFileSync(join(dir, 'a', `f${i}.txt`), 'x');
  run(['add', '-A']); run(['commit', '-qm', 'the tree']);
  writeFileSync(join(dir, 'a', 'new1.txt'), 'x'); writeFileSync(join(dir, 'a', 'new2.txt'), 'x');
  run(['add', '-A']); run(['commit', '-qm', 'a normal change']);
  check('a two-file change passes', 0, judge(inspect('HEAD', dir)).length);
  run(['checkout', '-q', '--orphan', 'disconnected']);
  run(['add', '-A']); run(['commit', '-qm', 'everything as new']);
  const r1 = inspect('HEAD', dir);
  check('an orphan commit on a branch with history is refused', 1, judge(r1).length ? 1 : 0);
  const msg = judge(r1).join(' | ');
  if (/no parent: a root commit on a branch with history is the disconnection/.test(msg)) console.log('ok    and it says why a root commit is the disconnection');
  else { console.log(`FAIL  the refusal does not name the root-commit case: ${msg}`); fails++; }
  run(['checkout', '-q', 'main']);
  for (let i = 0; i < 180; i++) writeFileSync(join(dir, 'a', `bulk${i}.txt`), 'x');
  run(['add', '-A']); run(['commit', '-qm', 'bulk']);
  const msg2 = judge(inspect('HEAD', dir)).join(' | ');
  if (/adds 180 files as new and the branch has 202 already/.test(msg2)) console.log('ok    a large add on a kept parent names both counts');
  else { console.log(`FAIL  a large add did not name both counts: ${msg2}`); fails++; }
  run(['reset', '-q', '--hard', 'HEAD~1']);
  run(['checkout', '-q', 'main']);
  for (let i = 0; i < 180; i++) rmSync(join(dir, 'a', `f${i}.txt`));
  run(['add', '-A']); run(['commit', '-qm', 'most of the tree goes away']);
  check('a commit that deletes most of the tree is refused', 1, judge(inspect('HEAD', dir)).length ? 1 : 0);
  rmSync(dir, { recursive: true, force: true });
  console.log(fails === 0 ? 'commit-shape self-test: PASS' : 'commit-shape self-test: FAIL');
  process.exit(fails === 0 ? 0 : 1);
}

const cwd = process.cwd();
const r = args.includes('--staged') ? inspectStaged(cwd) : inspect(at('rev', 'HEAD'), cwd);
if (r.rc === 2) {
  console.error(`REFUSED: ${r.why}`);
  console.error('         A root commit on a branch with history is how the tree got disconnected on 25 December.');
  process.exit(1);
}
const problems = judge(r);
if (problems.length) {
  for (const p of problems) console.error(`REFUSED: ${p}`);
  console.error(`         parent ${r.parent} holds ${r.parentCount} file(s); this commit adds ${r.added} and deletes ${r.deleted}.`);
  console.error('         A genuine replacement of the tree should say so in the commit and bypass with --no-verify, deliberately.');
  process.exit(1);
}
console.log(`commit-shape: ok (parent ${r.parentCount} file(s), added ${r.added}, deleted ${r.deleted})`);
