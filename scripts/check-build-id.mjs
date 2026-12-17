#!/usr/bin/env node
// Three-part check of a host's build-id.json, taken as a THIRD READING at check time.
//
// WHY THREE PARTS. A stamp whose entry hash was read from the host and then checked against the same
// host is tautological: it can only pass. On 17 December pages.dev served github.io's stamp for an hour
// and every comparison inside the publish agreed, because the publish was comparing its own record with
// itself. So this check asks three separate questions and reports each one, never folding them into a
// single verdict:
//   1. source_sha  - does the stamp name the source commit the deploy was supposed to carry? (--expect)
//   2. entry_name  - is that entry served right now, with a javascript content type?
//   3. entry_sha256- do the bytes served now hash to what the stamp says?
// Part 1 is the one that carries weight across hosts; parts 2 and 3 are corroboration that the stamp
// describes a real file. A host can satisfy 2 and 3 while failing 1 - that is exactly what pages.dev did
// while it was serving github.io's stamp - and this prints which parts passed rather than a pass/fail.
//
// usage: node scripts/check-build-id.mjs --host https://nursegulf.pages.dev [--expect <40-hex>]
// exit: 0 only when every requested part passes on the host.
import { createHash } from 'node:crypto';

const args = process.argv.slice(2);
function opt(name, dflt) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
}
const host = (opt('--host', '') || '').replace(/\/$/, '');
const expect = opt('--expect', '');
if (!host) {
  console.error('check-build-id: --host is required');
  process.exit(2);
}

const bust = `?cb=${Date.now()}`;
let failures = 0;

async function fetchOk(url, want) {
  const r = await fetch(url, { headers: { 'cache-control': 'no-cache' } });
  const buf = Buffer.from(await r.arrayBuffer());
  const type = r.headers.get('content-type') || '';
  return { status: r.status, type, buf, ok: r.ok && (want ? type.includes(want) : true) };
}

const stampRes = await fetchOk(`${host}/build-id.json${bust}`, 'json');
if (!stampRes.ok) {
  console.log(`${host}: FAIL part 0 - /build-id.json ${stampRes.status} ${stampRes.type} (${stampRes.buf.length} bytes)`);
  process.exit(1);
}
let stamp;
try {
  stamp = JSON.parse(stampRes.buf.toString('utf8'));
} catch (e) {
  console.log(`${host}: FAIL part 0 - /build-id.json is not JSON: ${e.message}`);
  process.exit(1);
}

const p1 = expect ? stamp.source_sha === expect : null;
const p1text = expect
  ? (p1 ? `source_sha ${stamp.source_sha.slice(0, 9)} MATCHES ${expect.slice(0, 9)}` : `source_sha ${String(stamp.source_sha).slice(0, 9)} DOES NOT MATCH ${expect.slice(0, 9)}`)
  : `source_sha ${String(stamp.source_sha).slice(0, 9)} (not checked, no --expect given)`;
if (p1 === false) failures++;

const entryRes = await fetchOk(`${host}/${stamp.entry_name}${bust}`, 'javascript');
const p2 = entryRes.ok;
if (!p2) failures++;
const p2text = `entry ${stamp.entry_name} ${entryRes.status} ${entryRes.type || '(no type)'} ${entryRes.buf.length} bytes`;

let p3 = false;
let p3text = 'not hashed (entry not served)';
if (p2) {
  const got = createHash('sha256').update(entryRes.buf).digest('hex');
  p3 = got === stamp.entry_sha256;
  if (!p3) failures++;
  p3text = `sha256 ${got.slice(0, 12)} ${p3 ? 'MATCHES' : 'DOES NOT MATCH'} ${String(stamp.entry_sha256).slice(0, 12)}`;
}

console.log(`${host}:`);
console.log(`  1 source_sha  ${p1 === null ? 'skipped' : p1 ? 'pass' : 'FAIL'} - ${p1text}`);
console.log(`  2 entry       ${p2 ? 'pass' : 'FAIL'} - ${p2text}`);
console.log(`  3 entry hash  ${p3 ? 'pass' : 'FAIL'} - ${p3text}`);
console.log(`  built_at ${stamp.built_at} built_on ${stamp.built_on || '(unstated)'}`);
process.exit(failures === 0 ? 0 : 1);
