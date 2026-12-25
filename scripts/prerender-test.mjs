#!/usr/bin/env node
/* The two things scripts/prerender.mjs writes into every page, tested without a build.

   A build here needs node_modules, so the prerender step cannot be run to check its output. Both
   pieces it owns are pure functions on purpose, so they can be exercised against the real manifest
   and against the shapes that would break them:

     node scripts/prerender-test.mjs

   What it holds:
     * the inline summary carries only the keys something reads, and is a fraction of the manifest
       it is copied from - the whole file was 78,817 bytes on every served page;
     * a value containing </script> cannot end the tag early;
     * the 404 document gets its own title and a noindex, and keeps everything else. */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inlineSummary, inlineSummaryTag, INLINE_KEYS } from './bank-inline.mjs';
import { notFoundDocument, NOT_FOUND_TITLE } from './not-found.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;
const failures = [];
const check = (name, fn) => {
  try { fn(); passed++; console.log(`ok    ${name}`); }
  catch (e) { failures.push({ name, message: e.message }); console.log(`FAIL  ${name}: ${e.message}`); }
};
const eq = (a, b, what) => { if (a !== b) throw new Error(`${what}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
const ok = (v, what) => { if (!v) throw new Error(what); };

const manifestText = readFileSync(join(root, 'public/bank/index.json'), 'utf8');
const manifest = JSON.parse(manifestText);
const tag = inlineSummaryTag(manifest);
const tagJson = JSON.parse(tag.replace(/^.*?>/, '').replace(/<\/script>$/, ''));

check('the inline summary carries the keys the app reads and no others', () => {
  eq(Object.keys(tagJson).sort().join(','), [...INLINE_KEYS].sort().join(','), 'keys');
  for (const gone of ['topics', 'files', 'notes']) ok(!(gone in tagJson), `${gone} must not travel with the tag`);
});

check('the tag is a small fraction of the manifest it is copied from', () => {
  const full = Buffer.byteLength(manifestText);
  const inline = Buffer.byteLength(tag);
  console.log(`      manifest ${full} bytes -> tag ${inline} bytes (${(100 - (inline / full) * 100).toFixed(1)}% smaller)`);
  ok(inline < full / 20, `the tag should be under a twentieth of the manifest, was ${inline} of ${full}`);
});

check('the counts and totals the landing paints from survive', () => {
  ok(tagJson.counts && Object.keys(tagJson.counts).length > 0, 'counts must survive');
  ok(tagJson.totals && Object.keys(tagJson.totals).length > 0, 'totals must survive');
});

check('a value containing </script> cannot end the tag early', () => {
  const hostile = { counts: { gulf: { evil: 1 } }, summary: { note: '</script><img src=x onerror=alert(1)>' } };
  const t = inlineSummaryTag(hostile);
  ok(!t.includes('</script><img'), 'raw </script> must not appear inside the tag');
  const back = JSON.parse(t.replace(/^.*?>/, '').replace(/<\/script>$/, ''));
  eq(back.summary.note, hostile.summary.note, 'the value round-trips unchanged');
});

check('a manifest with none of the keys produces an empty object, not a crash', () => {
  eq(JSON.stringify(inlineSummary({ files: ['a'], notes: [] })), '{}', 'empty');
  eq(JSON.stringify(inlineSummary(null)), '{}', 'null manifest');
});

const shell = '<!doctype html><html><head><title>NurseGulf Practice</title><meta charset="UTF-8" /></head><body><div id="root"></div><script type="application/json" id="ng-bank-summary">{"counts":{}}</script></body></html>';
const nf = notFoundDocument(shell);

check('the 404 document gets its own title', () => {
  ok(nf.includes(`<title>${NOT_FOUND_TITLE}</title>`), 'the 404 title must be there');
  ok(!nf.includes('<title>NurseGulf Practice</title>'), 'the landing title must be gone');
});

check('the 404 document is not indexable', () => {
  ok(/<meta name="robots" content="noindex"/.test(nf), 'noindex must be present');
});

check('the 404 document still boots the app', () => {
  ok(nf.includes('<div id="root"></div>'), 'the root div must survive');
  ok(nf.includes('id="ng-bank-summary"'), 'the inline summary must survive');
  eq(nf.split('</head>').length, 2, 'exactly one head close');
});

check('a shell with no head close still yields a document', () => {
  const t = notFoundDocument('<html><head><title>x</title></head>');
  ok(t.includes(NOT_FOUND_TITLE), 'title still replaced');
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
