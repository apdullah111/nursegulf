#!/usr/bin/env node
/**
 * What commit is this copy of the repository? Ask the copy, and refuse when it cannot say.
 *
 * THE GAP THIS CLOSES (25 December 2026). Three checks read a tree outside the repository - the
 * publish tree at /downloads/pub, the cf-root build tree at /downloads/root-tree, and the audit block
 * at /downloads/block - and every one of them treated the directory it was pointed at as "the tree
 * this run made". Nothing in the check could tell a copy made a minute ago from one left behind by a
 * run that stopped, which is the same defect as a stale ref one layer out: the input is believed
 * rather than asked.
 *
 * THE PATTERN ALREADY EXISTED in scripts/record-cycle-dirt.py and scripts/check-tree-clean.mjs: a
 * record names the tree and the HEAD it was made at, and the check refuses a record made elsewhere.
 * This is that rule, made available to every reader of a copy.
 *
 * usage:
 *   node scripts/copy-id.mjs --dir /downloads/pub          "pub at 5dcec27 (source), clean, 4 minutes old"
 *   node scripts/copy-id.mjs --dir DIR --expect <sha>      exit 1 when the copy is not at <sha>
 *   node scripts/copy-id.mjs --self-test
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function git(dir, args) {
  return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 }).trim();
}

/**
 * The identity of a copy: the commit it is at, the branch, whether it has uncommitted changes, and how
 * long ago that commit was made. `ok:false` when the directory is not a git tree at all - a copy that
 * cannot say what it is is not a copy of anything in particular.
 */
export function copyIdentity(dir) {
  if (!fs.existsSync(dir)) return { ok: false, dir, error: `${dir} does not exist` };
  try {
    const head = git(dir, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']);
    const branch = git(dir, ['rev-parse', '--abbrev-ref', 'HEAD']) || '(detached)';
    const dirty = Boolean(git(dir, ['status', '--porcelain', '--untracked-files=no']));
    const when = git(dir, ['log', '-1', '--format=%cI', 'HEAD']);
    return { ok: true, dir, head, branch, dirty, when };
  } catch (e) {
    return { ok: false, dir, error: `${dir} is not a git tree, so its commit cannot be named (${String(e.stderr || e.message).split('\n')[0]})` };
  }
}

/** "pub at 5dcec27 (source), clean, committed 2026-12-25T10:44:12+02:00" */
export function describeCopy(id) {
  if (!id.ok) return `${id.dir}: UNKNOWN COPY (${id.error})`;
  return `${path.basename(id.dir)} at ${id.head.slice(0, 7)} (${id.branch}), ${id.dirty ? 'DIRTY' : 'clean'}, committed ${id.when}`;
}

function selfTest() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'copy-id-'));
  const problems = [];
  const run = (cwd, args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const repo = path.join(dir, 'repo');
    fs.mkdirSync(repo);
    run(repo, ['init', '-q']);
    run(repo, ['config', 'user.email', 't@example.com']);
    run(repo, ['config', 'user.name', 't']);
    fs.writeFileSync(path.join(repo, 'a.txt'), 'one\n');
    run(repo, ['add', '-A']);
    run(repo, ['commit', '-q', '-m', 'first']);
    const first = run(repo, ['rev-parse', 'HEAD']).trim();

    const id = copyIdentity(repo);
    if (!id.ok) problems.push(`a real git tree was reported as unknown: ${id.error}`);
    else {
      if (id.head !== first) problems.push('the identity does not name the commit the copy is at');
      if (id.dirty) problems.push('a clean copy was reported dirty');
      if (!describeCopy(id).includes(first.slice(0, 7))) problems.push('describeCopy does not name the commit');
    }

    fs.writeFileSync(path.join(repo, 'a.txt'), 'changed\n');
    const dirty = copyIdentity(repo);
    if (dirty.ok && !dirty.dirty) problems.push('a modified copy was reported clean');

    const plain = path.join(dir, 'plain');
    fs.mkdirSync(plain);
    const unknown = copyIdentity(plain);
    if (unknown.ok) problems.push('a directory that is not a git tree was given an identity');
    else if (!/not a git tree/.test(unknown.error)) problems.push(`the refusal does not say why: ${unknown.error}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (problems.length) {
    for (const p of problems) console.error('copy-id: SELF-TEST FAILED - ' + p);
    return 1;
  }
  console.log('copy-id: self-test passes - a copy is named by its commit and dirty state, and a directory that is not a git tree is refused');
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  if (process.argv.includes('--self-test')) process.exit(selfTest());
  const i = process.argv.indexOf('--dir');
  if (i < 0) { console.error('usage: node scripts/copy-id.mjs --dir DIR [--expect <sha>]'); process.exit(2); }
  const id = copyIdentity(process.argv[i + 1]);
  const e = process.argv.indexOf('--expect');
  if (!id.ok) { console.error(`copy-id: ${id.error}`); process.exit(2); }
  console.log(describeCopy(id));
  if (e > 0) {
    const want = process.argv[e + 1];
    if (!id.head.startsWith(want)) {
      console.error(`copy-id: REFUSED - the copy is at ${id.head.slice(0, 7)}, not at ${want.slice(0, 7)}; it is not the tree this run made`);
      process.exit(1);
    }
  }
  process.exit(0);
}
