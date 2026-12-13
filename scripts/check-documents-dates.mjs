#!/usr/bin/env node
// A verified date may never move backwards on a host.
//
// The fault this exists for: pages.dev served /documents/ with every one of its 66 rows saying
// "9 Dec 2026" while github.io said "13 Dec 2026". The library was identical - same 64 files, same
// titles, same addresses, same hashes - so every check that compared the two hosts on content
// passed, and the manifest's own date was treated as plumbing. It was not plumbing: a visitor on
// the hostname the site publishes at was told that addresses checked today had been checked four
// days ago. A wrong claim about verification is the one thing this page cannot do.
//
// So the assertion is made against the served page rather than the manifest, because the page is
// what a reader gets, and it is made against a recorded baseline rather than against the other
// host, because neither host is the reference: the reference is the newest verification we know
// about. Every date the page prints - the header's sweep line and every row's own - must be that
// date or later. A host that is frozen, half-carried or overwritten backwards fails here.
//
// The baseline is advanced deliberately, by a person or a job that has seen the served pages:
//   node scripts/check-documents-dates.mjs --update
// It never advances itself, because a check that moves its own baseline cannot fail.
import fs from 'node:fs';

const HOSTS = [
  ['github.io', 'https://apdullah111.github.io/nursegulf'],
  ['pages.dev', 'https://nursegulf.pages.dev'],
];
const BASE = 'state/documents-dates.json';
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

const update = process.argv.includes('--update');
const base = JSON.parse(fs.readFileSync(BASE, 'utf8'));

function datesOnPage(html) {
  const out = [];
  for (const m of html.matchAll(/(\d{1,2}) ([A-Za-z]{3}) (\d{4})/g)) {
    const month = MONTHS[m[2].toLowerCase()];
    if (!month) continue;
    out.push(`${m[3]}-${String(month).padStart(2, '0')}-${String(Number(m[1])).padStart(2, '0')}`);
  }
  return out;
}

const cb = Date.now();
const seen = [];
for (const [name, baseUrl] of HOSTS) {
  const res = await fetch(`${baseUrl}/documents/?cb=${cb}`);
  if (!res.ok) { console.log(`${name}: HTTP ${res.status} - cannot read the page`); seen.push({ name, ok: false }); continue; }
  const html = await res.text();
  const dates = datesOnPage(html);
  const stamp = (html.match(/last sweep ([^<]+)</) || [])[1] || '(no sweep line)';
  const oldest = dates.slice().sort()[0];
  const counts = {};
  for (const d of dates) counts[d] = (counts[d] || 0) + 1;
  const summary = Object.keys(counts).sort().map((d) => `${d} x${counts[d]}`).join(', ');
  console.log(`${name}: last sweep ${stamp} | ${dates.length} date(s) on the page: ${summary || '(none)'}`);
  seen.push({ name, ok: true, dates, oldest });
}

if (update) {
  const newest = seen.filter((s) => s.ok).flatMap((s) => s.dates).sort().pop();
  if (!newest) { console.error('nothing read; baseline not moved'); process.exit(2); }
  if (base.newest && newest < base.newest) {
    console.error(`refusing to move the baseline backwards: ${base.newest} -> ${newest}`);
    process.exit(2);
  }
  fs.writeFileSync(BASE, JSON.stringify({ ...base, newest, updated_at: new Date().toISOString().slice(0, 19) + 'Z' }, null, 1) + '\n');
  console.log(`baseline: ${base.newest || '(none)'} -> ${newest}`);
  process.exit(0);
}

let bad = 0;
for (const s of seen) {
  if (!s.ok) { bad++; continue; }
  if (!s.dates.length) { console.log(`${s.name}: FAIL - no date on the page at all`); bad++; continue; }
  const stale = s.dates.filter((d) => d < base.newest);
  if (stale.length) {
    console.log(`${s.name}: FAIL - ${stale.length} date(s) older than the newest verification we know (${base.newest}); oldest ${s.oldest}`);
    bad++;
  } else {
    console.log(`${s.name}: ok - every date is ${base.newest} or later`);
  }
}
if (bad) {
  console.error(`documents-dates: ${bad} host(s) serve a verification date older than ${base.newest}`);
  process.exit(1);
}
console.log(`documents-dates: both hosts serve ${base.newest} or later`);
