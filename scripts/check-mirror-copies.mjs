#!/usr/bin/env node
// One file in more than one place, with nothing checking the copies agree, is how a served mirror
// falls behind the code that runs it. The held_out_count revert on 12 December, the gate set that
// missed a newly added gate, and the scholarship date parser on 13 December were the same shape.
//
// This gate is blunt on purpose. It does not read the other branch - a remote-tracking ref can be
// hours stale, and a comparison against a stale blob is worse than none - and it does not decide
// which copy is right. Every copy named in scripts/mirror-copies.json that exists in this tree must
// equal the recorded sha256, which is the hash the copies last agreed on. When one differs the gate
// names every copy and its hash, and refuses.
import { createHash } from 'node:crypto';
import fs from 'node:fs';

const MANIFEST = 'scripts/mirror-copies.json';
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

let pairs;
try {
  pairs = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')).pairs || [];
} catch (e) {
  console.error(`mirror-copies: FAIL cannot read ${MANIFEST}: ${e.message}`);
  process.exit(1);
}

let bad = 0;
for (const pair of pairs) {
  const name = pair.name || (pair.paths || []).join(' = ');
  const paths = pair.paths || [];
  if (pair.intentional) {
    const here = paths.filter((p) => fs.existsSync(p));
    console.log(`mirror-copies: intentional ${name}: ${here.length} copy/copies here are MEANT to differ - ${pair.why || 'no reason recorded'}`);
    continue;
  }
  if (!paths.length || !pair.sha256) {
    console.log(`mirror-copies: FAIL ${MANIFEST} entry is incomplete: ${JSON.stringify(pair)}`);
    bad++;
    continue;
  }
  const present = paths.filter((p) => fs.existsSync(p));
  if (!present.length) {
    console.log(`mirror-copies: FAIL ${name}: none of its copies is in this tree (${paths.join(', ')})`);
    bad++;
    continue;
  }
  const rows = present.map((p) => ({ path: p, sha: sha(fs.readFileSync(p)) }));
  const wrong = rows.filter((r) => r.sha !== pair.sha256);
  if (!wrong.length) {
    console.log(`mirror-copies: ok ${name} (${rows.length} copy/copies at ${pair.sha256.slice(0, 12)})`);
    continue;
  }
  console.log(`mirror-copies: FAIL ${name}: the copies of one file disagree`);
  for (const r of rows) {
    const mark = r.sha === pair.sha256 ? 'matches' : 'DIFFERS';
    console.log(`  ${mark.padEnd(8)} ${r.path.padEnd(38)} sha256 ${r.sha}`);
  }
  console.log(`  recorded ${''.padEnd(38)} sha256 ${pair.sha256}   (the hash every copy last agreed on)`);
  /* DIRECTION. From 15 December an entry says which side wins, because the repository now has both
     directions in it: smoke.yml and forms/build.py are authored on source and main respectively, and
     the two feeds workflows are authored on main and mirrored into source. A gate that only says
     "these disagree" leaves the next person to guess which copy to edit, and guessing is what cost
     the day. */
  if (pair.authoritative) {
    const side = pair.authoritative === 'main' ? 'main' : 'source';
    console.log(`  ${side} is authoritative for this file (${pair.authoritative_why || 'see ' + MANIFEST}): take ${side}'s copy, put it in every other copy, and update the sha here in the same commit.`);
  } else {
    console.log(`  sync every copy and update ${MANIFEST} in the same commit. This gate does not decide which copy is right.`);
  }
  bad++;
}

if (bad) process.exit(1);
console.log(`mirror-copies: ${pairs.length} pair(s) agree`);
