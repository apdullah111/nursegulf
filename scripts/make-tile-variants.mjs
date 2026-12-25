#!/usr/bin/env node
/* The wall tile's own image files, at the size the slot actually renders.
 *
 * The fault this exists for, measured 12 Dec 2026: /interview/ shipped 14,378,653 bytes cold, and
 * 12,451,074 of that was 59 photographs. The tile slot renders 348x435 CSS pixels, which is 696x870
 * device pixels at DPR 2, and the card offered the original 1200x1500 file as its largest candidate:
 * brigham-and-womens-hospital.webp at 706,416 bytes for a slot a quarter that size.
 *
 * So each tile photograph gets four files and nothing else: 350w and 700w (1x and 2x the slot), AVIF
 * first with a WebP fallback. Both are stripped of metadata and embedded profiles, and a file over
 * the 100 KB ceiling at the largest size steps its quality down until it fits rather than shipping.
 *
 * The list comes from the same rule the card applies - the cover when it clears the floor, otherwise
 * the widest photograph the record holds that clears it - so the generator and the card cannot drift.
 * scripts/check-tile-variants.mjs refuses the build when a file the card would ask for is missing.
 *
 * usage: node scripts/make-tile-variants.mjs [--force]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const DIR = 'public/interview/photos';
const BANK = 'public/interview/bank.json';
const MAP = 'src/generated/photo-widths.ts';
const FLOOR = 480;
const CEILING = 100 * 1024;
const SIZES = [
  { tag: 't350', width: 350 },
  { tag: 't700', width: 700 },
];
const ENCODERS = [
  { ext: 'avif', quality: 45 },
  { ext: 'webp', quality: 42 },
];

const force = process.argv.includes('--force');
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

const tilePhotos = [...new Set((bank.collections || [])
  .map((c) => {
    const all = (c.photos || []).filter((p) => p && p.src);
    const cover = all.find((p) => p.src === `photos/${c.id}.webp`);
    if (cover && maxWidth(cover.src) >= FLOOR) return cover.src;
    const widest = all.reduce((best, p) => (!best || maxWidth(p.src) > maxWidth(best.src) ? p : best), null);
    if (widest && maxWidth(widest.src) >= FLOOR) return widest.src;
    return null;
  })
  .filter(Boolean)
  .map((src) => src.replace(/^photos\//, '').replace(/\.webp$/i, '')))].sort();

let wrote = 0;
let missing = 0;
const over = [];
for (const id of tilePhotos) {
  const src = path.join(DIR, `${id}.webp`);
  if (!fs.existsSync(src)) { missing += 1; continue; }
  for (const { tag, width } of SIZES) {
    for (const { ext, quality } of ENCODERS) {
      const out = path.join(DIR, `${id}-${tag}.${ext}`);
      if (!force && fs.existsSync(out) && fs.statSync(out).mtimeMs >= fs.statSync(src).mtimeMs) continue;
      execFileSync('magick', [src, '-resize', `${width}x`, '-strip', '-quality', String(quality), out], { stdio: 'pipe' });
      let q = quality;
      while (width === 700 && fs.statSync(out).size > CEILING && q > 20) {
        q -= 4;
        execFileSync('magick', [src, '-resize', `${width}x`, '-strip', '-quality', String(q), out], { stdio: 'pipe' });
      }
      wrote += 1;
      if (width === 700 && fs.statSync(out).size > CEILING) over.push(`${id}-${tag}.${ext} ${fs.statSync(out).size}`);
    }
  }
}
console.log(`tile variants: ${tilePhotos.length} tile photograph(s), ${wrote} file(s) written, ${missing} with no base file`);
if (over.length) {
  console.error(`tile variants: ${over.length} file(s) still over the ${CEILING / 1024} KB ceiling at 700w:`);
  for (const o of over.slice(0, 10)) console.error('  ' + o);
  process.exit(1);
}
