#!/usr/bin/env node
// Item-level licence gate for the practice bank.
//
// scripts/check-sources.mjs holds each book to the licence its registry claims.
// It cannot see the items, so it cannot notice that an item drawn from a
// NonCommercial or NoDerivatives source was rewritten. That is what this does.
//
// Three refusals, each of which has already gone wrong once:
//
//  1. A licence string it cannot classify. An unrecognised string is not
//     permission. Licences are tokenised, never substring-matched: "Public
//     domain (US federal, NIH/NINDS)" contains ND and permits everything.
//  2. A blank licence. An item with no source is the bank's own writing and has
//     to say so: provenance "bank" (or source.licence "own"), not nothing.
//  3. A rewrite of an item whose source carries NC or ND. Those may be replaced,
//     never edited. The lock records the text that was reviewed; any change to
//     it fails until someone reviews the item again and re-locks it.
//
// WARN-ONLY tonight. The gate itself is complete, but the bank has never been
// asked these questions: run over the tree of 2026-12-10 it finds 2,958 items
// with no licence and no provenance ("bank" has to be said explicitly) and 85
// items drawn from an NC or ND source that no lock entry covers yet. Neither is
// a code fault - both are decisions about the bank (mark the bank's own writing,
// and review the 85 before locking them) - so the build prints the counts and
// stays green until those decisions are made. --strict is the switch that makes
// it fail, for the day the tree is clean; nothing else has to change.
//
//   node scripts/check-bank-licences.mjs            report, exit 0 (warn-only)
//   node scripts/check-bank-licences.mjs --strict   check, exit 1 on failure
//   node scripts/check-bank-licences.mjs --json     machine-readable result
//   node scripts/check-bank-licences.mjs --write-lock  re-lock reviewed blocked items
//
// Flags: --bank <dir> (default public/bank), --lock <file>
//        (default scripts/bank-licence-lock.json)

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

const TEXT_FIELDS = [
  'stem', 'options', 'correct_index', 'correct_indices', 'explanation_correct',
  'explanations_wrong', 'key_point', 'item_type', 'track', 'section', 'topic',
];
const SOURCE_FIELDS = ['title', 'url', 'section', 'grounds', 'adaptation', 'licence'];
const OWN_MARKERS = new Set(['OWN', 'ORIGINAL', 'BANK']);

