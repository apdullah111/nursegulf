#!/usr/bin/env node
// check-credit-expiry.mjs - no course row may advertise credit that has already expired.
//
// WHY (main, 2 January 2027). courses/index.json has stated the rule for weeks: a row whose
// credit_expires is before the run date is dropped. Nothing enforced it - scripts/prune_expired.py did
// not exist - so two CDC "You Call the Shots" modules whose credit expired 2026-12-31 sat on /courses/
// on both hosts, from a feed generated that morning. A rule in prose is not a rule. This is the gate:
// an expired row fails the build, and the next expiry (14 February) is caught by a machine rather than
// by someone reading the page.
//
// The prune itself is scripts/prune_expired.py, called by the daily writer (scripts/courses_refresh.py).
// This check is the second line: it runs on the tree's feed, so a feed that arrives already pruned by
// something else still cannot slip an expired row past a build.
//
// Usage:
//   node scripts/check-credit-expiry.mjs                       # checks courses/index.json
//   node scripts/check-credit-expiry.mjs --file X --date YYYY-MM-DD
//   node scripts/check-credit-expiry.mjs --self-test           # planted cases, no file needed

import { readFileSync, existsSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (name, dflt = null) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : dflt;
};
const FILE = opt('file', 'courses/index.json');
const DATE = opt('date', null);

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

function expired(rows, today) {
  const bad = [];
  for (const row of rows) {
    const raw = row.credit_expires;
    if (raw === undefined || raw === null || String(raw).trim() === '') continue;
    const text = String(raw).trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      bad.push({ id: row.id, value: raw, why: 'not a YYYY-MM-DD date, so the expiry cannot be judged' });
      continue;
    }
    if (text < today) bad.push({ id: row.id, value: text, why: `credit expired ${text} (run date ${today})` });
  }
  return bad;
}

if (args.includes('--self-test')) {
  const today = '2027-01-02';
  const rows = [
    { id: 'expired', credit_expires: '2026-12-31' },
    { id: 'live', credit_expires: '2027-02-14' },
    { id: 'today', credit_expires: '2027-01-02' },
    { id: 'null', credit_expires: null },
    { id: 'absent' },
    { id: 'broken', credit_expires: 'soon' },
  ];
  const bad = expired(rows, today);
  const ids = bad.map((b) => b.id).sort();
  const want = ['broken', 'expired'];
  const ok = JSON.stringify(ids) === JSON.stringify(want);
  console.log(`self-test: caught ${JSON.stringify(ids)} (want ${JSON.stringify(want)})`);
  console.log(`self-test: ${ok ? 'PASS' : 'FAIL'} - an expired row and an unreadable date are caught, a live row, an expiry of today, a null and an absent field are not`);
  process.exit(ok ? 0 : 1);
}

if (!existsSync(FILE)) {
  console.log(`NOT-RUN: no ${FILE} in this tree, so there is no feed to check`);
  process.exit(2);
}

const today = DATE || todayUtc();
let feed;
try {
  feed = JSON.parse(readFileSync(FILE, 'utf8'));
} catch (e) {
  console.log(`FAIL: ${FILE} does not parse (${e.message})`);
  process.exit(1);
}
const rows = feed.courses || [];
const bad = expired(rows, today);
const withExpiry = rows.filter((r) => r.credit_expires).length;

if (bad.length) {
  for (const b of bad) console.log(`FAIL ${b.id}: ${b.why}`);
  console.log(`FAIL ${FILE}: ${bad.length} of ${rows.length} row(s) advertise credit that has expired or cannot be judged (run date ${today})`);
  process.exit(1);
}
console.log(`credit-expiry: ${rows.length} rows, ${withExpiry} with a printed expiry, none expired at ${today}`);
