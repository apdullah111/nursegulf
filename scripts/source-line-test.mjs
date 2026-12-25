#!/usr/bin/env node
/* Asserts that every citation in the bank can become the line the item view prints, and that an
   item with no citation prints nothing.

   The failure this exists for is silent. A source block that is the wrong shape - a list where an
   object belongs, a title missing - makes scripts/source-line.mjs return null, the view renders
   nothing, and the page looks the same as an item that was never sourced. That is how the
   interview bank ended up saying "every item says where it came from" over 14 items that said
   nothing. A count is the only thing that notices: the items carrying a source must equal the
   items that produce a line, and a difference names the ids.

     node scripts/source-line-test.mjs [--bank <dir>]

   --bank points it at a copy, which is how the failure path was proved: a batch with one item whose
   source is a list, and the run goes red naming that item. */
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { sourceLine, sourceLines, declaredSourceCount, DEFAULT_LICENCE } from './source-line.mjs';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';

const root = process.cwd();
const at = process.argv.indexOf('--bank');
const bankDir = at >= 0 ? process.argv[at + 1] : path.join(root, BANK_INPUT);

const failures = [];
const fail = (what, detail) => failures.push({ what, detail });

/* ------------------------------------------------------------------ fixtures
   Each of these is a shape the bank has actually carried or plausibly will: the list is the
   interview defect, the rest are the ways a block can be half written. The expected output is
   pinned exactly, so a change to the rule is a change to this file rather than a quiet drift. */
const fixtures = [
  ['an object with a title, a section and a url', { title: 'Book, section 2.2 Prevention', url: 'https://example.test/a', section: 'Prevention', licence: DEFAULT_LICENCE },
    { title: 'Book, section 2.2 Prevention', fullTitle: 'Book, section 2.2 Prevention', url: 'https://example.test/a', section: '', licence: '', line: 'Book, section 2.2 Prevention' }],
  ['a section the title already names', { title: 'Book, section 2.2 Prevention', url: 'https://example.test/a', section: 'Prevention' },
    { title: 'Book, section 2.2 Prevention', fullTitle: 'Book, section 2.2 Prevention', url: 'https://example.test/a', section: '', licence: '', line: 'Book, section 2.2 Prevention' }],
  ['a section the title does not name', { title: 'Book', url: 'https://example.test/a', section: 'Prevention' },
    { title: 'Book', fullTitle: 'Book', url: 'https://example.test/a', section: 'Prevention', licence: '', line: 'Book, Prevention' }],
  ['a licence that is not the default', { title: 'Book', url: 'https://example.test/a', licence: 'CC BY-NC-ND 4.0' },
    { title: 'Book', fullTitle: 'Book', url: 'https://example.test/a', section: '', licence: 'CC BY-NC-ND 4.0', line: 'Book (CC BY-NC-ND 4.0)' }],
  ['a publisher bracket at the end of the title', { title: 'Cryptorchidism (StatPearls, NCBI Bookshelf NBK470270)', url: 'https://example.test/a', section: 'Complications' },
    { title: 'Cryptorchidism', fullTitle: 'Cryptorchidism (StatPearls, NCBI Bookshelf NBK470270)', url: 'https://example.test/a', section: 'Complications', licence: '', line: 'Cryptorchidism, Complications' }],
  ['a licence written as a sentence', { title: 'Book', url: 'https://example.test/a', licence: 'StatPearls is distributed under CC BY-NC-ND 4.0; the item cites the facts and does not reproduce the article text.' },
    { title: 'Book', fullTitle: 'Book', url: 'https://example.test/a', section: '', licence: 'CC BY-NC-ND 4.0', line: 'Book (CC BY-NC-ND 4.0)' }],
  ['a public-domain licence', { title: 'Book', licence: 'Public domain (US federal government work, CDC/ATSDR; attribution required)' },
    { title: 'Book', fullTitle: 'Book', url: '', section: '', licence: 'Public domain', line: 'Book (Public domain)' }],
  ['a url that is not a url', { title: 'Book', url: 'see the handbook', section: 'Prevention' },
    { title: 'Book', fullTitle: 'Book', url: '', section: 'Prevention', licence: '', line: 'Book, Prevention' }],
  ['a list where an object belongs - the interview defect', [['Why do you want to work here?', ['a', 'b']]], null],
  ['a bare string', 'StatPearls', null],
  ['an empty object', {}, null],
  ['no title', { url: 'https://example.test/a' }, null],
  ['nothing at all', null, null],
];
/* Shapes, not strings: how many blocks the data declares and how many can be printed. The declared
   count is the guard - an item whose shape nobody knows declares one block and prints none, so the
   sweep below fails on it rather than the page going quiet. */
