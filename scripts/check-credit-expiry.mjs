#!/usr/bin/env node
// check-credit-expiry.mjs - no feed row may outlive the date it states.
//
// Two rules, one gate: a COURSE row may not advertise credit that has expired, and an EVENT row may not
// have finished. The file keeps its original name because that is the name the build chain and the
// incident refer to; what it checks is the date rule for both feeds, and --events selects the second.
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
const EVENTS = args.includes('--events');
const FILE = opt('file', EVENTS ? 'public/events/index.json' : 'public/courses/index.json');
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

function finishedEvents(rows, today) {
  // The last date a row states: ends when it has one, starts otherwise. A recurring series that began
  // in the past and still has a date ahead of it is live, and must survive.
  const bad = [];
  for (const row of rows) {
    const dates = [];
    let broken = null;
    for (const field of ['ends', 'starts']) {
      const raw = row[field];
      if (raw === undefined || raw === null || String(raw).trim() === '') continue;
      const text = String(raw).trim().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) { broken = `${field}=${raw}`; break; }
      dates.push(text);
    }
    if (broken) { bad.push({ id: row.id, why: `${broken} is not a YYYY-MM-DD date, so the last date cannot be judged` }); continue; }
    if (!dates.length) { bad.push({ id: row.id, why: 'no readable starts/ends date, so the last date cannot be judged' }); continue; }
    const last = dates.sort().pop();
    if (last < today) bad.push({ id: row.id, why: `finished ${last} (run date ${today})` });
  }
  return bad;
}

if (args.includes('--self-test') && EVENTS) {
  const today = '2027-01-02';
  const rows = [
    { id: 'finished-single', starts: '2026-12-10', ends: '2026-12-20' },
    { id: 'live-single', starts: '2027-01-20', ends: '2027-01-20' },
    { id: 'series-running', starts: '2026-12-08', ends: '2027-06-08', recurring: true },
    { id: 'starts-only-future', starts: '2027-03-01', ends: null },
    { id: 'undated', starts: null, ends: null },
  ];
  const ids = finishedEvents(rows, today).map((b) => b.id).sort();
  const want = ['finished-single', 'undated'];
  const ok = JSON.stringify(ids) === JSON.stringify(want);
  console.log(`events self-test: caught ${JSON.stringify(ids)} (want ${JSON.stringify(want)})`);
  console.log(`events self-test: ${ok ? 'PASS' : 'FAIL'} - a finished single event and an undated row are caught, a live event, a future start and a series running into next year are not`);
  process.exit(ok ? 0 : 1);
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
if (EVENTS) {
  const rows = feed.events || [];
  const bad = finishedEvents(rows, today);
  if (bad.length) {
    for (const b of bad) console.log(`FAIL ${b.id}: ${b.why}`);
    console.log(`FAIL ${FILE}: ${bad.length} of ${rows.length} event(s) have finished or cannot be judged (run date ${today})`);
    process.exit(1);
  }
  console.log(`event-dates: ${rows.length} events, none finished at ${today}`);
  process.exit(0);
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
