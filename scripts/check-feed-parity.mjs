#!/usr/bin/env node
// check-feed-parity.mjs - at publish time, no feed the publish carries may be older than the one live.
//
// WHY (main, 2 January 2027). courses/index.json existed twice in the build tree: the copy under
// public/ that the build serves, and the root copy that main carries and github.io serves. On 2 January
// the root copy was a 21 December generation of 126 rows while the public copy was that morning's 109 -
// and a publish from that tree would have put a six-day-old courses feed back on a live host. The rows
// were the symptom; two copies with nothing comparing them was the fault.
//
// THE SHAPE OF THE PAIR, measured rather than assumed: main carries only the ROOT copy (there is no
// public/courses/index.json on main), and the publish replaces the build tree's root copy from main
// before it builds. So "the two copies" are the build tree's public copy - the generation this publish
// will serve - and main's root copy - the generation that is live now. Divergence between them is
// normal and expected: it is what a publish is for. What must never happen is the tree's copy being
// OLDER than main's, because carrying that forward moves a live host backwards.
//
// So the rule is one direction: fail when the tree's feed is older than main's, name the pair, and say
// nothing about a pair whose tree copy is the same generation or newer. Every pair is found by
// ENUMERATION - every JSON under public/ that carries a generated_at and has a root counterpart in main
// - so a feed added later cannot arrive outside the guard. A public/ feed with no root counterpart is
// skipped without noise, which is the correct answer for a feed main has never carried.
//
// Usage:
//   node scripts/check-feed-parity.mjs --tree . --main-ref origin/main
//   node scripts/check-feed-parity.mjs --self-test

import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';

function feedsUnder(root) {
  const out = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of entries) {
      const full = join(dir, name);
      let st;
      try {
        st = statSync(full);
      } catch {
        continue;
      }
      if (st.isDirectory()) walk(full);
      else if (name.endsWith('.json')) out.push(full);
    }
  };
  walk(root);
  return out;
}

function stampOf(text) {
  try {
    const d = JSON.parse(text);
    return typeof d.generated_at === 'string' ? d.generated_at : null;
  } catch {
    return null;
  }
}

function mainCopy(tree, ref, rel) {
  try {
    return execFileSync('git', ['-C', tree, 'show', `${ref}:${rel}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
}

if (process.argv.includes('--self-test')) {
  // The instrument has to see the case it was built for: an older tree copy is a regression, a newer one
  // is a normal carry, and an equal one is nothing to say.
  const verdict = (treeStamp, mainStamp) => {
    if (!mainStamp) return 'new';
    if (!treeStamp) return 'unstamped';
    return treeStamp < mainStamp ? 'regression' : 'ok';
  };
  const cases = [
    ['2026-12-21T10:06:00+02:00', '2027-01-02T04:30:05+02:00', 'regression'],
    ['2027-01-02T07:01:54+02:00', '2027-01-02T04:30:05+02:00', 'ok'],
    ['2027-01-02T04:30:05+02:00', '2027-01-02T04:30:05+02:00', 'ok'],
    ['2027-01-02T04:30:05+02:00', null, 'new'],
    [null, '2027-01-02T04:30:05+02:00', 'unstamped'],
  ];
  let fails = 0;
  for (const [t, m, want] of cases) {
    const got = verdict(t, m);
    if (got === want) console.log(`  ok   tree ${t} vs main ${m} -> ${got}`);
    else { console.log(`  FAIL tree ${t} vs main ${m} -> ${got}, want ${want}`); fails += 1; }
  }
  console.log(`self-test: ${fails ? `FAIL (${fails})` : 'PASS'}`);
  process.exit(fails ? 1 : 0);
}

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
};
const TREE = arg('tree', '.');
const MAIN = arg('main-ref', 'origin/main');

const pub = join(TREE, 'public');
if (!existsSync(pub)) {
  console.log(`NOT-RUN: no public/ under ${TREE}, so there are no pairs to compare`);
  process.exit(2);
}

let compared = 0;
let skipped = 0;
const regressions = [];
const lines = [];

for (const file of feedsUnder(pub)) {
  const rel = relative(TREE, file).split('\\').join('/'); // public/.../x.json
  const rootRel = rel.replace(/^public\//, '');
  const treeText = readFileSync(file, 'utf8');
  const treeStamp = stampOf(treeText);
  if (!treeStamp) { skipped += 1; continue; } // not a stamped feed
  const mainText = mainCopy(TREE, MAIN, rootRel);
  if (mainText === null) { skipped += 1; continue; } // public-only feed: main has never carried it
  const mainStamp = stampOf(mainText);
  compared += 1;
  if (mainStamp && treeStamp < mainStamp) {
    regressions.push(`${rootRel}: the tree would carry ${treeStamp}, main already serves ${mainStamp}`);
    lines.push(`FAIL ${rootRel}: tree ${treeStamp} is OLDER than main ${mainStamp}`);
  } else {
    lines.push(`ok   ${rootRel}: tree ${treeStamp} vs main ${mainStamp ?? '(no stamp)'}`);
  }
}

for (const l of lines) console.log(l);
console.log(`pairs compared: ${compared} (skipped ${skipped} json file(s) that are not stamped feeds or have no root copy in ${MAIN})`);

if (regressions.length) {
  for (const r of regressions) console.log(`FAIL regression: ${r}`);
  console.log(`RESULT: FAIL - ${regressions.length} feed(s) would move a live host backwards`);
  process.exit(1);
}
console.log('RESULT: PASS - no feed this publish carries is older than the one live');
