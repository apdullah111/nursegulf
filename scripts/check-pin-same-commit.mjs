#!/usr/bin/env node
/**
 * A commit that changes a pinned file carries its pin in the same commit.
 *
 * scripts/mirror-copies.json records, for every file that lives in more than one place, the
 * sha256 that all its copies must equal. check-mirror-copies.mjs reads the TREE and refuses a
 * build when a copy disagrees. That is the last line, and on 22 December it caught a real
 * commit: the write-guard patch changed package.json (build:site gained a step) and
 * mirror-copies.json still held the old hash, so the next build stopped with
 *
 *   mirror-copies: FAIL the build definition: the copies of one file disagree
 *
 * and the fix was one line, in its own commit (5fc13e9f4). The tree check was right and the
 * build was right to stop, but the commit that broke it was already two commits back and CI
 * was green: nothing read the commit itself.
 *
 * This reads the commit. For every pair in mirror-copies.json, if any of its paths changed in
 * the commit, then mirror-copies.json must have changed in that same commit AND the hash
 * recorded at that commit must be the hash of the authoritative copy at that commit. The pin
 * is part of the change, not a follow-up to it - the same shape as every other defect this
 * week, where a record and the thing it describes moved at different times.
 *
 * AN INTENTIONAL PAIR HAS NO PIN TO CARRY, and until 22 December this check did not know that. The
 * pin file declares some paths MEANT to differ between the trees, with a recorded reason and a null
 * sha256, and check-mirror-copies.mjs skips exactly those by design. This check demanded a sha256 for
 * them anyway, and null never equals a hash, so it refused every commit that touched a declared path
 * - seven of them: .gitignore, index.html, documents/index.html, forms/index.html, forms/state.json,
 * forms-recheck.trigger, scripts/duplicate-stems-baseline.json. The case that found it was a commit
 * that added one line to .gitignore, which could not land on source at all.
 *
 * The bounds, written here because a skip that cannot be seen becomes a hole:
 *   one    skip only when the pin is null AND the intentional declaration is present AND its why is
 *          non-empty. A null pin with no recorded reason still fails: "we meant to" with no reason is
 *          how a declaration becomes a silencer.
 *   two    if an intentional pair ever gains a sha256, the strict rule applies to it again by itself.
 *          Intentional is a state, not an exemption.
 *   three  every skip is printed with the pair, the paths it covered and the recorded reason.
 *
 * usage:
 *   node scripts/check-pin-same-commit.mjs --commit <sha>
 *   node scripts/check-pin-same-commit.mjs --range <base>..<head>
 *
 * exit 0  every commit carries the pins its changes need
 * exit 1  a commit changed a pinned file without updating its pin in the same commit
 * exit 2  the commit range or the pin file could not be read, so nothing could be checked
 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';

const PIN_FILE = 'scripts/mirror-copies.json';

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : null;
}

function git(args) {
  return execFileSync('git', args, { encoding: 'buffer', maxBuffer: 1 << 28 });
}

function sha(commit, path) {
  try {
    return crypto.createHash('sha256').update(git(['show', `${commit}:${path}`])).digest('hex');
  } catch {
    return null;
  }
}

function changedPaths(commit) {
  const out = git(['show', '--pretty=format:', '--name-only', commit]).toString('utf8');
  return out.split('\n').map((s) => s.trim()).filter(Boolean);
}

function pairsAt(commit) {
  const raw = sha(commit, PIN_FILE);
  if (!raw) return null;
  try {
    const doc = JSON.parse(git(['show', `${commit}:${PIN_FILE}`]).toString('utf8'));
    return Array.isArray(doc.pairs) ? doc.pairs : null;
  } catch {
    return null;
  }
}

function checkCommit(commit) {
  const changed = changedPaths(commit);
  const pairs = pairsAt(commit);
  if (!pairs) {
    console.log(`pin: cannot read ${PIN_FILE} at ${commit.slice(0, 9)} - nothing checked for it`);
    return { problems: [], unreadable: true, skips: [] };
  }
  const pinTouched = changed.includes(PIN_FILE);
  const problems = [];
  const skips = [];
  for (const pair of pairs) {
    const touched = pair.paths.filter((p) => changed.includes(p));
    if (!touched.length) continue;
    // Bounds one and two: an intentional pair with a null pin and a recorded reason is skipped; with
    // no reason it fails, and with a sha it is checked like any other pair.
    // A pair with no pin either omits sha256 or records it as null; both mean 'no pin to carry',
    // and the FAIL message this check used to print said 'recorded undefined' precisely because
    // the omitted form is the one the pin file uses.
    if (pair.intentional === true && pair.sha256 == null) {
      const why = typeof pair.why === 'string' ? pair.why.trim() : '';
      if (!why) {
        problems.push(
          `${commit.slice(0, 9)} changes ${touched.join(', ')} (pair "${pair.name}") and the pair is ` +
          'declared intentional with no recorded reason: a null pin needs a why, or the declaration ' +
          'silences the check it was meant to explain'
        );
        continue;
      }
      // Bound three: printed, with its paths and its reason.
      skips.push(`${pair.name} [${touched.join(', ')}]: intentional, no pin by design - ${why}`);
      continue;
    }
    if (!pinTouched) {
      problems.push(
        `${commit.slice(0, 9)} changes ${touched.join(', ')} (pair "${pair.name}") and does not touch ${PIN_FILE}: ` +
        `the pin is part of the change, so put the new sha256 in the same commit`
      );
      continue;
    }
    const authoritative = pair.authoritative && pair.paths.includes(pair.authoritative)
      ? pair.authoritative
      : pair.paths[0];
    const actual = sha(commit, authoritative);
    if (actual && pair.sha256 !== actual) {
      problems.push(
        `${commit.slice(0, 9)} changes ${touched.join(', ')} (pair "${pair.name}") and its pin is stale: ` +
        `recorded ${String(pair.sha256).slice(0, 12)}..., ${authoritative} is ${actual.slice(0, 12)}...`
      );
    }
  }
  return { problems, unreadable: false, skips };
}

function commitsIn(range) {
  const out = git(['rev-list', '--reverse', range]).toString('utf8');
  return out.split('\n').map((s) => s.trim()).filter(Boolean);
}

function main() {
  const one = arg('commit');
  const range = arg('range');
  if (!one && !range) {
    console.error('usage: node scripts/check-pin-same-commit.mjs --commit <sha> | --range <base>..<head>');
    return 2;
  }
  let commits;
  try {
    commits = one ? [git(['rev-parse', one]).toString('utf8').trim()] : commitsIn(range);
  } catch (e) {
    console.error(`pin: cannot resolve ${one || range}: ${e.message}`);
    return 2;
  }
  if (!commits.length) {
    console.log('pin: no commits in range; nothing to check');
    return 0;
  }
  const problems = [];
  const skips = [];
  let unreadable = 0;
  for (const c of commits) {
    const r = checkCommit(c);
    if (r.unreadable) unreadable += 1;
    problems.push(...r.problems);
    skips.push(...r.skips.map((k) => `${c.slice(0, 9)} skipped pair ${k}`));
  }
  for (const k of skips) console.log(`pin: ${k}`);
  if (problems.length) {
    for (const p of problems) console.error(`pin: FAIL ${p}`);
    console.error(`pin: ${problems.length} commit(s) change a pinned file without its pin`);
    return 1;
  }
  console.log(`pin: ${commits.length} commit(s) checked, every pinned change carries its pin` +
    (skips.length ? `; ${skips.length} intentional change(s) skipped above, each with its reason` : '') +
    (unreadable ? ` (${unreadable} could not be read)` : ''));
  return unreadable ? 2 : 0;
}

process.exit(main());
