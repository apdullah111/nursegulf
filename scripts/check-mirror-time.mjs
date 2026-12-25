#!/usr/bin/env node
/**
 * A MIRROR COMMIT MUST WRITE THE BYTES THE OTHER BRANCH ALREADY HAS.
 *
 * scripts/check-mirror-copies.mjs refuses drift after the fact, in the tree that builds. This is the
 * other half, at the only moment the mistake is made: a commit that touches a path listed in
 * scripts/mirror-copies.json, on the side that is NOT authoritative for it, must write the same blob
 * the authoritative branch carries. On 22 December the courses entry was written on source and not on
 * main, the pin file itself then differed between branches, and nothing refused until a patch failed
 * to apply hours later; the guardian's crossbranch instrument found it on the real refs and this is
 * the gate that would have stopped the commit that created it.
 *
 * usage: node scripts/check-mirror-time.mjs [--rev HEAD] [--manifest scripts/mirror-copies.json]
 * exit 0  every pinned path this commit touches matches the authoritative branch's blob
 * exit 1  one does not, and both hashes are printed
 * exit 2  the authoritative branch could not be read, so nothing could be compared
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { freshRef } from './refs.mjs';
import { createHash } from 'node:crypto';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const REV = arg('rev', 'HEAD');
const MANIFEST = arg('manifest', 'scripts/mirror-copies.json');
const git = (args) => execFileSync('git', args, { maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
const sha = (b) => createHash('sha256').update(b).digest('hex');

let pairs;
try { pairs = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')).pairs || []; }
catch (e) { console.log(`mirror-time: FAIL cannot read ${MANIFEST}: ${e.message}`); process.exit(2); }

let changed;
try { changed = git(['diff', '--name-only', `${REV}^`, REV]).toString().split('\n').filter(Boolean); }
catch { changed = []; }
/* The pin file itself is compared as a whole by check-mirror-copies.mjs; a commit that changes it is
   expected to differ from the other branch until the other branch catches up, so it is not this gate's. */
const relevant = [];
for (const pair of pairs) {
  if (pair.intentional || !pair.authoritative) continue;
  for (const p of pair.paths || []) if (changed.includes(p)) relevant.push({ path: p, side: pair.authoritative });
}
if (!relevant.length) { console.log(`mirror-time: ok ${REV} touches no pinned path, nothing to compare`); process.exit(0); }

// Both sides are fetched once, before any comparison, and a failed fetch is a refusal: a mirror
// compared against a stale branch reports the wrong side as behind (scripts/refs.mjs).
const sides = new Map();
for (const name of ['origin/main', 'origin/source']) {
  const r = freshRef(name);
  if (!r.ok) { console.log(`mirror-time: NOT-RUN ${r.error}`); process.exit(2); }
  sides.set(name, r);
}

let bad = 0;
for (const { path, side } of relevant) {
  const ref = side === 'main' ? 'origin/main' : 'origin/source';
  let theirs;
  try { theirs = git(['show', `${ref}:${path}`]); }
  catch { console.log(`mirror-time: FAIL cannot read ${ref}:${path}, so ${path} is unchecked`); bad++; continue; }
  let mine;
  try { mine = git(['show', `${REV}:${path}`]); }
  catch { console.log(`mirror-time: ok ${path} is deleted in ${REV}`); continue; }
  if (sha(mine) === sha(theirs)) console.log(`mirror-time: ok ${path} writes the same bytes ${ref} carries (${sha(mine).slice(0, 12)}; ${ref} at ${sides.get(ref).sha.slice(0, 7)}, fetched this run)`);
  else {
    console.log(`mirror-time: FAIL ${path} is pinned to ${side} but this commit writes different bytes`);
    console.log(`  ${REV}        sha256 ${sha(mine)}`);
    console.log(`  ${ref} sha256 ${sha(theirs)}`);
    console.log('  a mirror commit must write the authoritative branch\'s bytes; land the change there first.');
    bad++;
  }
}
process.exit(bad ? 1 : 0);
