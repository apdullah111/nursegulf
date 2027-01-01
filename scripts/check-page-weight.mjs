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
// THE SIZE IS ONLY MEANINGFUL FOR A BODY THAT WAS READ. On 21 December this check refused at 13:03 with
// ng-intro.js at 53.6 KB and passed at 13:04 with the same files at 7.7 KB: it took each file's size
// from the response's content-length header, so one response that carried a larger body under that
// name - a challenge or error page in the file's place - read as a fatter file. A header is a claim
// about a body nobody read, which is the same defect as the documents check date, one layer down.
// So the body is read, its size is gzip -9 of those bytes, and a body that is not the file the host
// says it serves is refused in those words rather than reported as a number: an HTML document in a
// script's place, or an entry whose sha256 is not the one the host's own build-id.json declares. The
// identity comes from the host's stamp and never from a previous response, because a response that
// recurs would otherwise become its own baseline.
//
// The assertion is regression, not world-class: entry wire above 300 KB gzip, or more than ten per
// cent above the recorded baseline, fails. LCP is not measured here - that needs a browser on the
// guardian's phone profile, and inventing a second way to measure it would give two numbers for one
// fact.
//
// THE SUBJECT IS THE SERVED BYTES, NOT THE TREE (31 December 2026). main's ruling, after this check
// refused at 10:48 with "the served page names /nursegulf/assets/index-e1vgYw1c.js, which the build did
// not produce": it required every served body to be byte-identical to dist/, which is only true in the
// window between a publish and the next build. A build that is not followed by a publish - the normal
// state after any repair - made this check red with a file list that reads as a size regression. The
// question it exists to answer is "how much does a reader download", and dist/ is an intermediate that
// answers a different question. So the body is measured as served, its size is gzip -9 of those bytes
// (measured, not read from a content-length header), and its identity is checked against the HOST'S OWN
// stamp: the page names an entry, build-id.json names that entry's sha256, and the served bytes must
// hash to it. That is the host agreeing with itself, which is the only integrity claim available without
// the tree - and it is a stronger one than "equals some file on this box".
//
// Usage: node scripts/check-page-weight.mjs [--write-baseline] [--self-test]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';

const BASE = process.env.WEIGHT_BASE || 'https://apdullah111.github.io/nursegulf';
const BASELINE = 'scripts/page-weight-baseline.json';

const UNREACHABLE = 'unreachable';
const WRONG_DOCUMENT = 'wrong-document';

/* TWO DIFFERENT NON-VERDICTS, TWO DIFFERENT CODES. main, 26 December 2026: "an instrument that cannot
   read what it measures is indistinguishable, in a log, from a site that is down". Until today both
   cases exited 2, so a host that was merely serving a build other than the one build-id.json declared
   - which is what github.io did for two hours this morning - read in the log exactly like a host that
   did not answer. The classes are now separate: 2 means the document could not be reached, 5 means it
   was reached and is not the page this build produced. Neither is a pass, and the first line names
   the class so a grep can tell them apart without reading the sentence. */
const REFUSAL_EXIT = { [UNREACHABLE]: 2, [WRONG_DOCUMENT]: 5 };
const CAP_KB = 300;
const DRIFT = 1.10;

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/* One comparison, so the self-test exercises the same code the run does. Returns null when the body is
   the file the host's own stamp describes, or the refusal in words when it is not.

   Two cases, because only the entry has a hash to compare against:
   - a JS or CSS URL that answers with an HTML document is a challenge, an error page or a redirect
     landing in the file's place, whatever its size says;
   - the entry chunk must hash to the entry_sha256 the host's build-id.json declares for it.
   The stamp's hash is truncated to 16 hex characters in build-id.json, so the comparison is on the
   prefix the stamp actually carries - and it says so when it refuses. */
function identityRefusal(u, served, stamp) {
  const name = u.split('/').pop();
  if (!served || served.length < 200) {
    return `the body served for ${u} was ${served ? served.length : 0} bytes, which is not a file`;
  }
  const head = served.subarray(0, 200).toString('utf8').trim().toLowerCase();
  if (/\.(js|css)$/i.test(name) && (head.startsWith('<!doctype') || head.startsWith('<html'))) {
    return `an HTML document was served in place of ${u} (${served.length} bytes) - a challenge or error page, not the file`;
  }
  if (stamp && stamp.entryName && stamp.entrySha && name === stamp.entryName.split('/').pop()) {
    const got = sha(served);
    if (!got.startsWith(stamp.entrySha)) {
      return `the body served for ${u} hashes to ${got.slice(0, 16)}, and this host's own build-id.json says that entry is ${stamp.entrySha}`
        + ' - the host disagrees with itself about what it serves';
    }
  }
  return null;
}

