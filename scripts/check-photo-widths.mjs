#!/usr/bin/env node
/**
 * Every photograph a card names must be one the app can actually show, at the size its shape needs.
 *
 * Two faults this exists for. photoMaxWidth() reads a generated map and returns 0 for anything not
 * in it, so a photograph missing from the map renders as no photograph at all and nothing errors.
 * And the strip crops with object-fit: cover, so the pixels that survive are not the file's width
 * but the width the frame's shape keeps: min(width, height x 1.6) for the 16:10 strip, and
 * min(width, height x 0.8) for the portrait 4:5 cover. Measuring a 549x341 landscape by its 549
 * passed a photograph that the old 4:5 phone frame cut to 273 and then stretched back up.
 *
 * The refusal names the shape, the measurement and the dimension that failed, so nobody has to
 * guess whether a frame was too small or cut to the wrong shape.
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const BANK = opt('--bank', 'public/interview/bank.json');
const MAP = opt('--map', 'src/generated/photo-widths.ts');
const DIR = opt('--photos', 'public/interview');
const COVER_FLOOR = 480;
const GALLERY_FLOOR = 320;
const COVER_SHAPE = 0.8; /* 4:5 portrait */
const GALLERY_SHAPE = 1.6; /* 16:10 landscape */

const fail = (lines) => {
  console.error('REFUSED: the photographs a card names cannot all be shown');
  for (const line of lines) console.error('  ' + line);
  process.exit(1);
};

const sizeOf = (file) => {
  try {
    const head = fs.readFileSync(file).subarray(0, 64);
    if (head.toString('ascii', 0, 4) !== 'RIFF') return null;
    const chunk = head.toString('ascii', 12, 16);
    if (chunk === 'VP8 ') return { w: head.readUInt16LE(26) & 0x3fff, h: head.readUInt16LE(28) & 0x3fff };
    if (chunk === 'VP8L') {
      const bits = head[21] | (head[22] << 8) | (head[23] << 16) | (head[24] << 24);
      return { w: 1 + (bits & 0x3fff), h: 1 + ((bits >> 14) & 0x3fff) };
    }
    if (chunk === 'VP8X') {
      const w = 1 + (head[24] | (head[25] << 8) | (head[26] << 16));
      const h = 1 + (head[27] | (head[28] << 8) | (head[29] << 16));
      return { w, h };
    }
  } catch { /* unreadable is handled by the caller */ }
  return null;
};

let bank;
try { bank = JSON.parse(fs.readFileSync(BANK, 'utf8')); } catch (e) { fail([`cannot read the bank at ${BANK}: ${e.message}`]); }

let map;
try {
  const text = fs.readFileSync(MAP, 'utf8');
  const start = text.indexOf('{', text.indexOf('='));
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('no object literal found');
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
    const shape = isCover ? COVER_SHAPE : GALLERY_SHAPE;
    const role = isCover ? 'cover in its 4:5 tile' : 'gallery item in the 16:10 strip';
    if (isCover) covers += 1; else gallery += 1;

    const offers = map[src];
    if (!Array.isArray(offers) || !offers.length) {
      problems.push(`${c.id}: ${src} has no entry in ${MAP}, so the app offers it at no width at all and the card renders without it`);
      continue;
    }
    const widest = Math.max(...offers.map((o) => Number(o[0]) || 0));
    const size = sizeOf(path.join(DIR, src));
    if (!size) {
      problems.push(`${c.id}: ${src} is on disk but its dimensions cannot be read, so the shape it survives cannot be trusted`);
      continue;
    }
    /* What the frame keeps after object-fit: cover. */
    const kept = isCover ? size.w : Math.min(size.w, Math.round(size.h * shape)); /* covers are letterboxed, never cropped: measure native width */
    if (kept < floor) {
      const failing = size.h * shape < size.w ? 'height' : 'width';
      problems.push(`${c.id}: ${src} is ${size.w}x${size.h}, which keeps ${kept}px of width as a ${role}, under the ${floor}px floor. ${failing === 'height' ? `Its width (${size.w}) is fine; its height (${size.h}) is what fails the shape.` : `Its width (${size.w}) is what fails.`}`);
    }
    if (widest < floor) {
      problems.push(`${c.id}: ${src} is offered at ${widest}px, under the ${floor}px floor for a ${role}`);
    }
  }
}

if (problems.length) fail(problems);
console.log(`check-photo-widths: ${covers} covers keep at least ${COVER_FLOOR}px in a 4:5 tile and ${gallery} gallery photographs keep at least ${GALLERY_FLOOR}px in a 16:10 strip, across ${(bank.collections || []).length} collections`);
