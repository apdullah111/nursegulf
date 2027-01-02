#!/usr/bin/env node
// check-feed-rules.mjs - a feed may not name a mechanism that does not exist.
//
// WHY (main, 2 January 2027). courses/index.json named scripts/prune_expired.py in its own
// credit_expiry_rule and in two rows' accreditation notes. The script did not exist, so the rule was
// prose - a feed that read as governed while nothing governed it - and two rows whose credit expired on
// 31 December stayed on the page for two days. That is a class, not an instance: any rule string in any
// feed can name a script, and nothing checked that the file was there.
//
// What it does: reads every feed in the tree, finds each `scripts/<something>.<py|mjs|sh|js>` named
// anywhere in it, and fails if that path does not exist. It also lists the rule strings it saw, so the
// next rule that arrives as prose is visible in the output rather than only in someone's memory.
//
// Usage:
//   node scripts/check-feed-rules.mjs
//   node scripts/check-feed-rules.mjs --self-test

import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const FEEDS = [
  'courses/index.json',
  'public/courses/index.json',
  'public/events/index.json',
  'scholarships/index.json',
  'public/scholarships/index.json',
  'jobs/index.json',
  'public/jobs/index.json',
  'public/feeds.json',
];

function collect(file, out = []) {
  if (!existsSync(file)) return out;
  out.push(file);
  return out;
}

function namedScripts(text) {
  const found = new Set();
  for (const m of text.matchAll(/scripts\/[A-Za-z0-9_./-]+\.(?:py|mjs|sh|js)/g)) found.add(m[0]);
  return [...found];
}

function ruleStrings(obj, path = '', out = []) {
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      const p = `${path}/${k}`;
      if (typeof v === 'string') {
        if (/(^|\/)(\w*_rule|rule|\w*_policy|policy)$/i.test(p) && v.length > 8) out.push([p, v]);
      } else {
        ruleStrings(v, p, out);
      }
    }
  }
  return out;
}

if (process.argv.includes('--self-test')) {
  // The instrument must see the defect it was built for. A fixture naming a script that does not exist
  // is red; a fixture naming one that does is green.
  const missing = namedScripts('"rule": "scripts/does_not_exist.py drops the row"').filter((p) => !existsSync(p));
  const present = namedScripts('"rule": "scripts/prune_expired.py drops the row"').filter((p) => !existsSync(p));
  const ok = missing.length === 1 && present.length === 0;
  console.log(`self-test: a missing script is caught (${missing.join(', ') || 'NOTHING'}), a real one is not (${present.join(', ') || 'nothing'})`);
  console.log(`self-test: ${ok ? 'PASS' : 'FAIL'}`);
  process.exit(ok ? 0 : 1);
}

let failures = 0;
let named = 0;
let rules = 0;
for (const f of FEEDS) {
  if (!existsSync(f)) continue;
  const text = readFileSync(f, 'utf8');
  for (const p of namedScripts(text)) {
    named += 1;
    if (!existsSync(p)) {
      console.log(`FAIL ${f} names ${p}, which does not exist in this tree - the rule it states is prose`);
      failures += 1;
    }
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    console.log(`FAIL ${f} does not parse, so its rules cannot be checked`);
    failures += 1;
    continue;
  }
  for (const [path, value] of ruleStrings(parsed)) {
    rules += 1;
    console.log(`rule ${f}${path}: ${value.slice(0, 120)}${value.length > 120 ? '...' : ''}`);
  }
}

if (failures) {
  console.log(`RESULT: FAIL - ${failures} feed rule(s) name something that is not there`);
  process.exit(1);
}
console.log(`RESULT: PASS - ${named} script reference(s) across the feeds all resolve; ${rules} rule string(s) listed above`);
