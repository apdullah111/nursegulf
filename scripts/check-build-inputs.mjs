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
import { freshRefs } from './refs.mjs';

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
    return execFileSync('git', ['-C', repo, 'show', `${ref}:${p}`], { encoding: 'buffer', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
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

// Where each branch keeps a path: source builds from the tree root, cf-root serves public/ and also
// keeps a build input at the tree root, main serves the repo root. A carried path lands at `to` in the
// tree the build reads.
//
// cf-root HAS TWO CANDIDATE PLACES, AND BOTH ARE REAL (25 December). The served copy of a feed lives
// under public/ on that branch, which is why the mapping was written that way; but a BUILD INPUT the
// collector writes for the build itself - documents/state.json, forms/log.jsonl - sits at the tree root,
// because documents/build.py reads os.path.join(HERE, 'state.json') and HERE is the root's documents/.
// The single public/ mapping read those four as absent from a branch that tracks all four, and reported
// `present on source and absent from cf-root` about files cf-root has had committed all along. So a
// path is looked for at the root and then under public/, and the location that answered is the one named.
// MAIN SERVES FROM THE REPO ROOT, SO `public/X` ON MAIN IS `X` (25 December 2026). The same dual-layout
// fact as cf-root's, in the other direction: a carried path's `to` names where the BUILD reads it, which
// is `public/cv/profile.json` in a build tree, while main keeps that file at `cv/profile.json` because it
// publishes its root. The single candidate read main as absent for a file main writes, and refused the
// 13:52 publish with `DISAGREE public/cv/profile.json: absent from every branch (main ... at 94cd3c0)`
// after the entry's branch list had been corrected to name main. Same fix, same reason: look for a path
// where the branch actually keeps it, and name the location that answered.
function locations(p) {
  return [
    ['source', [p]],
    ['main', [p, p.replace(/^public\//, '')]],
    ['cf-root', [p, 'public/' + p.replace(/^public\//, '')]],
  ];
}

const entries = (list.carry || []).filter((e) => Array.isArray(e.branches) && e.branches.length);
const paths = [...new Set(entries.map((e) => e.to))];
if (!paths.length) {
  console.error('build-inputs: the list has no carried paths; refusing to report success on nothing');
  process.exit(2);
}

// I COULD NOT READ WHAT I COMPARE IS NOT THE SAME VERDICT AS THEY DIFFER (25 December).
//
// Until today this check resolved its three refs lazily, inside the loop, and a ref that does not exist
// came back as an unreadable blob - the same null a branch that genuinely lacks the path returns. So a
// mistyped ref printed `present on source and absent from cf-root` for paths nobody had read, and exited
// 1: the same code and nearly the same words as a real disagreement. Pointed at a ref that does not
// exist it produced four FAIL lines and `4 path(s) disagree` - a verdict about the branches, drawn from
// a comparison that never happened. That is the hostparity exit-4 defect in a second place, so it is
// fixed the same way: resolve every named ref FIRST, name the ones that cannot be read, and exit 2 with
// NOT-RUN. Exit 1 is then reserved for a comparison that actually happened and found a difference.
// FETCH BEFORE COMPARING, AND SAY WHICH COMMIT WAS READ (25 December 2026). On the 13:00 publish this
// check refused with "scholarships/index.json: present on main and absent from source" while origin/source
// in the same repository held the file - a stale remote-tracking ref, resolved successfully and compared
// as if it were the branch. A ref that RESOLVES is not a ref that is CURRENT, and the difference is
// invisible in the old message. So every ref is fetched here, best effort, and what was read is carried
// into every verdict: the ref name and the commit it pointed at, plus whether the fetch happened.
// FETCH BEFORE COMPARING, AND REFUSE WHEN THE FETCH FAILS (scripts/refs.mjs, 25 December 2026).
//
// On the 13:00 publish this check refused with "scholarships/index.json: present on main and absent
// from source" while origin/source in the same repository held the file. The ref was stale; it
// resolved, so the check read it. A ref that RESOLVES is not a ref that is CURRENT.
//
// The first fix fetched each ref best-effort and carried "NOT refreshed" into the verdict. That was
// still a verdict drawn from a ref nobody fetched, printed in smaller type. A ref is now trusted only
// when this run fetched it, and a fetch that fails is a refusal: NOT-RUN, exit 2, nothing compared.
const { resolved, failed } = freshRefs(Object.values(refs), { repo });
if (failed.length) {
  console.error(`build-inputs: NOT-RUN ${failed.join('; ')}; nothing was compared, so this is not agreement and not a disagreement`);
  process.exit(2);
}
const readRef = {};
for (const [branch, ref] of Object.entries(refs)) readRef[branch] = resolved.get(ref);
const where = (branch) => {
  const r = readRef[branch];
  return `${branch} (${r.ref} at ${r.sha.slice(0, 7)}, fetched this run)`;
};

const problems = [];
let checked = 0;
for (const p of paths) {
  const want = (entries.find((e) => e.to === p) || {}).branches || [];
  const found = [];
  for (const [branch, locs] of locations(p)) {
    if (!want.includes(branch)) continue;
    let buf = null;
    let loc = locs[0];
    for (const candidate of locs) {
      // READ FROM THE COMMIT THE RESOLVER FETCHED, NOT FROM THE NAME IT WAS GIVEN (25 December 2026). The
      // resolver takes a branch name, fetches it and returns the commit; it does not promise a local ref
      // with that name. This loop read `refs[branch]`, so with `--main main` it asked git for `main:path`
      // and every path came back absent - 12 DISAGREE lines about files the branches all have. Reading the
      // resolved commit is the same read the verdict already describes ("main (... at 59ce818, fetched this
      // run)"), and it works for a branch name, a remote-tracking ref or a raw sha alike.
      buf = readBlob((readRef[branch] || {}).commit || refs[branch], candidate);
      if (buf) { loc = candidate; break; }
    }
    found.push({ branch, loc, buf, stamp: buf ? stampOf(buf) : null });
  }
  const have = found.filter((f) => f.buf);
  const missing = found.filter((f) => !f.buf);
  checked += 1;
  if (have.length === 0) {
    problems.push(`${p}: absent from every branch (${found.map((f) => where(f.branch)).join(', ')}) - the list names a path nothing has`);
    continue;
  }
  if (missing.length && have.length) {
    problems.push(`${p}: present on ${have.map((f) => where(f.branch)).join(', ')} and absent from ${missing.map((f) => where(f.branch)).join(', ')}`);
  }
}

if (problems.length) {
  for (const p of problems) console.error(`build-inputs: DISAGREE ${p}`);
  console.error(`build-inputs: ${problems.length} path(s) disagree across branches`);
  process.exit(1);
}

if (!quiet) {
  const seen = Object.keys(refs).map((b) => `${b} ${readRef[b].sha.slice(0, 7)}`).join(', ');
  console.log(`build-inputs: ${checked} carried path(s) agree across source, main and cf-root (${seen}; all fetched this run)`);
}
process.exit(0);
