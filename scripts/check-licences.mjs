#!/usr/bin/env node
// Asserts that no item is built on a licence that forbids commercial use or
// derivatives, and that every such item says so in the data.
//
// The bank carries the licence as free text, and the same licence arrives in
// several shapes: "CC BY-NC-ND 4.0", the same with spaces, the long StatPearls
// sentence, and chapter-level attribution notes. Matching one literal string
// finds one item out of eighty-seven, so this check matches the licence family
// instead: anything that carries NC, ND or SA, however it is spelled or
// abbreviated, is a restricted licence.
//
// Four ways to fail, each one a decision someone has to make rather than a
// silent pass:
//
//   1. A sourced item with no licence at all.
//   2. A licence string this check does not recognise.
//   3. A restricted licence on an item that does not carry
//      source.noncommercial === true.
//   4. source.noncommercial === true on an item whose licence permits
//      commercial use, which would exclude an item that need not be excluded.
//
// Usage: node scripts/check-licences.mjs [--bank DIR] [--list]
import fs from 'node:fs';
import path from 'node:path';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';

const root = process.cwd();
const args = process.argv.slice(2);
const bankArg = args.indexOf('--bank');
const bankDir = path.resolve(root, bankArg === -1 ? BANK_INPUT : args[bankArg + 1]);
const list = args.includes('--list');

/* Licence families that restrict what the paid tier may do with an item.
   NC forbids commercial use, ND forbids derivatives, SA would force our
   derivative to carry the same licence. All three are no-touch. */
const RESTRICTED = [
  ['NC', /(^|[^a-z0-9])(nc|non[-\s]?commercial)([^a-z0-9]|$)/i],
  ['ND', /(^|[^a-z0-9])(nd|no[-\s]?deriv(?:ative)?s?)([^a-z0-9]|$)/i],
  ['SA', /(^|[^a-z0-9])(sa|share[-\s]?alike)([^a-z0-9]|$)/i],
];

/* What this check knows how to read. A licence outside this set is not a pass:
   it is a string nobody has taught the build about yet. */
const KNOWN = [
  /^cc\s*by\s*4\.0$/i,
  /^cc\s*by\s*3\.0$/i,
  /^cc\s*by[-\s]sa\s*4\.0$/i,
  /^cc\s*by[-\s]nc\s*4\.0$/i,
  /^cc\s*by[-\s]nc[-\s]nd\s*4\.0$/i,
  /^cc\s*by[-\s]nc[-\s]sa\s*3\.0$/i,
  /^cc0(\s|$)/i,
  /^public domain/i,
];

/* The long form the bank writer uses on StatPearls items. It names the licence
   in its first clause and then says what the item does and does not do, which
   is the right thing to keep in the data and the wrong thing to parse for. */
const SENTENCE = /statpearls is distributed under/i;

const failures = [];
const byFamily = new Map();
const flagged = [];
let items = 0;
let sourced = 0;

const families = (licence) => RESTRICTED.filter(([, re]) => re.test(licence)).map(([k]) => k);

const ccToken = (licence) => {
  const m = licence.match(/CC\s*BY(?:[-\s](?:NC|ND|SA))*(?:[-\s]\d(?:\.\d)?)?/i);
  return m ? m[0].replace(/\s+/g, ' ').trim() : '';
};

function known(licence) {
  const trimmed = licence.trim();
  const head = ccToken(trimmed) || trimmed;
  if (!head) return false;
  return KNOWN.some((re) => re.test(head));
}

const files = fs.existsSync(bankDir)
  ? fs.readdirSync(bankDir).filter((f) => /^batch-.*\.json$/.test(f)).sort()
  : [];
if (!files.length) {
  console.error(`check-licences: no batch files in ${path.relative(root, bankDir)}`);
  process.exit(1);
}

for (const f of files) {
  const batch = JSON.parse(fs.readFileSync(path.join(bankDir, f), 'utf8'));
  for (const it of batch.items || []) {
    items += 1;
    const src = it.source;
    if (!src || typeof src !== 'object') continue; // no citation, nothing to licence
    sourced += 1;
    const where = `${f}:${it.id}`;
    const licence = typeof src.licence === 'string' ? src.licence.trim() : '';
    /* Absent means false, said here rather than left to the shape of the data,
       so the reasoning is in the code and a missing field cannot read as a pass. */
    const noncommercial = src.noncommercial === true;

    if (!licence) {
      failures.push(`${where}: sourced item with no licence`);
      continue;
    }
    if (!known(licence)) {
      failures.push(`${where}: unrecognised licence "${licence.slice(0, 70)}" - decide what it permits, then teach this check`);
      continue;
    }

    /* A public-domain string can contain the letters ND or NC inside a word
       ("NIH/NINDS"), so public domain is settled before the family scan and
       never reaches it. */
    const publicDomain = /public domain/i.test(licence);
    const fam = publicDomain ? [] : families(licence);
    const key = fam.length ? fam.join('+') : 'permissive';
    byFamily.set(key, (byFamily.get(key) || 0) + 1);

    if (fam.length) {
      flagged.push(`${where} [${key}] ${licence.slice(0, 60)}`);
      if (!('noncommercial' in src)) {
        failures.push(`${where}: ${key} licence on an item with no source.noncommercial field at all - decide, then set it`);
      } else if (noncommercial !== true) {
        failures.push(`${where}: ${key} licence on an item without source.noncommercial: true`);
      }
    } else if (noncommercial) {
      failures.push(`${where}: source.noncommercial is true but the licence permits commercial use ("${licence.slice(0, 50)}")`);
    }
  }
}

console.log(`check-licences: ${items} item(s) in ${files.length} batch file(s); ${sourced} carry a citation`);
for (const [k, n] of [...byFamily].sort((a, b) => b[1] - a[1])) {
  console.log(`  licence family ${k}: ${n} item(s)`);
}
if (list) for (const line of flagged) console.log(`    ${line}`);

if (failures.length) {
  console.error(`\ncheck-licences: ${failures.length} failure(s)`);
  const max = list ? failures.length : 25;
  for (const f of failures.slice(0, max)) console.error(`  ${f}`);
  if (failures.length > max) console.error(`  ... and ${failures.length - max} more`);
  process.exit(1);
}
console.log('check-licences: ok');
