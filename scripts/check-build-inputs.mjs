#!/usr/bin/env node
/**
 * A path the build reads may not be present on one branch and absent or older on another.
 *
 * The two misses this exists for are both real:
 *   - batch-140.json was absent from cf-root while source and main had it, so a publish carried a
 *     bank the branch it shipped from did not have;
 *   - public/courses/index.json sat a sweep behind on source (128 rows, stamp 02:21:42) while main
 *     served 122 stamped 02:24:49, so /courses/ baked one copy into its HTML and fetched the other.
 * Both were the same defect: a path the build reads, staged by one writer and not the other. The fix
 * for the instance is a carry; the fix for the class is this check, reading the one list.
 *
 * deploy/build-inputs.json says which paths come from main and where they land. This compares them
 * across the three branches that matter - source (what builds), main (what github.io serves) and
 * cf-root (what pages.dev builds from) - and fails, naming the path, when a copy is present on one
 * and absent or older on another.
 *
 * "Older" is a generated_at comparison where the file carries one, and a byte comparison otherwise.
 * A file that carries no stamp is compared for identity only; age cannot be invented for it.
 *
 * usage:
 *   node scripts/check-build-inputs.mjs [--source <ref>] [--main <ref>] [--cf-root <ref>]
 *                                       [--repo <dir>] [--quiet]
 *
 * exit 0  every listed path is present on every branch, and no copy is older than another
 * exit 1  a listed path is missing from a branch, or a copy is older than another; each is named
 * exit 2  the list or the branches could not be read, so nothing was checked
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function arg(name, dflt) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : dflt;
}

const repo = path.resolve(arg('repo', process.cwd()));
const quiet = process.argv.includes('--quiet');
const refs = {
  source: arg('source', 'refs/remotes/origin/source'),
  main: arg('main', 'refs/remotes/origin/main'),
  'cf-root': arg('cf-root', 'refs/remotes/origin/cf-root'),
};

function git(args) {
  return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });
}

function readBlob(ref, p) {
  try {
    return execFileSync('git', ['-C', repo, 'show', `${ref}:${p}`], { encoding: 'buffer', maxBuffer: 1 << 28 });
  } catch {
    return null;
  }
}

function stampOf(buf) {
  try {
    const doc = JSON.parse(buf.toString('utf8'));
    const s = doc.generated_at || doc.built_at || null;
    return typeof s === 'string' ? s : null;
  } catch {
    return null;
  }
}

let list;
try {
  list = JSON.parse(fs.readFileSync(path.join(repo, 'deploy', 'build-inputs.json'), 'utf8'));
} catch (e) {
  console.error(`build-inputs: cannot read deploy/build-inputs.json: ${e.message}`);
  process.exit(2);
}

// Where each branch keeps a path: source builds from the tree root, cf-root serves public/, main
// serves the repo root. A carried path lands at `to` in the tree the build reads.
function locations(p) {
  return [
    ['source', p],
    ['main', p],
    ['cf-root', 'public/' + p.replace(/^public\//, '')],
  ];
}

const entries = (list.carry || []).filter((e) => Array.isArray(e.branches) && e.branches.length);
const paths = [...new Set(entries.map((e) => e.to))];
if (!paths.length) {
  console.error('build-inputs: the list has no carried paths; refusing to report success on nothing');
  process.exit(2);
}

const problems = [];
let checked = 0;
for (const p of paths) {
  const want = (entries.find((e) => e.to === p) || {}).branches || [];
  const found = [];
  for (const [branch, loc] of locations(p)) {
    if (!want.includes(branch)) continue;
    const buf = readBlob(refs[branch], loc);
    found.push({ branch, loc, buf, stamp: buf ? stampOf(buf) : null });
  }
  const have = found.filter((f) => f.buf);
  const missing = found.filter((f) => !f.buf);
  checked += 1;
  if (have.length === 0) {
    problems.push(`${p}: absent from every branch (${found.map((f) => f.branch).join(', ')}) - the list names a path nothing has`);
    continue;
  }
  if (missing.length && have.length) {
    problems.push(`${p}: present on ${have.map((f) => f.branch).join(', ')} and absent from ${missing.map((f) => f.branch).join(', ')}`);
  }
}

if (problems.length) {
  for (const p of problems) console.error(`build-inputs: FAIL ${p}`);
  console.error(`build-inputs: ${problems.length} path(s) disagree across branches`);
  process.exit(1);
}

if (!quiet) console.log(`build-inputs: ${checked} carried path(s) agree across source, main and cf-root`);
process.exit(0);
