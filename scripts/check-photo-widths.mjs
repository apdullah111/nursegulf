#!/usr/bin/env node
/**
 * Every photograph a card names must be one the app can actually offer at full size.
 *
 * The fault this exists for: photoMaxWidth() reads a generated map and returns 0 for anything not
 * in it, so a photograph missing from the map renders as no photograph at all - the same screen a
 * card that never had one shows. Nothing errors. The map is generated from the bank, so a card
 * merged into the bank after photo-widths.mjs ran has photographs the map has never heard of, and
 * the only sign is a gallery that is quietly one picture shorter.
 *
 * It stops the build, and it names the src rather than the count, because the count tells you
 * nothing about which card to look at.
 */
import fs from 'node:fs';

const BANK = 'public/interview/bank.json';
const MAP = 'src/generated/photo-widths.ts';
const FLOOR = 480;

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
  /* The generated file is a TypeScript object literal: it carries a trailing comma before the
     closing brace, which JSON does not allow. Strip the trailing commas rather than the file's
     formatting, so the generator stays free to format itself. */
  map = JSON.parse(text.slice(start, end + 1).replace(/,\s*([}\]])/g, '$1'));
} catch (e) { fail([`cannot read the width map at ${MAP}: ${e.message}`]); }

const problems = [];
let checked = 0;
for (const c of bank.collections || []) {
  for (const p of c.photos || []) {
    const src = p && p.src;
    if (!src || !/\.(webp|jpe?g|png)$/i.test(src)) continue;
    checked += 1;
    const offers = map[src];
    if (!Array.isArray(offers) || !offers.length) {
      problems.push(`${c.id}: ${src} has no entry in ${MAP}, so the app offers it at no width at all and the card renders without it`);
      continue;
    }
    const widest = Math.max(...offers.map((o) => Number(o[0]) || 0));
    if (widest < FLOOR) {
      problems.push(`${c.id}: ${src} is offered at ${widest}px, under the ${FLOOR}px floor, so the card would drop it`);
    }
  }
}

if (problems.length) fail(problems);
console.log(`check-photo-widths: ${checked} photographs across ${(bank.collections || []).length} collections all offer at least ${FLOOR}px`);
