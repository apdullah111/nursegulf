#!/usr/bin/env node
// The first visit's weight, measured on the served page and compared with a recorded baseline.
//
// Why this exists: on 13 December the entry bundle was 624 KB gzip because App.tsx imported the
// credits page statically and that page pulls the 1.96 MB interview bank in at module scope. Nothing
// noticed for weeks, because nothing measured the page a visitor actually loads. A build log shows
// what was built, not what a phone downloads.
//
// It is deliberately not in build:site. It needs the network, and a build that fails offline on a
// network check teaches everyone to skip the build. Run it on a schedule instead.
//
// The assertion is regression, not world-class: entry wire above 300 KB gzip, or more than ten per
// cent above the recorded baseline, fails. LCP is not measured here - that needs a browser on the
// guardian's phone profile, and inventing a second way to measure it would give two numbers for one
// fact.
//
// Usage: node scripts/check-page-weight.mjs [--write-baseline]
import fs from 'node:fs';

const BASE = process.env.WEIGHT_BASE || 'https://apdullah111.github.io/nursegulf';
const BASELINE = 'scripts/page-weight-baseline.json';
const CAP_KB = 300;
const DRIFT = 1.10;

const html = await (await fetch(`${BASE}/?v=${Date.now()}`)).text();
const urls = new Set();
for (const m of html.matchAll(/<script[^>]+src="([^"]+)"/g)) urls.add(m[1]);
for (const m of html.matchAll(/<link[^>]+href="([^"]+)"/g)) {
  if (/rel="(stylesheet|modulepreload|preload)"/.test(m[0]) && /\.(js|css)$/.test(m[1])) urls.add(m[1]);
}

const origin = new URL(BASE).origin;
let wire = 0;
const files = [];
for (const u of urls) {
  const full = u.startsWith('http') ? u : origin + (u.startsWith('/') ? u : `/${u}`);
  const r = await fetch(full, { headers: { 'accept-encoding': 'gzip, br' } });
  const raw = Buffer.from(await r.arrayBuffer());
  // fetch decompresses, so take the wire size from the header the host sent for the encoding
  const len = Number(r.headers.get('content-length') || 0) || raw.length;
  files.push({ file: u.split('/').pop(), kb: +(len / 1024).toFixed(1) });
  wire += len;
}
const entryKb = +(wire / 1024).toFixed(1);

if (process.argv.includes('--write-baseline')) {
  fs.writeFileSync(BASELINE, JSON.stringify({
    measured_at: new Date().toISOString(),
    base: BASE,
    entry_wire_kb: entryKb,
    files,
    note: 'Entry = the JavaScript and CSS the served HTML names, gzip on the wire. Credits and every other route chunk are off the entry by design and are not counted here.',
  }, null, 1) + '\n');
  console.log(`page-weight: baseline written, entry ${entryKb} KB across ${files.length} file(s)`);
  process.exit(0);
}

const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
const was = baseline.entry_wire_kb;
const problems = [];
if (entryKb > CAP_KB) problems.push(`entry wire ${entryKb} KB is above the ${CAP_KB} KB cap`);
if (entryKb > was * DRIFT) problems.push(`entry wire ${entryKb} KB is more than ${Math.round((DRIFT - 1) * 100)}% above the ${was} KB baseline`);

console.log(`page-weight: entry ${entryKb} KB gzip across ${files.length} file(s), baseline ${was} KB (${baseline.measured_at}); allowed ${(was * DRIFT).toFixed(1)} KB by the ${Math.round((DRIFT - 1) * 100)}% drift allowance, cap ${CAP_KB} KB`);
for (const f of files) console.log(`  ${String(f.kb).padStart(7)} KB  ${f.file}`);
/* The entry is the file that actually grows, and the total is what the assertion is written on, so a
   total inside the allowance can hide an entry that is past it on its own. That is reported, never
   gated: the check still passes or fails on exactly what it did before. */
const wasEntry = (baseline.files || []).find((f) => /^index-.*\.js$/.test(f.file || ''));
const nowEntry = files.find((f) => /^index-.*\.js$/.test(f.file || ''));
if (wasEntry && nowEntry) {
  const deltaKb = +(nowEntry.kb - wasEntry.kb).toFixed(1);
  const deltaPct = +(((nowEntry.kb / wasEntry.kb) - 1) * 100).toFixed(1);
  const over = nowEntry.kb > wasEntry.kb * DRIFT;
  console.log(`  entry alone: ${nowEntry.kb} KB against ${wasEntry.kb} KB in the baseline, ${deltaKb >= 0 ? '+' : ''}${deltaKb} KB, ${deltaPct >= 0 ? '+' : ''}${deltaPct}%`
    + (over ? ` - PAST the ${Math.round((DRIFT - 1) * 100)}% drift allowance on its own, though the total above is what the check asserts` : ' - inside the drift allowance on its own'));
}
if (problems.length) {
  console.error('REFUSED: the first visit got heavier');
  for (const p of problems) console.error('  ' + p);
  process.exit(1);
}
console.log(`page-weight: inside the ${CAP_KB} KB cap and inside the ${(was * DRIFT).toFixed(1)} KB the ${Math.round((DRIFT - 1) * 100)}% drift allowance permits above the ${was} KB baseline`);
