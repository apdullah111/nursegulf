#!/usr/bin/env node
// Do the two hosts serve the same feed?
//
// The hosts are supposed to differ on exactly one line: each stamps generated_at with the build that
// shipped it, so github.io carries the collector's stamp and pages.dev carries the build's. Comparing
// sizes or bytes across hosts therefore reports a difference that is correct and has to be explained
// away every time - which is how a real difference gets waved through with it.
//
// So the assertion is content: same rows, same values, with generated_at excluded. A host that is a
// generation behind shows up as a content difference, not as a number to interpret.
//
// Usage: node scripts/check-feeds-agree.mjs [--verbose]
import { createHash } from 'node:crypto';

const HOSTS = [
  ['github.io', 'https://apdullah111.github.io/nursegulf'],
  ['pages.dev', 'https://nursegulf.pages.dev'],
];
const FEEDS = ['courses', 'events', 'scholarships', 'jobs', 'bank'];
const verbose = process.argv.includes('--verbose');
const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);

// the fields a host legitimately owns: the stamp of the build that shipped the file
const HOST_OWNED = ['generated_at'];

/* A feed's `sweep` block carries two things that are stamps rather than content: `at`, the moment the
   sweep that produced this file ran, and `previous`, the sweep before it. The scheduled refresher
   writes main and cf-root only receives a feed when a publish carries it, so between publishes
   github.io's sweep is one generation ahead of pages.dev's while every row is identical - which is
   what this instrument reported at 13:31 on 13 December (both hosts 102,201 bytes, same 42 entries,
   sweep.at 11:24:22Z against 11:06:27Z). Those two fields are excluded; every count inside the block
   is still compared, so a sweep that disagrees about what it found still fails. */
const STAMP_IN_SWEEP = ['at', 'previous'];

const canon = (j) => {
  const copy = { ...j };
  for (const k of HOST_OWNED) delete copy[k];
  if (copy.sweep && typeof copy.sweep === 'object' && !Array.isArray(copy.sweep)) {
    copy.sweep = { ...copy.sweep };
    for (const k of STAMP_IN_SWEEP) delete copy.sweep[k];
  }
  return JSON.stringify(copy);
};

let bad = 0;
for (const feed of FEEDS) {
  const read = {};
  for (const [tag, base] of HOSTS) {
    const url = `${base}/${feed}/index.json?v=${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
    try {
      const r = await fetch(url);
      const raw = Buffer.from(await r.arrayBuffer());
      read[tag] = { status: r.status, bytes: raw.length, text: raw.toString('utf8') };
      read[tag].json = JSON.parse(read[tag].text);
    } catch (e) {
      read[tag] = { error: e.message };
    }
  }
  const [a, b] = HOSTS.map(([tag]) => tag);
  if (read[a].error || read[b].error) {
    console.log(`${feed}: FAIL unreadable - ${a} ${read[a].error || read[a].status}, ${b} ${read[b].error || read[b].status}`);
    bad++;
    continue;
  }
  const ca = canon(read[a].json);
  const cb = canon(read[b].json);
  const stamp = (t) => read[t].json.generated_at || '(none)';
  const detail = `${a} ${read[a].bytes}B stamp ${stamp(a)} | ${b} ${read[b].bytes}B stamp ${stamp(b)}`;
  if (ca === cb) {
    console.log(`${feed}: identical apart from the stamp each host writes - ${detail}`);
    if (verbose) console.log(`  content sha256 ${sha(ca)}`);
    continue;
  }
  // say what differs rather than that something does
  const keys = new Set([...Object.keys(read[a].json), ...Object.keys(read[b].json)]);
  const differing = [...keys]
    .filter((k) => !HOST_OWNED.includes(k))
    .filter((k) => JSON.stringify(read[a].json[k]) !== JSON.stringify(read[b].json[k]));
  console.log(`${feed}: FAIL the two hosts do not serve the same content - ${detail}`);
  console.log(`  differing top-level key(s): ${differing.join(', ') || '(none - same keys, different order?)'}`);
  for (const k of differing.slice(0, 3)) {
    const va = JSON.stringify(read[a].json[k]) || '';
    const vb = JSON.stringify(read[b].json[k]) || '';
    console.log(`  ${k}: ${a} sha ${sha(va)} (${va.length} chars) | ${b} sha ${sha(vb)} (${vb.length} chars)`);
  }
  bad++;
}
if (bad) {
  console.log(`feeds-agree: ${bad} feed(s) differ`);
  process.exit(1);
}
console.log(`feeds-agree: ${FEEDS.length} feed(s) identical apart from the stamp each host writes`);