/* The wire size, measured rather than claimed: gzip -9 of the bytes that arrived. A content-length
   header is a claim about a body, and on 21 December this check read one as a size. */
function wireBytes(buf) {
  return zlib.gzipSync(buf, { level: 9 }).length;
}

function selfTest() {
  let bad = 0;
  const realJs = Buffer.from('console.log("the served bundle");\n' + 'x'.repeat(4000));
  const stamp = { entryName: 'assets/index-abc.js', entrySha: sha(realJs).slice(0, 16) };
  const substituted = Buffer.from('<!doctype html><title>Just a moment...</title>' + 'x'.repeat(5000));
  const refusal = identityRefusal('/nursegulf/assets/index-abc.js', substituted, stamp);
  if (!refusal || !/HTML document was served in place of/.test(refusal)) {
    console.log('FAIL: a substituted body was not refused in the words the refusal must use: ' + refusal);
    bad++;
  } else {
    console.log('ok    a challenge page served in place of the bundle is refused: ' + refusal.slice(0, 80) + '...');
  }
  const match = identityRefusal('/nursegulf/assets/index-abc.js', realJs, stamp);
  if (match !== null) {
    console.log('FAIL: the entry the stamp describes did not pass against itself: ' + match);
    bad++;
  } else {
    console.log('ok    control: an entry whose sha256 is the one its stamp declares passes');
  }
  const wrongSha = identityRefusal('/nursegulf/assets/index-abc.js', realJs, { entryName: 'assets/index-abc.js', entrySha: 'deadbeefdeadbeef' });
  if (!wrongSha || !/disagrees with itself/.test(wrongSha)) {
    console.log('FAIL: an entry whose sha256 is not the stamp\'s was not refused');
    bad++;
  } else {
    console.log('ok    a host disagreeing with its own stamp is refused: ' + wrongSha.slice(0, 90) + '...');
  }
  const tiny = identityRefusal('/nursegulf/assets/index-abc.js', Buffer.from('x'), stamp);
  if (!tiny || !/which is not a file/.test(tiny)) {
    console.log('FAIL: a body too small to be a file was not refused');
    bad++;
  } else {
    console.log('ok    a body of a few bytes is refused');
  }
  const css = identityRefusal('/nursegulf/assets/index-abc.css', Buffer.from('body{' + 'color:red;'.repeat(400) + '}'), stamp);
  if (css !== null) {
    console.log('FAIL: a stylesheet was refused as if it were the entry: ' + css);
    bad++;
  } else {
    console.log('ok    control: a stylesheet is not held to the entry stamp');
  }
  /* The wire size is measured, not claimed: gzip -9 of the bytes that arrived. */
  const gz = wireBytes(realJs);
  const noise = crypto.randomBytes(4000);   // incompressible: a measurement that returned a constant would show here
  const noiseGz = wireBytes(noise);
  const compresses = gz < realJs.length;                       // repetitive text must shrink
  const doesNotCompressNoise = noiseGz > noise.length * 0.9;    // incompressible bytes must not
  if (!(compresses && doesNotCompressNoise)) {
    console.log(`FAIL: the wire size is not a gzip of the body: ${gz} for ${realJs.length} repetitive bytes, ${noiseGz} for ${noise.length} noise bytes`);
    bad++;
  } else {
    console.log(`ok    the wire size is measured from the body: ${gz} bytes gzip -9 for ${realJs.length} raw repetitive, ${noiseGz} for ${noise.length} raw noise`);
  }
  /* The cases the broken version could not have produced: it measured 0 KB and passed on a document
     that named nothing. These assert the refusal, not a number. */
  const noAssets = documentRefusal({ status: 200, headers: { get: () => 'text/html; charset=utf-8' } },
    '<!doctype html><html><head><title>NurseGulf</title></head><body>' + 'x'.repeat(400) + '</body></html>', 'assets/index-abc.js');
  if (!noAssets || noAssets.cls !== 'wrong-document' || REFUSAL_EXIT[noAssets.cls] !== 5) {
    console.log('FAIL: a document naming no assets was not refused: ' + noAssets);
    bad++;
  } else {
    console.log('ok    a document naming no assets is refused as wrong-document, exit 5: ' + noAssets.why.slice(0, 80));
  }
  const errPage = documentRefusal({ status: 503, headers: { get: () => 'text/html' } }, '<html><body>Service Unavailable</body></html>', 'assets/index-abc.js');
  if (!errPage || errPage.cls !== 'unreachable' || REFUSAL_EXIT[errPage.cls] !== 2 || !/HTTP 503/.test(errPage.why)) {
    console.log('FAIL: a 503 was not refused as unmeasurable');
    bad++;
  } else {
    console.log('ok    a 503 is refused as unreachable, exit 2: ' + errPage.why);
  }
  // The skew that produced this morning's constant exit 2: a page that answers 200 with real HTML and
  // names a DIFFERENT entry from the one the build declares. It must be wrong-document, must name the
  // entry it actually carries, and must not be mistaken for an unreachable host.
  const skewed = documentRefusal({ status: 200, headers: { get: () => 'text/html; charset=utf-8' } },
    '<!doctype html><html><head><script type="module" src="/nursegulf/assets/index-old111.js"></script></head><body>' + 'z'.repeat(400) + '</body></html>', 'assets/index-new222.js');
  const skewGood = skewed && skewed.cls === 'wrong-document' && /names assets\/index-old111\.js/.test(skewed.why);
  if (!skewGood) {
    console.log('FAIL: a page naming the previous entry was not refused as wrong-document naming it');
    bad++;
  } else {
    console.log('ok    a page naming the previous entry is wrong-document and names it: ' + skewed.why.slice(0, 90));
  }
  const goodDoc = documentRefusal({ status: 200, headers: { get: () => 'text/html; charset=utf-8' } },
    '<!doctype html><html><head><script type="module" crossorigin src="/nursegulf/assets/index-abc.js"></script></head><body>' + 'y'.repeat(400) + '</body></html>', 'assets/index-abc.js');
  if (goodDoc !== null) {
    console.log('FAIL: a good document was refused: ' + JSON.stringify(goodDoc));
    bad++;
  } else {
    console.log('ok    control: a good document passes');
  }
  console.log('page-weight self-test:', bad === 0 ? 'PASS' : `FAIL (${bad})`);
  return bad === 0 ? 0 : 1;
}

