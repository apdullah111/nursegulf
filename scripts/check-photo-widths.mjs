#!/usr/bin/env node
/**
 * Every photograph a card names must be one the app can actually offer, at the size its role needs.
 *
 * The fault this exists for: photoMaxWidth() reads a generated map and returns 0 for anything not
 * in it, so a photograph missing from the map renders as no photograph at all - the same screen a
 * card that never had one shows. Nothing errors. The map is generated from the bank, so a card
 * merged into the bank after photo-widths.mjs ran has photographs the map has never heard of, and
 * the only sign is a gallery that is quietly one picture shorter.
 *
 * Two floors, because one number was doing two jobs. A cover fills the hero and the hub tile: 480.
 * A gallery item is drawn in a strip at roughly 160 CSS px, where 320 is already twice the drawn
 * size. The message names the role and the floor it missed, so a refusal is never ambiguous.
 */
import fs from 'node:fs';

const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const BANK = opt('--bank', 'public/interview/bank.json');
const MAP = opt('--map', 'src/generated/photo-widths.ts');
const COVER_FLOOR = 480;
const GALLERY_FLOOR = 320;

const fail = (lines) => {
  console.error('REFUSED: the photographs a card names cannot all be shown');
  for (const line of lines) console.error('  ' + line);
  process.exit(1);
};

let bank;
try { bank = JSON.parse(fs.readFileSync(BANK, 'utf8')); } catch (e) { fail([`cannot read the bank at ${BANK}: ${e.message}`]); }

let map;
try {
  const text = fs.readFileSync(MAP, 'utf8');
  const start = text.indexOf('{', text.indexOf('='));
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('no object literal found');
  /* The generated file is a TypeScript object literal and carries a trailing comma before the
     closing brace, which JSON does not allow. Strip the trailing commas, not the formatting. */
  map = JSON.parse(text.slice(start, end + 1).replace(/,\s*([}\]])/g, '$1'));
} catch (e) { fail([`cannot read the width map at ${MAP}: ${e.message}`]); }

const problems = [];
let covers = 0;
let gallery = 0;
for (const c of bank.collections || []) {
  for (const p of c.photos || []) {
    const src = p && p.src;
    if (!src || !/\.(webp|jpe?g|png)$/i.test(src)) continue;
    const isCover = src === `photos/${c.id}.webp`;
    const floor = isCover ? COVER_FLOOR : GALLERY_FLOOR;
    const role = isCover ? 'cover' : 'gallery';
    if (isCover) covers += 1; else gallery += 1;
    const offers = map[src];
    if (!Array.isArray(offers) || !offers.length) {
      problems.push(`${c.id}: ${src} has no entry in ${MAP}, so the app offers it at no width at all and the card renders without it`);
      continue;
    }
    const widest = Math.max(...offers.map((o) => Number(o[0]) || 0));
    if (widest < floor) {
      problems.push(`${c.id}: ${src} tops out at ${widest}px, under the ${floor}px ${role} floor, so the card would drop it`);
    }
  }
}

if (problems.length) fail(problems);
console.log(`check-photo-widths: ${covers} covers at ${COVER_FLOOR}px or wider and ${gallery} gallery photographs at ${GALLERY_FLOOR}px or wider, across ${(bank.collections || []).length} collections`);
