#!/usr/bin/env node
// check-canary-exclusions.mjs - a canary test account cannot sit inside a counted number by accident.
//
// WHY (main, 2 January 2027). The signup counts excluded test accounts by exact address: his own, and
// the two canaries that had been made so far. The documented answer to a lost canary password is to
// make a NEW canary account, so that list was guaranteed to fall behind, and when it did the number he
// reads as students would still have looked plausible. So the rule is now a pattern - any address whose
// local part contains "canary" is a test account - and this fails the build if the file drifts back to
// an address list, or if a counted query stops carrying the pattern.
//
// What it checks, in supabase/admin-queries.sql:
//   1. No canary address is written literally anywhere. A literal is how the list came back last time.
//   2. Every `select count(*) from public.profiles` block carries the pattern, except the two that are
//      deliberately about something else: owner_account (his row, reported on purpose) and
//      rows_without_email (the gap, reported rather than filtered in).
//
// It is a text check on purpose. These queries are run by hand in the dashboard, so the only thing that
// can be checked here is what the file says.

import { readFileSync } from 'node:fs';

const FILE = 'supabase/admin-queries.sql';
const PATTERN = "email !~* '^[^@]*canary'";
const failures = [];

let sql;
try {
  sql = readFileSync(FILE, 'utf8');
} catch (e) {
  console.log(`NOT-RUN: cannot read ${FILE} (${e.message})`);
  process.exit(2);
}

// 1. No literal canary address.
const literals = sql.match(/[a-z0-9._%+-]*canary[a-z0-9._%+-]*@[a-z0-9.-]+/gi) || [];
const uniq = [...new Set(literals)];
if (uniq.length) {
  failures.push(`a canary address is written literally in ${FILE}: ${uniq.join(', ')} - the exclusion is meant to be a pattern, because the next canary will have a different address`);
}

// 2. Every counted profiles query carries the pattern.
const blocks = sql.split(/(?=select count\(\*\) from public\.profiles)/i);
let counted = 0;
let carrying = 0;
for (const block of blocks) {
  if (!/^select count\(\*\) from public\.profiles/i.test(block)) continue;
  counted += 1;
  const body = block.slice(0, 400);
  if (/email is null/i.test(body) && !body.includes(PATTERN)) continue; // rows_without_email: the gap itself, reported rather than filtered in
  if (/email = 'apdullahhassan8@gmail\.com'/i.test(body) && !/!~\*/i.test(body)) continue; // owner_account: his row, on purpose
  if (body.includes(PATTERN)) { carrying += 1; continue; }
  const first = body.split('\n')[0].slice(0, 80);
  failures.push(`a counted query does not exclude test accounts: ${first}`);
}
// 3. The collateral report must still be there. The pattern can catch a real address that happens to
//    contain the word, and that person has to be visible rather than silently dropped from the numbers.
if (!/email ~\* '\^\[\^@\]\*canary'/.test(sql) || !/nursegulf\\.test\|euploading\\.com/.test(sql)) {
  failures.push(`the collateral query is missing from ${FILE}: nothing reports which accounts the canary pattern excludes beyond the known canary domains, so a real signup caught by it would vanish from the counts without a trace`);
}

if (counted === 0) {
  failures.push(`no "select count(*) from public.profiles" query found in ${FILE} - either the file moved or this check is looking at the wrong shape`);
}

console.log(`checked ${FILE}: ${counted} counted queries, ${carrying} carry the canary pattern, ${uniq.length} literal canary address(es)`);
console.log(`collateral: the pattern excludes any local part containing "canary"; query 1b reports every such account that is NOT from the known canary domains, so a real signup caught by the pattern shows up there instead of vanishing into the gap`);
if (failures.length) {
  for (const f of failures) console.log(`FAIL: ${f}`);
  console.log(`RESULT: FAIL - ${failures.length} problem(s)`);
  process.exit(1);
}
console.log('RESULT: PASS - test accounts are excluded by pattern, and every counted query carries it');
