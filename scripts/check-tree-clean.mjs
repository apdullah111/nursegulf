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
 * WHAT IS EXCUSED, AND BY WHOM. Nothing is excused by a list anyone maintains. The cycle that produced
 * the dirt records it: carry-before-build.py records every file it wrote with its sha256, and the build
 * records the tracked paths it left modified, into one record beside the build marker. The check asks
 * one question - is every modified tracked path in that record, with the hash the cycle left - and
 * refuses anything else, naming it. There is no union of allowances and no permissive branch, because a
 * path the carry writes and the build then rewrites is exactly the case a second allowance would wave
 * through.
 *
 * A record belongs to a run, not to a file. It names the tree and the HEAD it was made at, and a record
 * for another tree, another HEAD, or one the build never completed is not a record at all. With no
 * record, a clean tree passes and a dirty tree refuses everything it finds, saying that nothing is
 * excused rather than listing paths as though it knew which of them were expected.
 *
 * usage:
 *   node scripts/check-tree-clean.mjs [--tree <dir>] [--cycle-record <file>]
 *
 * exit 0  the tree is clean, or clean apart from what the recorded cycle wrote
 * exit 1  the tree has modified tracked files the record does not account for; they are named
 * exit 2  the tree could not be read, so nothing was checked
 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function arg(name, dflt) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : dflt;
}

const tree = path.resolve(arg('tree', process.cwd()));
const cycleRecordPath = arg('cycle-record', null);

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

// The record the last cycle left, if it left a usable one. Anything that makes it not about THIS tree at
// THIS HEAD makes it no record at all - a stale record would excuse someone else's change on a path the
// build happened to touch last time, which is the defect this check exists to catch.
let record = null;
let recordWhy = 'no --cycle-record was given';
if (cycleRecordPath) {
  let raw = null;
  try {
    raw = JSON.parse(fs.readFileSync(cycleRecordPath, 'utf8'));
  } catch (e) {
    recordWhy = `there is no record at ${cycleRecordPath}`;
  }
  if (raw) {
    const head = git(['rev-parse', 'HEAD']).trim();
    if (path.resolve(String(raw.tree || '')) !== tree) {
      recordWhy = `the record describes ${raw.tree}, not ${tree}`;
    } else if (String(raw.head || '') !== head) {
      recordWhy = `the record was made at ${String(raw.head || '(unnamed)').slice(0, 9)} and this tree is at ${head.slice(0, 9)}`;
    } else if (raw.complete !== true) {
      recordWhy = 'the cycle that wrote the record never completed';
    } else {
      record = raw;
    }
  }
}

const written = new Map();
for (const w of (record && Array.isArray(record.written) ? record.written : [])) {
  if (w && typeof w.path === 'string') written.set(w.path, w);
}

function sha256Of(file) {
  try {
    return crypto.createHash('sha256').update(fs.readFileSync(path.join(tree, file))).digest('hex');
  } catch (e) {
    return null;
  }
}

const modified = [];
const untracked = [];
const excused = [];
for (const line of status.split('\n')) {
  if (!line.trim()) continue;
  const code = line.slice(0, 2);
  const p = line.slice(3).trim().replace(/^"|"$/g, '');
  if (code === '??') { untracked.push(p); continue; }
  if (written.has(p)) {
    const entry = written.get(p);
    // A path the carry PRUNED is in the record as a deletion, because removing a tracked file the build
    // no longer reads is part of what the cycle did; it is excused only while it is still absent.
    if (entry.deleted === true) {
      if (!fs.existsSync(path.join(tree, p))) { excused.push(p); continue; }
      modified.push(`${p} (${code.trim()}) was deleted by the cycle and is present again`);
      continue;
    }
    const now = sha256Of(p);
    if (now && now === entry.sha256) { excused.push(p); continue; }
    modified.push(`${p} (${code.trim()}) changed after the cycle wrote it: record ${String(entry.sha256).slice(0, 12)}, now ${String(now).slice(0, 12)}`);
    continue;
  }
  modified.push(`${p} (${code.trim()})`);
}

if (modified.length) {
  console.error(`tree-clean: REFUSED - ${tree} has ${modified.length} modified tracked file(s) that a build or publish would serve:`);
  for (const m of modified.slice(0, 40)) console.error(`  ${m}`);
  if (modified.length > 40) console.error(`  ... and ${modified.length - 40} more`);
  if (record) {
    console.error(`tree-clean: the cycle recorded ${written.size} path(s), and these are not among them or no longer match what it wrote. Commit them, restore them, or find who wrote them. Nothing was built or published.`);
  } else {
    console.error(`tree-clean: ${recordWhy}, so nothing is excused. Nothing was built or published.`);
  }
  process.exit(1);
}

console.log(`tree-clean: ${tree} is clean` +
  (excused.length ? `; ${excused.length} path(s) are what the recorded cycle wrote` : '') +
  (untracked.length ? `; ${untracked.length} untracked path(s) ignored` : ''));
process.exit(0);
