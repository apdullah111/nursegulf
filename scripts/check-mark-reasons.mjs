#!/usr/bin/env node
/**
 * A card whose cover is its own mark must say why in the same breath.
 *
 * The fault this exists for: fifty-eight cards carried a logo where a photograph would go and said
 * nothing about it, so a reader could not tell a hospital that publishes no usable photograph of its
 * building from a card that simply had not found one. The sentence is generated from the record, not
 * typed per card, and this check fails with the id list rather than a count.
 *
 * The second fault, found on 11 December: the rule asked for the sentence on every card whose hero
 * was a mark, and 37 cards with a mark cover also load between two and twelve photographs of the
 * building in the gallery below. On those the sentence's first clause - that no usable photograph
 * exists - was simply false, and it was false on 33 live pages. So the test is the photographs, not
 * the hero: a card that loads a photograph of the building must carry no such sentence, and a card
 * that loads none must carry one. Both directions fail with the id list.
 *
 * usage: check-mark-reasons.mjs [bank.json]
 */
import fs from 'node:fs';

const file = process.argv[2] || 'public/interview/bank.json';
const bank = JSON.parse(fs.readFileSync(file, 'utf8'));
const missing = [];
const falseClaim = [];
let marks = 0;
let photographed = 0;
for (const c of bank.collections || []) {
  if (!c || c.kind !== 'hospital') continue;
  const photos = (c.photos || []).filter((p) => p && p.src);
  const r = typeof c.mark_reason === 'string' ? c.mark_reason.trim() : '';
  if (photos.length) {
    /* It loads photographs of the building, so the sentence that says none exists is false here -
       and it is false wherever the card appears, whether or not the cover is currently the mark. */
    photographed++;
    if (r) falseClaim.push(`${c.id}: carries mark_reason while loading ${photos.length} photograph(s) of the building`);
    continue;
  }
  /* No photograph of the building. The sentence is required only where the mark is actually the
     cover: a card that shows a photograph as its cover is not explaining a missing one, and forcing
     a reason onto it would be inventing a claim nobody made. */
  if (c.hero !== 'mark' && !c.logo) continue;
  marks++;
  if (r.length < 40) missing.push(`${c.id}: mark card with ${r ? 'a reason of ' + r.length + ' characters' : 'no mark_reason'}`);
}
if (missing.length) {
  console.error('mark-reasons: FAILED - these cards load no photograph of the building and do not say why they carry a mark:');
  for (const b of missing) console.error('  ' + b);
}
if (falseClaim.length) {
  console.error('mark-reasons: FAILED - these cards say no usable photograph of the building exists while the page loads photographs of it:');
  for (const b of falseClaim) console.error('  ' + b);
}
if (missing.length || falseClaim.length) process.exit(1);
console.log(`mark-reasons: ${marks} card(s) with no photograph of the building, each saying why; ${photographed} card(s) with photographs, none claiming there are none`);
