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

console.log(`interview-photos: ${checked.size} photograph(s) referenced, ${present} present at their base path`);
if (failures.length) {
  console.error(`\ninterview-photos: FAILED - ${failures.length} problem(s):`);
  for (const f of failures.slice(0, 20)) console.error(`  ${f}`);
  process.exit(1);
}
console.log('interview-photos: ok');
