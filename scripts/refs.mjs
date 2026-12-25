#!/usr/bin/env node
/**
 * One way to read a branch, so a check cannot compare against a ref nobody fetched.
 *
 * THE DEFECT THIS EXISTS FOR, 25 December 2026. check-build-inputs resolved origin/source with
 * `rev-parse --verify`, which answers "does this ref resolve to a commit" and not "is this ref
 * current". Inside a tree whose origin/source was days old, both answers were the same to it, so it
 * reported
 *
 *     DISAGREE scholarships/index.json: present on main and absent from source
 *
 * for a file that origin/source holds, and refused a publish on it. check-ownership, check-mirror-time,
 * check-path-set and bank_tell_gate.py all resolved a branch the same way.
 *
 * THE RULE IS NOT ABOUT AGE. A quiet repository legitimately has an old tip and a busy one has a tip
 * that is already stale by the time you compare. The belief that failed is "this ref was fetched for
 * me". So a ref is trusted only when THIS RUN fetched it, at depth 1, and a fetch that fails is a
 * refusal rather than a fall back to whatever ref was lying around.
 *
 * usage:
 *   node scripts/refs.mjs --resolve origin/source        print the sha, exit 1 with a sentence if it cannot
 *   node scripts/refs.mjs --describe origin/source       "origin/source at 5dcec27, fetched this run"
 *   node scripts/refs.mjs --self-test                    prove a stale local ref is refreshed, not trusted
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** origin/source, refs/remotes/origin/source and source all name the branch `source`. */
export function branchOf(name) {
  const s = String(name).trim();
  const m = /(?:refs\/remotes\/)?(?:origin\/)?([A-Za-z0-9._\/-]+)$/.exec(s);
  return m ? m[1] : s;
}

function git(repo, args) {
  return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
}

/**
 * Fetch `name` into its own remote-tracking ref and return what was fetched.
 * Never returns a ref this run did not fetch; never falls back.
 */
export function freshRef(name, { repo = process.cwd(), remote = 'origin', depth = 1 } = {}) {
  const branch = branchOf(name);
  const ref = `refs/remotes/${remote}/${branch}`;
  try {
    git(repo, ['fetch', '--no-tags', `--depth=${depth}`, remote, `+refs/heads/${branch}:${ref}`]);
  } catch (e) {
    return { ok: false, ref, branch, error: `could not fetch ${branch} from ${remote}: ${String(e.stderr || e.message).split('\n').filter(Boolean)[0] || 'fetch failed'}` };
  }
  let sha;
  try {
    sha = git(repo, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).trim();
  } catch {
    return { ok: false, ref, branch, error: `${remote}/${branch} did not resolve to a commit after fetching it` };
  }
  return { ok: true, ref, branch, sha, fetchedAt: new Date().toISOString() };
}

/** The sentence a check prints, so a reader can see which commit it compared. */
export function describe(resolved) {
  return `${resolved.ref} at ${resolved.sha.slice(0, 7)}, fetched this run`;
}

/** Resolve several, and hand back the ones that failed so a caller can refuse in one sentence. */
export function freshRefs(names, opts = {}) {
  const out = new Map();
  const failed = [];
  for (const name of names) {
    const r = freshRef(name, opts);
    out.set(name, r);
    if (!r.ok) failed.push(r.error);
  }
  return { resolved: out, failed };
}

function selfTest() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'refs-selftest-'));
  const remote = path.join(dir, 'remote.git');
  const work = path.join(dir, 'work');
  const clone = path.join(dir, 'clone');
  const run = (cwd, args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const problems = [];
  try {
    run(dir, ['init', '--bare', '-q', remote]);
    run(dir, ['clone', '-q', remote, work]);
    run(work, ['config', 'user.email', 't@example.com']);
    run(work, ['config', 'user.name', 't']);
    fs.writeFileSync(path.join(work, 'a.txt'), 'one\n');
    run(work, ['add', '-A']);
    run(work, ['commit', '-q', '-m', 'first']);
    run(work, ['branch', '-M', 'source']);
    run(work, ['push', '-q', 'origin', 'source']);
    const firstSha = run(work, ['rev-parse', 'HEAD']).trim();

    run(dir, ['clone', '-q', '-b', 'source', remote, clone]);

    fs.writeFileSync(path.join(work, 'b.txt'), 'two\n');
    run(work, ['add', '-A']);
    run(work, ['commit', '-q', '-m', 'second']);
    run(work, ['push', '-q', 'origin', 'source']);
    const secondSha = run(work, ['rev-parse', 'HEAD']).trim();

    const staleSha = run(clone, ['rev-parse', 'origin/source']).trim();
    if (staleSha !== firstSha) problems.push('the fixture did not leave the clone with a stale origin/source');
    try { run(clone, ['rev-parse', '--verify', '--quiet', 'origin/source^{commit}']); } catch { problems.push('rev-parse --verify rejected the stale ref, so the fixture does not reproduce the defect'); }

    const r = freshRef('origin/source', { repo: clone });
    if (!r.ok) problems.push(`freshRef failed on a healthy remote: ${r.error}`);
    else {
      if (r.sha !== secondSha) problems.push(`freshRef returned ${r.sha.slice(0, 7)}, expected the remote tip ${secondSha.slice(0, 7)}`);
      if (r.sha === staleSha) problems.push('freshRef returned the stale local ref');
      if (!/fetched this run/.test(describe(r))) problems.push('describe() does not say the ref was fetched');
      if (!describe(r).includes(r.sha.slice(0, 7))) problems.push('describe() does not name the commit');
    }

    const bad = freshRef('origin/does-not-exist', { repo: clone });
    if (bad.ok) problems.push('freshRef accepted a branch that does not exist on the remote');
    else if (!/could not fetch/.test(bad.error)) problems.push(`freshRef's refusal does not say what failed: ${bad.error}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (problems.length) {
    for (const p of problems) console.error('refs: SELF-TEST FAILED - ' + p);
    return 1;
  }
  console.log('refs: self-test passes - a stale local ref is refreshed, the fetched sha is the remote tip, and an unknown branch is refused');
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  if (process.argv.includes('--self-test')) process.exit(selfTest());
  const i = process.argv.indexOf('--resolve');
  const j = process.argv.indexOf('--describe');
  if (i > 0 || j > 0) {
    const name = process.argv[(i > 0 ? i : j) + 1];
    const r = freshRef(name);
    if (!r.ok) { console.error(`refs: ${r.error}`); process.exit(1); }
    console.log(i > 0 ? r.sha : describe(r));
    process.exit(0);
  }
  console.error('usage: node scripts/refs.mjs --resolve <ref> | --describe <ref> | --self-test');
  process.exit(2);
}
