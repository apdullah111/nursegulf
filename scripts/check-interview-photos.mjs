#!/usr/bin/env node
// Every photograph the bank references must exist at the base path and at each width the card
// offers, or a phone requests a file that is not there and the card shows a broken image.
//
// The card builds three files: photos/<id>.webp, -320 and -640. A base narrower than a candidate
// width does not need that candidate - the roster does not upscale - so a missing -640 is only a
// failure when the base itself is at least 640 wide.
import fs from 'node:fs';
import path from 'node:path';

const BANK = 'public/interview/bank.json';
const DIR = 'public/interview';
const bank = JSON.parse(fs.readFileSync(BANK, 'utf8'));
const failures = [];
const checked = new Set();
let present = 0;

const widthOf = (file) => {
  const head = fs.readFileSync(file).subarray(0, 64);
  if (head.toString('ascii', 0, 4) !== 'RIFF') return null;
  const tag = head.toString('ascii', 8, 12);
  if (tag === 'WEBP') {
    const chunk = head.toString('ascii', 12, 16);
    if (chunk === 'VP8 ') return head.readUInt16LE(26) & 0x3fff;
    if (chunk === 'VP8L') return 1 + (((head[22] & 0x3f) << 8) | head[21]);
    if (chunk === 'VP8X') return 1 + (head[24] | (head[25] << 8) | (head[26] << 16));
  }
  return null;
};

for (const c of bank.collections || []) {
  const refs = [];
  if (c.photo) refs.push(c.photo);
  for (const p of c.photos || []) if (p && p.src) refs.push(p.src);
  for (const rel of refs) {
    if (checked.has(rel)) continue;
    checked.add(rel);
    const base = path.join(DIR, rel);
    if (!fs.existsSync(base)) {
      failures.push(`${c.id}: ${rel} referenced but not on disk`);
      continue;
    }
    present += 1;
    const w = widthOf(base);
    if (!w) {
      failures.push(`${c.id}: ${rel} is not a readable webp, so no width can be trusted`);
      continue;
    }
    for (const target of [320, 640]) {
      const sibling = base.replace(/\.webp$/, `-${target}.webp`);
      if (fs.existsSync(sibling)) {
        /* A candidate that does not really carry its advertised width is the mis-measure that made a
           card offer a 640 that was 292 wide. The name has to match the file. */
        const sw = widthOf(sibling);
        /* When the base is at least as wide as the candidate, the candidate must really be that
           wide. When the base is narrower, no candidate wider than the base can exist without
           upscaling, so the file may only be as wide as the base - it may not claim more. */
        if (sw) {
          if (w >= target && Math.abs(sw - target) > 8) {
            failures.push(`${c.id}: ${path.basename(sibling)} is named ${target} but is ${sw} wide (base is ${w})`);
          } else if (w < target && sw > w + 8) {
            failures.push(`${c.id}: ${path.basename(sibling)} is ${sw} wide from a ${w}-wide base - that is an upscale`);
          }
        }
        continue;
      }
      if (w < target) continue; // never upscale
      failures.push(`${c.id}: ${rel} is ${w} wide but ${path.basename(sibling)} is missing`);
    }
  }
}


/* ------------------------------------------------------------------ the advertised widths
   The card's srcset comes from src/generated/photo-widths.ts, written by scripts/photo-widths.mjs
   from the files on disk. The fault this guards: the srcset used to list 320, 640, 960 and 1280 for
   every photograph whether or not the file existed, so a phone at DPR 3 picked the 1280 candidate,
   got a 404 and showed a broken image.

   The assertion is equality, not containment. A subset would pass today and would silently drop a
   960 somebody uploaded tomorrow; an extra entry is a file that is not there. So for each
   photograph the advertised list must be exactly the set of widths that exist on disk. */
const MAP = 'src/generated/photo-widths.ts';
if (!fs.existsSync(MAP)) {
  failures.push(`${MAP} is missing - run node scripts/photo-widths.mjs before this check`);
} else {
  const text = fs.readFileSync(MAP, 'utf8');
  const start = text.indexOf('= {');
  const end = text.lastIndexOf('}');
  let advertised = null;
  try {
    advertised = JSON.parse(text.slice(start + 2, end + 1).replace(/,(\s*[}\]])/g, '$1'));
  } catch (err) {
    failures.push(`${MAP} is not readable as a map: ${err.message}`);
  }
  if (advertised) {
    for (const rel of checked) {
      if (!advertised[rel]) failures.push(`${rel}: referenced by the bank but the width map has no entry for it`);
    }
    for (const [rel, offers] of Object.entries(advertised)) {
      const base = path.join(DIR, rel);
      if (!fs.existsSync(base)) {
        failures.push(`${rel}: advertised in the width map but not on disk`);
        continue;
      }
      const baseWidth = widthOf(base);
      const onDisk = new Set([baseWidth]);
      for (const target of [320, 640, 960, 1280]) {
        const sibling = rel.replace(/\.webp$/, `-${target}.webp`);
        const full = path.join(DIR, sibling);
        if (!fs.existsSync(full)) continue;
        const real = widthOf(full);
        if (real && real <= baseWidth + 8) onDisk.add(real);
      }
      for (const [w, file] of offers) {
        const full = path.join(DIR, file);
        if (!fs.existsSync(full)) {
          failures.push(`${rel}: srcset advertises ${file} at ${w}w but that file is not on disk`);
          continue;
        }
        const real = widthOf(full);
        if (real && Math.abs(real - w) > 8) {
          failures.push(`${rel}: srcset advertises ${file} at ${w}w but it is ${real} wide`);
        }
        if (w > baseWidth + 8) {
          failures.push(`${rel}: srcset advertises ${w}w from a ${baseWidth}-wide base - that is an upscale`);
        }
      }
      const adv = new Set(offers.map(([w]) => w));
      const missing = [...onDisk].filter((w) => !adv.has(w));
      const extra = [...adv].filter((w) => !onDisk.has(w));
      if (missing.length) {
        failures.push(`${rel}: ${missing.join(', ')}w exist${missing.length === 1 ? 's' : ''} on disk but the srcset does not offer ${missing.length === 1 ? 'it' : 'them'}`);
      }
      if (extra.length) failures.push(`${rel}: srcset offers ${extra.join(', ')}w, which no file on disk carries`);
    }
  }
}

console.log(`interview-photos: ${checked.size} photograph(s) referenced, ${present} present at their base path`);
if (failures.length) {
  console.error(`\ninterview-photos: FAILED - ${failures.length} problem(s):`);
  for (const f of failures.slice(0, 20)) console.error(`  ${f}`);
  process.exit(1);
}
console.log('interview-photos: ok');
