#!/usr/bin/env node
/* The sentences a visitor reads about link checking, tested as pure functions.

   node scripts/linkhealth-test.mjs

   There is no build here, so the page cannot be rendered; the words are the part that can be wrong
   in a way nobody notices, so they are the part that is tested. The rule they have to keep: never
   let an unchecked link read as a checked one, and never leave the reader to guess. */
import { parseLinkHealth, linkHealthLine, whenChecked, cardCheckLabel } from '../src/linkhealth.ts';

let passed = 0;
const failures = [];
const check = (name, fn) => {
  try { fn(); passed++; console.log(`ok    ${name}`); }
  catch (e) { failures.push(name); console.log(`FAIL  ${name}: ${e.message}`); }
};
const eq = (a, b, what) => { if (a !== b) throw new Error(`${what}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
const ok = (v, what) => { if (!v) throw new Error(what); };

const report = {
  records_in_feeds: 5510, checked: 155, unchecked: 5354, alive: 45, dead: 1,
  finished_at: '2026-12-08T09:49:21+00:00', feeds: ['jobs'],
};
const h = parseLinkHealth(report);

check('the live report parses', () => {
  ok(h, 'parse must return an object');
  eq(h.checked, 155, 'checked'); eq(h.unchecked, 5354, 'unchecked'); eq(h.records, 5510, 'records');
  eq(h.feeds.join(','), 'jobs', 'feeds');
});

check('a partial check says both halves in plain words', () => {
  const l = linkHealthLine(h, 'jobs', { one: 'posting', many: 'postings' });
  eq(l.tag, 'Links checked 8 December 2026', 'tag');
  eq(l.text, '155 of 5,510 postings have had their link checked; the other 5,354 have not been checked yet.', 'text');
});

check('a complete check says so without hedging', () => {
  const l = linkHealthLine(parseLinkHealth({ ...report, checked: 5510, unchecked: 0 }), 'jobs', { one: 'posting', many: 'postings' });
  eq(l.text, 'All 5,510 postings have had their link checked.', 'text');
});

check('nothing checked yet is stated, not left blank', () => {
  const l = linkHealthLine(parseLinkHealth({ ...report, checked: 0 }), 'jobs', { one: 'posting', many: 'postings' });
  ok(/None of the 5,510 postings/.test(l.text), `text was ${l.text}`);
});

check('a feed the sweep does not cover borrows no numbers', () => {
  const l = linkHealthLine(h, 'scholarships', { one: 'entry', many: 'entries' });
  eq(l.tag, 'Links not checked yet', 'tag');
  ok(l.text.includes('does not cover scholarships yet'), `text was ${l.text}`);
  ok(!l.text.includes('5,510'), 'must not quote another feed\'s totals');
});

check('no report means no line at all', () => {
  eq(linkHealthLine(null, 'jobs', { one: 'posting', many: 'postings' }), null, 'null');
  eq(parseLinkHealth({}), null, 'a report with no records is not a report');
  eq(parseLinkHealth(null), null, 'null input');
});

check('a card with no check date says so', () => {
  eq(cardCheckLabel('', () => 'today'), 'Not yet checked', 'blank');
  eq(cardCheckLabel('2026-12-08T09:49:21+00:00', () => 'today'), 'Checked today', 'checked');
  eq(cardCheckLabel('2026-12-08T09:49:21+00:00', () => ''), 'Not yet checked', 'unparseable date');
});

check('a bad date prints nothing rather than Invalid Date', () => {
  eq(whenChecked('not a date'), '', 'bad date');
  eq(whenChecked(''), '', 'empty');
  eq(whenChecked('2026-12-08T09:49:21+00:00'), '8 December 2026', 'good date');
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
