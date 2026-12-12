#!/usr/bin/env node
/* Every photograph the wall can put in a tile must have the tile's own files, at both sizes, in both
 * formats, and under the ceiling at the largest.
 *
 * The fault this guards: <picture> picks a <source> and does not fall back to the <img> when that
 * file is missing, so a photograph with no tile variant is a broken frame on the wall rather than a
 * slow one. Nothing errors at build time without this; the page simply ships a 404.
 *
 * The list is computed by the same rule the card uses and the generator uses - the cover when it
 * clears the floor, otherwise the widest photograph the record holds that clears it - so all three
 * agree or this refuses.
 */
import fs from 'node:fs';
import path from 'node:path';

const DIR = 'public/interview/photos';
const BANK = 'public/interview/bank.json';
const MAP = 'src/generated/photo-widths.ts';
const FLOOR = 480;
const CEILING = 100 * 1024;
const SIZES = ['t350', 't700'];
const FORMATS = ['avif', 'webp'];

const bank = JSON.parse(fs.readFileSync(BANK, 'utf8'));
const text = fs.readFileSync(MAP, 'utf8');
const widthMap = {};
for (const m of text.matchAll(/"([^"]+)":\s*(\[\[[\s\S]*?\]\])/g)) {
  widthMap[m[1]] = [...m[2].matchAll(/\[\s*(\d+)\s*,/g)].map((n) => Number(n[1]));
}
const maxWidth = (src) => {
  const w = widthMap[String(src || '').replace(/^\.?\//, '')] || [];
  return w.length ? Math.max(...w) : 0;
};

const isAvif = (head) => head.toString('ascii', 4, 8) === 'ftyp' && /avi[fs]/.test(head.toString('ascii', 8, 12));
const isWebp = (head) => head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WEBP';

const failures = [];
const missing = [];
let checked = 0;
for (const c of bank.collections || []) {
  const all = (c.photos || []).filter((p) => p && p.src);
  const cover = all.find((p) => p.src === `photos/${c.id}.webp`);
  let shown = null;
  if (cover && maxWidth(cover.src) >= FLOOR) shown = cover.src;
  else {
    const widest = all.reduce((best, p) => (!best || maxWidth(p.src) > maxWidth(best.src) ? p : best), null);
    if (widest && maxWidth(widest.src) >= FLOOR) shown = widest.src;
  }
  if (!shown) continue;
  const id = shown.replace(/^photos\//, '').replace(/\.webp$/i, '');
  for (const tag of SIZES) {
    for (const ext of FORMATS) {
      const file = path.join(DIR, `${id}-${tag}.${ext}`);
      if (!fs.existsSync(file)) { missing.push(`${c.id}: ${file} is not there`); continue; }
      checked += 1;
      const bytes = fs.statSync(file).size;
      const head = fs.readFileSync(file).subarray(0, 32);
      const ok = ext === 'avif' ? isAvif(head) : isWebp(head);
      if (!ok) failures.push(`${c.id}: ${file} is not a readable ${ext.toUpperCase()}`);
      if (tag === 't700' && bytes > CEILING) failures.push(`${c.id}: ${file} is ${bytes} B, over the ${CEILING} B ceiling`);
    }
  }
}

if (missing.length) {
  console.error(`REFUSED: ${missing.length} tile file(s) the wall would ask for are missing`);
  for (const line of missing.slice(0, 12)) console.error('  ' + line);
  if (missing.length > 12) console.error(`  ... and ${missing.length - 12} more`);
  console.error('  run: node scripts/make-tile-variants.mjs');
  process.exit(1);
}
if (failures.length) {
  console.error(`REFUSED: ${failures.length} tile file(s) cannot be trusted`);
  for (const line of failures.slice(0, 12)) console.error('  ' + line);
  process.exit(1);
}
console.log(`tile variants: ${checked} file(s) present, readable, and under the ceiling at 700w`);