if (process.argv.includes('--self-test')) process.exit(selfTest());

/* A DOCUMENT THAT IS NOT THE SITE MUST NOT BE MEASURED AS IF IT WERE. main's ruling, 21 December 2026:
   this check read the served page with no status and no body check, so an error page, a 503, a challenge
   or a redirect elsewhere produced no script tags, measured 0 KB, and printed "inside the cap". A green
   run that never saw the page is the same class as a size taken from a content-length header. The
   document must answer 200 with an HTML content type AND name the entry asset build-id.json declares;
   anything else exits 2 - could not measure - and never 0. */

function documentRefusal(res, body, entryName) {
  if (!res || res.status !== 200) return { cls: UNREACHABLE, why: `the page answered HTTP ${res ? res.status : 'nothing'}` };
  const ct = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
  if (!/text\/html/i.test(ct)) return { cls: UNREACHABLE, why: `the page answered with content-type "${ct || 'none'}", which is not HTML` };
  if (!body || body.length < 200) return { cls: UNREACHABLE, why: `the page body was ${body ? body.length : 0} bytes, which is not the site` };
  if (entryName && !body.includes(entryName)) {
    // Name what the page DOES carry: the difference between "the host is mid-publish" and "this is a
    // different page" is the entry the page names, and printing it is what made this morning's skew
    // diagnosable in one line instead of an hour.
    const named = (body.match(/assets\/index-[A-Za-z0-9_-]+\.js/g) || [])[0] || 'no entry asset';
    return { cls: WRONG_DOCUMENT, why: `the page names ${named}, not ${entryName}, the entry asset build-id.json declares - so this is not the page this build produced` };
  }
  if (!/<script[^>]+src=/.test(body)) return { cls: WRONG_DOCUMENT, why: 'the page names no script at all, so there is nothing to weigh' };
  return null;
}

const docRes = await fetch(`${BASE}/?v=${Date.now()}`);
const html = await docRes.text();
let declaredEntry = '';
let stamp = null;
try {
  const idRes = await fetch(`${BASE}/build-id.json?v=${Date.now()}`);
  if (idRes.ok) {
    const id = await idRes.json();
    declaredEntry = id.entry_name || '';
    /* The host's own account of the bytes it serves: entry name and the sha256 it recorded for that
       entry. This is what the served body is now held to, in place of a file on this box. */
    stamp = { entryName: declaredEntry, entrySha: id.entry_sha256 || '' };
  }
} catch { /* the refusal below still fires when the page names no script */ }
const docProblem = documentRefusal(docRes, html, declaredEntry);
if (docProblem) {
  const code = REFUSAL_EXIT[docProblem.cls] || 2;
  console.error(`page-weight: COULD NOT MEASURE [${docProblem.cls}] - ` + docProblem.why);
  console.error(`  Exit ${code}, not a pass: a document that is not the site cannot be weighed, and a zero here`);
  console.error(`  would read as a perfect score. ${docProblem.cls === UNREACHABLE
    ? 'Re-run when the host answers, or read ' + BASE + '/ yourself.'
    : 'The host answered: it is serving a page that is not the build its own build-id.json declares.'}`);
  process.exit(code);
}
const urls = new Set();
for (const m of html.matchAll(/<script[^>]+src="([^"]+)"/g)) urls.add(m[1]);
for (const m of html.matchAll(/<link[^>]+href="([^"]+)"/g)) {
  if (/rel="(stylesheet|modulepreload|preload)"/.test(m[0]) && /\.(js|css)$/.test(m[1])) urls.add(m[1]);
}

