#!/usr/bin/env node
/**
 * A card whose cover is its own mark must say why in the same breath.
 *
 * The fault this exists for: fifty-eight cards carried a logo where a photograph would go and said
 * nothing about it, so a reader could not tell a hospital that publishes no usable photograph of its
 * building from a card that simply had not found one. The sentence is generated from the record, not
 * typed per card, and this check fails with the id list rather than a count.
 *
 * usage: check-mark-reasons.mjs [bank.json]
 */
import fs from 'node:fs';

const file = process.argv[2] || 'public/interview/bank.json';
const bank = JSON.parse(fs.readFileSync(file, 'utf8'));
const bad = [];
let marks = 0;
for (const c of bank.collections || []) {
  if (!c || c.kind !== 'hospital') continue;
  const photos = (c.photos || []).filter((p) => p && p.src);
  const isMark = c.hero === 'mark' || (!photos.length && c.logo);
  if (!isMark) continue;
  marks++;
  const r = typeof c.mark_reason === 'string' ? c.mark_reason.trim() : '';
  if (r.length < 40) bad.push(`${c.id}: mark card with ${r ? 'a reason of ' + r.length + ' characters' : 'no mark_reason'}`);
}
if (bad.length) {
  console.error('mark-reasons: FAILED - these mark cards do not say why they carry a mark:');
  for (const b of bad) console.error('  ' + b);
  process.exit(1);
}
console.log(`mark-reasons: ${marks} mark card(s), every one carries a reason`);
