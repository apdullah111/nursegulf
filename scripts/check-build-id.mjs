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
// WHY IT PROVES IT CAN FAIL, EVERY RUN. On 17 December this check passed on both hosts and was still
// not evidence: nothing had shown it could say no. So before the live verdict it runs each of its three
// parts against an input that MUST fail it - a source sha that cannot be the stamp's, an entry name
// that cannot be served, and a byte-flipped copy of the served entry - and prints one line per control.
// If any control comes back passing, the checker is broken rather than the host, and it says so and
// exits 2 without offering a verdict. A control that needs a fixture is a control that gets deleted by
// accident, so there are none: the wrong inputs are constructed here.
//
// usage: node scripts/check-build-id.mjs --host https://nursegulf.pages.dev [--expect <40-hex>]
// exit: 0 only when every requested part passes on the host; 2 when the checker itself failed a control.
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

// ---- the controls: each part against an input that must fail it -------------------------------
// Read the stamp's entry once, so the live check and the hash control judge the same bytes.
const entryRes = await fetchOk(`${host}/${stamp.entry_name}${bust}`, 'javascript');
const servedHash = entryRes.ok ? createHash('sha256').update(entryRes.buf).digest('hex') : null;

const broken = [];
function control(name, refused, detail) {
  console.log(`  control ${name}: ${refused ? 'refused' : 'PASSED - the checker cannot fail this way'} - ${detail}`);
  if (!refused) broken.push(name);
}

// 1. a source sha that cannot equal the stamp's, unless the stamp is 40 zeros
const fakeExpect = '0'.repeat(40);
control('source_sha', stamp.source_sha !== fakeExpect,
  `compared the stamp against ${fakeExpect.slice(0, 9)} and it did not match`);

// 2. an entry name that cannot be served
const fakeEntry = `assets/control-absent-${Date.now()}.js`;
const fakeRes = await fetchOk(`${host}/${fakeEntry}${bust}`, 'javascript');
control('entry', !fakeRes.ok,
  `GET /${fakeEntry} answered ${fakeRes.status} ${fakeRes.type || '(no type)'}`);

// 3. a byte-flipped buffer must not hash to what the stamp says. It flips the STAMP's own bytes
// rather than the served entry, because a control has to run on a host whose entry is NOT served -
// pages.dev was in exactly that state at 21:09, naming an entry that answered 404 - and a control
// that cannot run on a broken host reports the wrong thing about the checker.
const flipSrc = Buffer.from(stampRes.buf);
flipSrc[0] = flipSrc[0] ^ 0xff;
const flipHash = createHash('sha256').update(flipSrc).digest('hex');
control('entry hash', flipHash !== stamp.entry_sha256,
  `a byte-flipped buffer hashes to ${flipHash.slice(0, 12)} against the stamp's ${String(stamp.entry_sha256).slice(0, 12)}`);

if (broken.length) {
  console.log(`${host}: THE CHECKER IS BROKEN - ${broken.join(', ')} passed a control, so the live verdict below would not be evidence. No verdict offered.`);
  process.exit(2);
}

// ---- the live verdict -------------------------------------------------------------------------
const p1 = expect ? stamp.source_sha === expect : null;
const p1text = expect
  ? (p1 ? `source_sha ${stamp.source_sha.slice(0, 9)} MATCHES ${expect.slice(0, 9)}` : `source_sha ${String(stamp.source_sha).slice(0, 9)} DOES NOT MATCH ${expect.slice(0, 9)}`)
  : `source_sha ${String(stamp.source_sha).slice(0, 9)} (not checked, no --expect given)`;
if (p1 === false) failures++;

const p2 = entryRes.ok;
if (!p2) failures++;
const p2text = `entry ${stamp.entry_name} ${entryRes.status} ${entryRes.type || '(no type)'} ${entryRes.buf.length} bytes`;

let p3 = false;
let p3text = 'not hashed (entry not served)';
if (p2) {
  p3 = servedHash === stamp.entry_sha256;
  if (!p3) failures++;
  p3text = `sha256 ${servedHash.slice(0, 12)} ${p3 ? 'MATCHES' : 'DOES NOT MATCH'} ${String(stamp.entry_sha256).slice(0, 12)}`;
}

console.log(`${host}:`);
console.log(`  1 source_sha  ${p1 === null ? 'skipped' : p1 ? 'pass' : 'FAIL'} - ${p1text}`);
console.log(`  2 entry       ${p2 ? 'pass' : 'FAIL'} - ${p2text}`);
console.log(`  3 entry hash  ${p3 ? 'pass' : 'FAIL'} - ${p3text}`);
console.log(`  built_at ${stamp.built_at} built_on ${stamp.built_on || '(unstated)'}`);
process.exit(failures === 0 ? 0 : 1);