const origin = new URL(BASE).origin;
let wire = 0;
const files = [];
const problems = [];
for (const u of urls) {
  const full = u.startsWith('http') ? u : origin + (u.startsWith('/') ? u : `/${u}`);
  const r = await fetch(full, { headers: { 'accept-encoding': 'gzip, br' } });
  const raw = Buffer.from(await r.arrayBuffer());
  if (!r.ok) {
    problems.push(`the host answered HTTP ${r.status} for ${u}, so what a reader downloads cannot be measured`);
    files.push({ file: u.split('/').pop(), kb: null, refused: true });
    continue;
  }
  const refusal = identityRefusal(u, raw, stamp);
  if (refusal) {
    problems.push(refusal);
    files.push({ file: u.split('/').pop(), kb: null, refused: true });
    continue;
  }
  // Measured, not claimed: gzip -9 of the bytes that arrived. fetch decompressed the response, so the
  // content-length header describes a different body from the one in hand and is not read at all.
  const len = wireBytes(raw);
  files.push({ file: u.split('/').pop(), kb: +(len / 1024).toFixed(1), raw_bytes: raw.length });
  wire += len;
}
const entryKb = +(wire / 1024).toFixed(1);

if (process.argv.includes('--write-baseline')) {
  if (problems.length) {
    for (const p of problems) console.log('REFUSED: ' + p);
    console.log('page-weight: refusing to write a baseline from bodies the build did not produce');
    process.exit(1);
  }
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
const integrity = problems.slice();   // bodies that are not the build's file: refused in their own words
if (entryKb > CAP_KB) problems.push(`entry wire ${entryKb} KB is above the ${CAP_KB} KB cap`);
if (entryKb > was * DRIFT) problems.push(`entry wire ${entryKb} KB is more than ${Math.round((DRIFT - 1) * 100)}% above the ${was} KB baseline`);
const sizeProblems = problems.slice(integrity.length);

/* THE MEASUREMENT LINE IS NOT PRINTED OVER A REFUSAL (31 December 2026). A body that failed its
   identity check has no size to contribute, so a total printed above the refusal reads as a measured
   number when it is a sum of the files that happened to pass. The refusal is printed first and alone. */
if (integrity.length) {
  for (const p of integrity) console.error('REFUSED: ' + p);
  console.error(`  ${files.length - integrity.length} of ${files.length} file(s) were read and measured; the entry total is not printed because one body is not the file the host says it serves`);
  process.exit(1);
}
console.log(`page-weight: entry ${entryKb} KB gzip across ${files.length} file(s), baseline ${was} KB (${baseline.measured_at}); allowed ${(was * DRIFT).toFixed(1)} KB by the ${Math.round((DRIFT - 1) * 100)}% drift allowance, cap ${CAP_KB} KB`);
for (const f of files) console.log(`  ${f.refused ? '  refused' : String(f.kb).padStart(7)} KB  ${f.file}`);
/* The entry is the file that actually grows, and the total is what the assertion is written on, so a
   total inside the allowance can hide an entry that is past it on its own. That is reported, never
   gated: the check still passes or fails on exactly what it did before. */
const wasEntry = (baseline.files || []).find((f) => /^index-.*\.js$/.test(f.file || ''));
const nowEntry = files.find((f) => /^index-.*\.js$/.test(f.file || ''));

if (wasEntry && nowEntry && nowEntry.kb != null) {
  const deltaKb = +(nowEntry.kb - wasEntry.kb).toFixed(1);
  const deltaPct = +(((nowEntry.kb / wasEntry.kb) - 1) * 100).toFixed(1);
  const over = nowEntry.kb > wasEntry.kb * DRIFT;
  console.log(`  entry alone: ${nowEntry.kb} KB against ${wasEntry.kb} KB in the baseline, ${deltaKb >= 0 ? '+' : ''}${deltaKb} KB, ${deltaPct >= 0 ? '+' : ''}${deltaPct}%`
    + (over ? ` - PAST the ${Math.round((DRIFT - 1) * 100)}% drift allowance on its own, though the total above is what the check asserts` : ' - inside the drift allowance on its own'));
}
if (sizeProblems.length) {
  console.error('REFUSED: the first visit got heavier');
  for (const p of sizeProblems) console.error('  ' + p);
  process.exit(1);
}
console.log(`page-weight: inside the ${CAP_KB} KB cap and inside the ${(was * DRIFT).toFixed(1)} KB the ${Math.round((DRIFT - 1) * 100)}% drift allowance permits above the ${was} KB baseline`);
