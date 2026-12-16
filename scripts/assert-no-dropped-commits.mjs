#!/usr/bin/env node
/* A rebase or cherry-pick must not lose work.
 *
 * The failure this exists for, 16 December: a rebase was done against a stale idea of the tip, the
 * result dropped commits that had been on the branch, and the only reason anyone noticed was that
 * three lanes read three different shas. Shas are the wrong thing to compare across a rebase - a
 * rebase rewrites them by definition - so this compares the SUBJECTS of the commits near the tip
 * before the operation against the subjects in the result's history. A subject that was there and is
 * not there afterwards is a commit that disappeared, and that stops the caller.
 *
 * Usage, after any rebase or cherry-pick in a publish path:
 *   node scripts/assert-no-dropped-commits.mjs --before <sha-or-ref-before> --after HEAD
 * --window sets how far back the "before" set is read (default 40). Exit 1 means something was lost.
 */
import { execFileSync } from 'node:child_process';
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const before = arg('before'), after = arg('after', 'HEAD');
const window = Number(arg('window', '40'));
if (!before) { console.error('FAIL --before <sha-or-ref> is required: this asserts a specific operation lost nothing'); process.exit(1); }
const log = (rev, n) => execFileSync('git', ['log', `-n${n}`, '--format=%s', rev], { encoding: 'utf8' }).split('\n').filter(Boolean);
let beforeSubjects, afterSubjects;
try { beforeSubjects = log(before, window); } catch { console.error(`FAIL cannot read ${before}`); process.exit(1); }
try { afterSubjects = log(after, window * 5); } catch { console.error(`FAIL cannot read ${after}`); process.exit(1); }
const have = new Set(afterSubjects);
const missing = beforeSubjects.filter((s) => !have.has(s));
if (missing.length) {
  console.error(`FAIL ${missing.length} commit(s) that were in ${before} are not in ${after}:`);
  for (const m of missing) console.error(`  - ${m}`);
  console.error('The operation dropped work. Put it back by re-applying or cherry-picking it onto the tip; do not force-push and do not reconstruct it by hand.');
  process.exit(1);
}
console.log(`ok: all ${beforeSubjects.length} subject(s) from ${before} are still in ${after}`);
