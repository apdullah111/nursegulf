#!/usr/bin/env node
// A page may not promise a re-check cadence its own stamp cannot support.
//
// Why this exists: /forms/ promised "re-checked every five hours" while its own stamp was six hours
// old, and the sentence was removed, restored, removed again and restored again by hand on
// 15 December - three hand-edits, three wrong pages. The sentence is not the defect; the process is.
// This runs in CI beside the route smoke, on the built pages, so a page that claims a cadence it
// cannot prove goes red before it can be published.
//
// It reads the BUILD output, not the source: the copy lives in a template, and the stamp is
// prerendered, so the built file is the only place the two are visible together.
//
//   node scripts/check-page-claims.mjs dist/forms/index.html dist/documents/index.html
//   node scripts/check-page-claims.mjs --now=2026-12-15T13:00:00Z dist/forms/index.html   (testing)
//   node scripts/check-page-claims.mjs --stamp-is-render-time dist/documents/index.html   (asserts absence)
//
// --stamp-is-render-time is for a page whose stamp is deliberately NOT in the built bytes: it is
// printed from the manifest in the browser, because a stamp baked at build time is contradicted by
// the page's own state file as soon as the sweep runs again. For such a page this check asserts the
// absence rather than skipping the question - a stamp reappearing in the built HTML is a regression
// back to a baked number, and it goes red here.

import fs from 'node:fs';

const args = process.argv.slice(2);
let nowArg = null;
let renderTime = false;
const files = [];
for (const a of args) {
  if (a.startsWith('--now=')) nowArg = a.slice(6);
  else if (a === '--stamp-is-render-time') renderTime = true;
  else files.push(a);
}
const now = nowArg ? new Date(nowArg) : new Date();
if (Number.isNaN(now.getTime())) {
  console.error(`check-page-claims: --now=${nowArg} is not a date`);
  process.exit(2);
}

const WORD = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const MONTH = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

const CADENCE = /\bevery\s+(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(minutes?|hours?|days?)\b/gi;
// "last sweep 15 Dec 2026, 12:45 UTC" - the shape both prerendered stamps use.
const STAMP = /(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{4}),?\s+(\d{1,2}):(\d{2})\s*UTC/gi;

const text = (html) => html
  .replace(/<script[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ');

let failed = false;
for (const f of files) {
  if (!fs.existsSync(f)) { console.log(`SKIP ${f} - not built`); continue; }
  const body = text(fs.readFileSync(f, 'utf8'));

  if (renderTime) {
    const baked = [...body.matchAll(STAMP)];
    if (baked.length) {
      for (const m of baked) console.error(`FAIL ${f} is marked render-time but its built HTML carries the stamp "${m[0]}" - that number is baked at build time and the sweep will contradict it`);
      failed = true;
      continue;
    }
    console.log(`OK   ${f} - stamp is render-time: the built HTML carries none, which is what this page requires`);
    continue;
  }

  const promises = [];
  for (const m of body.matchAll(CADENCE)) {
    const n = WORD[m[1].toLowerCase()] ?? Number(m[1]);
    const unit = m[2].toLowerCase();
    const minutes = unit.startsWith('minute') ? n : unit.startsWith('hour') ? n * 60 : n * 1440;
    promises.push({ said: m[0], minutes });
  }
  if (!promises.length) { console.log(`OK   ${f} - no cadence promise`); continue; }

  const stamps = [...body.matchAll(STAMP)].map((m) => {
    const [, d, mon, y, hh, mm] = m;
    return { said: m[0], at: new Date(Date.UTC(Number(y), MONTH[mon.toLowerCase().slice(0, 3)], Number(d), Number(hh), Number(mm))) };
  });
  if (!stamps.length) {
    for (const p of promises) console.error(`FAIL ${f} promises "${p.said}" and shows no stamp that could support it`);
    failed = true;
    continue;
  }
  // The stamp the promise sits beside is the newest one on the page.
  const stamp = stamps.reduce((a, b) => (b.at > a.at ? b : a));
  const ageMin = (now - stamp.at) / 60000;
  for (const p of promises) {
    const ok = ageMin <= p.minutes;
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${f} promises "${p.said}" (${p.minutes} min); stamp "${stamp.said}" is ${ageMin.toFixed(1)} min old`);
    if (!ok) {
      console.error(`FAIL ${f}: "${p.said}" is unmet - the page's own stamp is ${ageMin.toFixed(1)} minutes old against a ${p.minutes}-minute promise. State the real last check, or drop the cadence claim.`);
      failed = true;
    }
  }
}
process.exit(failed ? 1 : 0);