const shapeFixtures = [
  ['a grid item with two sources', { sources: [{ title: 'Book A, chapter 1', url: 'https://example.test/a', section: 'Topic A' }, { title: 'Book B, chapter 2', url: 'https://example.test/b', section: 'Topic B' }] }, 2, 2],
  ['a grid item whose second source cannot become a line', { sources: [{ title: 'Book A', url: 'https://example.test/a' }, [['a question']]] }, 2, 1],
  ['both shapes on one item', { source: { title: 'Book A', url: 'https://example.test/a' }, sources: [{ title: 'Book B', url: 'https://example.test/b' }] }, 2, 2],
  ['a sources value that is not an array', { sources: 'Book A' }, 1, 0],
  ['a sources array that is empty', { sources: [] }, 0, 0],
  ['a source that is a list', { source: [['a question']] }, 1, 0],
  ['no source key at all', {}, 0, 0],
];
for (const [name, item, declared, printed] of shapeFixtures) {
  const gotDeclared = declaredSourceCount(item);
  const gotPrinted = sourceLines(item).length;
  if (gotDeclared !== declared || gotPrinted !== printed) {
    fail('shape', `${name}: expected ${declared} declared and ${printed} printed, got ${gotDeclared} and ${gotPrinted}`);
  }
}

let fixtureCount = 0;
for (const [name, input, expected] of fixtures) {
  fixtureCount++;
  const got = sourceLine(input);
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) fail('fixture', `${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(got)}`);
}

/* ------------------------------------------------------------- the real bank */
if (!fs.existsSync(bankDir)) {
  fail('bank', `${bankDir} does not exist`);
} else {
  const files = fs.readdirSync(bankDir).filter((f) => /^batch-.*\.json$/.test(f)).sort();
  if (!files.length) fail('bank', `no batch files in ${bankDir}`);
  let items = 0, sourcedItems = 0, declared = 0, printed = 0, unsourced = 0, grid = 0;
  const byLicence = new Map();
  const dropped = [];
  const extra = [];
  const twoOrMore = [];
  for (const f of files) {
    const batch = JSON.parse(fs.readFileSync(path.join(bankDir, f), 'utf8'));
    for (const it of batch.items || []) {
      items++;
      const d = declaredSourceCount(it);
      const lines = sourceLines(it);
      if (d === 0) {
        unsourced++;
        if (lines.length) extra.push(`${f}:${it.id}`);
        continue;
      }
      sourcedItems++;
      declared += d;
      printed += lines.length;
      if (Array.isArray(it.sources)) grid++;
      if (lines.length > 1) twoOrMore.push(`${it.id} (${lines.length})`);
      if (d !== lines.length) dropped.push(`${f}:${it.id} declares ${d}, prints ${lines.length}`);
      for (const l of lines) {
        const k = l.licence || `default (${DEFAULT_LICENCE})`;
        byLicence.set(k, (byLicence.get(k) || 0) + 1);
      }
    }
  }
  if (dropped.length) {
    fail('dropped', `${dropped.length} item(s) declare a source block that cannot become a line: ${dropped.slice(0, 10).join('; ')}${dropped.length > 10 ? ', ...' : ''}`);
  }
  if (extra.length) fail('unsourced', `${extra.length} item(s) with no source produced a line: ${extra.slice(0, 10).join(', ')}`);
  if (declared !== printed) fail('count', `${declared} source block(s) declared, ${printed} printed`);
  console.log(`source-line: ${items} item(s) in ${files.length} batch file(s); ${sourcedItems} carry a citation declaring ${declared} block(s) and printing ${printed}; ${unsourced} carry none and render nothing`);
  if (grid) console.log(`  grid items using the sources array: ${grid}`);
  if (twoOrMore.length) console.log(`  items with more than one block: ${twoOrMore.join(', ')}`);
  /* The item the bank writer named as the first with two sources. Named here so the run says what it
     found rather than leaving it to be assumed: it is reported whether or not it has landed yet. */
  const watch = (() => {
    for (const f of files) {
      const batch = JSON.parse(fs.readFileSync(path.join(bankDir, f), 'utf8'));
      for (const it of batch.items || []) if (it.id === 'nclex-0007') return { file: f, declared: declaredSourceCount(it), printed: sourceLines(it).length, keys: Object.keys(it).filter((k) => /^source/.test(k)) };
    }
    return null;
  })();
  console.log(watch
    ? `  nclex-0007 in ${watch.file}: ${watch.declared} block(s) declared, ${watch.printed} printed, fields present: ${watch.keys.join(', ') || 'none'}`
    : '  nclex-0007: not in this bank');
  for (const [k, n] of [...byLicence].sort((a, b) => b[1] - a[1])) console.log(`  licence on the line: ${k} - ${n} item(s)`);
}

