#!/usr/bin/env node
/**
 * Every record with a photograph must produce a card, and every card must be one of the two kinds.
 *
 * The fault this exists for: a count of records (91) and a count of tiles (90) disagreed and an hour
 * went on the difference. The rule below is the one the grid applies, evaluated in node from the
 * widths the build actually recorded: a hospital is published when its cover reaches the floor, or
 * when it declares a mark and has a logo. A record holding photographs that is not published is a
 * defect and is named here with its id.
 *
 * usage: check-render-rules.mjs [bank.json]
 */
import fs from 'node:fs';

const file = process.argv[2] || 'public/interview/bank.json';
const bank = JSON.parse(fs.readFileSync(file, 'utf8'));
const FLOOR = 480;
const widthsSrc = fs.existsSync('src/generated/photo-widths.ts')
  ? fs.readFileSync('src/generated/photo-widths.ts', 'utf8')
  : '';

/* An empty map does not mean "no photograph is wide enough". It means the build never measured
   them, and every cover then reads as 0px: the check reports every photographed record as
   unpublished, which is a failure with the wrong cause and, on a tree where the generated file
   happens to exist from an earlier run, a pass with no evidence behind it. */
if (!widthsSrc.trim()) {
  console.error('render-rules: FAILED - src/generated/photo-widths.ts is missing, so no photograph has a measured width. Run scripts/photo-widths.mjs first; it is now a build step ahead of this check.');
  process.exit(1);
}

/* One photograph per line in the generated module, so the widest offered width is the largest
   number on that line. Reading it line by line avoids trusting a regular expression over the whole
   file, which is what made the first version of this check report every card as 320 wide. */
const widthOf = (src) => {
  const rel = String(src || '').replace(/^\.?\//, '');
  const line = widthsSrc.split('\n').find((l) => l.trim().startsWith('"' + rel + '":'));
  if (!line) return 0;
  const nums = [...line.matchAll(/\[(\d+),/g)].map((m) => Number(m[1]));
  return nums.length ? Math.max(...nums) : 0;
};

/* A field whose value is a word that means nothing is a claim that there is nothing there, and it
   is indistinguishable from a field nobody filled. royal-hospital's hero held the string "none",
   which reads as a decision and was a placeholder. An absent field is a fact; the word is not. */
const NULLISH = new Set(['none', 'null', 'nil', 'undefined', 'n/a', 'na', '-']);
const bad = [];
let tiles = 0, marks = 0, photo = 0;
for (const c of bank.collections || []) {
  if (!c || !c.id || !c.name) continue;
  const photos = (c.photos || []).filter((p) => p && p.src);
  const cover = photos.length ? Math.max(...photos.map((p) => widthOf(p.src))) : 0;
  const isMark = c.hero === 'mark' && !!c.logo;
  const published = c.kind !== 'hospital' || isMark || cover >= FLOOR;
  if (published) tiles++;
  if (c.kind === 'hospital') { if (isMark) marks++; else if (cover >= FLOOR) photo++; }
  if (!published && photos.length) {
    bad.push(`${c.id}: holds ${photos.length} photograph(s), best cover ${cover}px wide, no mark declared, so no tile renders`);
  }
  for (const [k, v] of Object.entries(c)) {
    if (typeof v === 'string' && NULLISH.has(v.trim().toLowerCase())) {
      bad.push(`${c.id}: field "${k}" holds the string "${v}", which means nothing; leave the field out instead`);
    }
  }
  if (published && c.kind === 'hospital' && !isMark && cover < FLOOR) {
    bad.push(`${c.id}: published with no cover at the floor and no mark`);
  }
}
if (bad.length) {
  console.error('render-rules: FAILED - these records would not render a card, or render one with nothing in it:');
  for (const b of bad) console.error('  ' + b);
  process.exit(1);
}
console.log(`render-rules: ${tiles} tile(s), ${photo} photographic, ${marks} on marks`);