function normalise(licence) {
  return String(licence)
    .toUpperCase()
    .replace(/NONCOMMERCIAL|NON-COMMERCIAL/g, 'NC')
    .replace(/NODERIVATIVES|NODERIVS|NO-DERIVATIVES|NO-DERIVS/g, 'ND')
    .replace(/[^A-Z0-9. ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// A licence term is a whole token. Substring matching is the trap: NINDS.
function hasTerm(norm, term) {
  return new RegExp(`(^| )${term}( |$)`).test(norm);
}

export function classifyLicence(licence) {
  const raw = licence === undefined || licence === null ? '' : String(licence).trim();
  if (raw === '') return { kind: 'blank', raw };
  const norm = normalise(raw);
  if (OWN_MARKERS.has(norm)) return { kind: 'own', raw, norm };
  if (hasTerm(norm, 'NC') || hasTerm(norm, 'ND')) return { kind: 'blocked', raw, norm };
  if (/^CC0( |$)/.test(norm)) return { kind: 'permitted', raw, norm };
  if (/^PUBLIC DOMAIN( |$)/.test(norm)) return { kind: 'permitted', raw, norm };
  if (/^CC BY( SA)?( \d(\.\d)?)?( [A-Z0-9. ]+)?$/.test(norm)) return { kind: 'permitted', raw, norm };
  return { kind: 'unknown', raw, norm };
}

function itemLicence(item) {
  if (item.licence !== undefined) return item.licence;
  if (item.provenance !== undefined) return item.provenance;
  if (item.source && item.source.licence !== undefined) return item.source.licence;
  return undefined;
}

export function fingerprint(item) {
  const pick = {};
  for (const f of TEXT_FIELDS) if (item[f] !== undefined) pick[f] = item[f];
  const src = {};
  if (item.source) for (const f of SOURCE_FIELDS) if (item.source[f] !== undefined) src[f] = item.source[f];
  pick.source = src;
  return crypto.createHash('sha256').update(JSON.stringify(pick)).digest('hex');
}

export function checkBankLicences({ bankDir = 'public/bank', lockPath = 'scripts/bank-licence-lock.json', writeLock = false } = {}) {
  if (!fs.existsSync(bankDir)) {
    return { ok: false, files: 0, items: 0, counts: {}, blocked: [], failures: [
      { id: '(bank)', file: bankDir, reason: 'bank-missing', detail: 'nothing to check: failing closed' },
    ] };
  }
  const files = fs.readdirSync(bankDir).filter((f) => /^batch-.*\.json$/.test(f)).sort();
  const items = [];
  for (const f of files) {
    const body = JSON.parse(fs.readFileSync(path.join(bankDir, f), 'utf8'));
    for (const it of body.items || []) items.push({ item: it, file: f });
  }
  const lock = fs.existsSync(lockPath) ? JSON.parse(fs.readFileSync(lockPath, 'utf8')) : { version: 1, items: {} };
  const failures = [];
  const blocked = [];
  const counts = { own: 0, permitted: 0, blocked: 0, unknown: 0, blank: 0 };

  for (const { item, file } of items) {
    const c = classifyLicence(itemLicence(item));
    counts[c.kind] += 1;
    if (c.kind === 'blank') {
      failures.push({ id: item.id, file, reason: 'blank-licence',
        detail: 'no licence and no source; mark the bank\'s own writing with provenance "bank"' });
      continue;
    }
    if (c.kind === 'unknown') {
      failures.push({ id: item.id, file, reason: 'unknown-licence', detail: c.raw });
      continue;
    }
    if (c.kind !== 'blocked') continue;
    const hash = fingerprint(item);
    blocked.push({ id: item.id, file, licence: c.raw, hash });
    const entry = lock.items[item.id];
    if (!entry) {
      failures.push({ id: item.id, file, reason: 'unlocked-blocked-source',
        detail: `source is ${c.raw}; review the item, then run --write-lock` });
      continue;
    }
    if (entry.hash !== hash) {
      failures.push({ id: item.id, file, reason: 'edited-blocked-source',
        detail: `source is ${c.raw} and the item's text changed since it was locked; replace the item, do not edit it` });
    }
  }

  const present = new Set(items.map((x) => x.item.id));
  for (const id of Object.keys(lock.items)) {
    if (!present.has(id)) failures.push({ id, file: '(lock)', reason: 'stale-lock-entry', detail: 'item no longer in the bank' });
  }

  if (writeLock) {
    const next = { version: 1,
      note: 'Items whose source carries NonCommercial or NoDerivatives. Reviewed; replace, do not edit.',
      items: {} };
    for (const b of blocked) next.items[b.id] = { licence: b.licence, hash: b.hash };
    fs.writeFileSync(lockPath, JSON.stringify(next, null, 1) + '\n');
  }

  return { ok: failures.length === 0, bank: bankDir, files: files.length, items: items.length, counts, blocked, failures };
}

function main() {
  const args = process.argv.slice(2);
  const flag = (name, fallback) => { const i = args.indexOf(name); return i === -1 ? fallback : args[i + 1]; };
  const jsonOut = args.includes('--json');
  const writeLock = args.includes('--write-lock');
  const strict = args.includes('--strict');
  const bankDir = flag('--bank', 'public/bank');
  const lockPath = flag('--lock', 'scripts/bank-licence-lock.json');
  const r = checkBankLicences({ bankDir, lockPath, writeLock });
  const tally = Object.entries(r.counts).map(([k, v]) => `${k} ${v}`).join(', ');
  if (jsonOut) console.log(JSON.stringify({ ok: r.ok, strict, bank: r.bank, files: r.files, items: r.items, counts: r.counts, failures: r.failures }, null, 1));
  else if (r.ok) console.log(`bank-licences ok: ${r.items} items in ${r.files} files (${tally})`);
  else if (strict) {
    for (const f of r.failures) console.error(`FAIL ${f.id} ${f.file} ${f.reason}: ${f.detail}`);
    console.error(`bank-licences: ${r.failures.length} failure(s) in ${r.items} items (${tally})`);
  } else {
    const byReason = {};
    for (const f of r.failures) byReason[f.reason] = (byReason[f.reason] || 0) + 1;
    console.log(`bank-licences (warn-only): ${r.failures.length} finding(s) in ${r.items} items, ${r.files} files (${tally})`);
    for (const [reason, n] of Object.entries(byReason)) {
      const ids = r.failures.filter((f) => f.reason === reason).slice(0, 3).map((f) => f.id);
      console.log(`  ${reason}: ${n} - first ids ${ids.join(', ')}`);
    }
    console.log('  not a failure tonight: the provenance mark and the NC/ND review are decisions about the bank, not a build fault. --strict fails on these.');
  }
  if (writeLock && !jsonOut) console.log(`locked ${r.blocked.length} blocked-source items -> ${lockPath}`);
  process.exit(strict && !r.ok ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
