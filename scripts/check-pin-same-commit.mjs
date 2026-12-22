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
    return { problems: [], unreadable: true };
  }
  const pinTouched = changed.includes(PIN_FILE);
  const problems = [];
  for (const pair of pairs) {
    const touched = pair.paths.filter((p) => changed.includes(p));
    if (!touched.length) continue;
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
  return { problems, unreadable: false };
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
  let unreadable = 0;
  for (const c of commits) {
    const r = checkCommit(c);
    if (r.unreadable) unreadable += 1;
    problems.push(...r.problems);
  }
  if (problems.length) {
    for (const p of problems) console.error(`pin: FAIL ${p}`);
    console.error(`pin: ${problems.length} commit(s) change a pinned file without its pin`);
    return 1;
  }
  console.log(`pin: ${commits.length} commit(s) checked, every pinned change carries its pin` +
    (unreadable ? ` (${unreadable} could not be read)` : ''));
  return unreadable ? 2 : 0;
}

process.exit(main());