/* ----------------------------------------------------------- what the page renders
   The count above proves the rule; this proves the page. The SSR bundle the build already produces
   renders the explanation block for every item, and the source lines in that HTML are counted and
   compared with what the item's data declares. On the tree this check was written for, every count
   here is zero against 291 items, which is the number that made it worth writing: the rule was
   right and nothing rendered, because the loader dropped the field between the data and the view.

   A missing bundle is a failure, not a skip. A check that quietly does nothing when the build has
   not run is the shape of guard this repository has spent a day removing. */
const SSR = path.join(root, 'dist-ssr/prerender.mjs');
if (!fs.existsSync(SSR)) {
  fail('ssr', `${SSR} does not exist: this check counts what the page renders, so it runs after the SSR build`);
} else {
  const { renderExplanations } = await import(pathToFileURL(SSR).href);
  const files = fs.readdirSync(bankDir).filter((f) => /^batch-.*\.json$/.test(f)).sort();
  let items = 0, declaredTotal = 0, renderedTotal = 0, sourcedItems = 0, emptyRendered = 0;
  const mismatched = [];
  const unlabelled = [];
  const firstSingle = [];
  let twoSource = null;
  /* Two kinds of line share the .expl-src block since the provenance tiers landed: a real citation,
     which carries the credit and the licence, and the in-house statement, which carries neither and
     is marked data-practice-inhouse. They are counted apart, because the rule this check enforces is
     about citations: a cited item must print exactly the blocks its data declares, and an item with
     no source must print the in-house line instead of nothing. An item that declares a source object
     but has no credit record is the one exception - it prints neither, because labelling it in-house
     would be a claim about its origin that nobody has checked. */
  const count = (html) => (html.match(/class="note expl-src"(?![^>]*data-practice-inhouse)/g) || []).length;
  const countInHouse = (html) => (html.match(/data-practice-inhouse/g) || []).length;
  for (const f of files) {
    for (const it of JSON.parse(fs.readFileSync(path.join(bankDir, f), 'utf8')).items || []) {
      items++;
      const declared = declaredSourceCount(it);
      const html = renderExplanations(it);
      const rendered = count(html);
      const inHouse = countInHouse(html);
      const declaresSourceObject = !!(it.source || it.sources || it.licence);
      declaredTotal += declared;
      renderedTotal += rendered;
      if (declared) {
        sourcedItems++;
        if (firstSingle.length < 3 && declared === 1) firstSingle.push(`${it.id} ${rendered}/${declared}`);
      }
      if (it.id === 'nclex-0007') twoSource = `${it.id} ${rendered} rendered / ${declared} declared`;
      if (rendered !== declared) mismatched.push(`${it.id}: ${rendered} rendered, ${declared} declared`);
      if (!declared && rendered) emptyRendered++;
      /* The in-house statement belongs on the unsourced items and nowhere else. */
      if (!declared && !declaresSourceObject && inHouse !== 1) unlabelled.push(`${it.id}: ${inHouse} in-house line(s) on an item with no source`);
      if (!declared && declaresSourceObject && inHouse) unlabelled.push(`${it.id}: in-house line on an item that declares a source but has no credit record`);
      if (declared && inHouse) unlabelled.push(`${it.id}: in-house line on a cited item`);
    }
  }
  if (mismatched.length) {
    fail('coverage', `${mismatched.length} of ${items} item(s) render a different number of source blocks than their data declares: ${mismatched.slice(0, 8).join('; ')}${mismatched.length > 8 ? '; ...' : ''}`);
  }
  if (declaredTotal !== renderedTotal) fail('coverage-total', `${declaredTotal} source block(s) declared across the bank, ${renderedTotal} rendered`);
  if (unlabelled.length) fail('tier-line', `${unlabelled.length} item(s) print the wrong provenance line: ${unlabelled.slice(0, 8).join('; ')}${unlabelled.length > 8 ? '; ...' : ''}`);
  console.log(`source-line: the item page renders ${renderedTotal} source block(s) for the ${declaredTotal} the bank declares, over ${items} item(s) and ${sourcedItems} with a citation`);
  if (firstSingle.length) console.log(`  single-source items: ${firstSingle.join(', ')}`);
  if (twoSource) console.log(`  two-source test case: ${twoSource}`);
  if (emptyRendered) fail('coverage-empty', `${emptyRendered} item(s) with no source rendered a block anyway`);
}

if (failures.length) {
  console.error('');
  for (const f of failures) console.error(`  [${f.what}] ${f.detail}`);
  console.error(`\nsource-line: FAILED - ${failures.length} problem(s).`);
  process.exit(1);
}
console.log(`source-line: ok - ${fixtureCount} fixture(s) pinned, every source block the bank declares is a block the item page renders, and every item with no source says so in-house instead of printing nothing.`);
