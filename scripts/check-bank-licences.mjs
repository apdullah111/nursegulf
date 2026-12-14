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
//  4. A licence that moves under a lock entry. Without this the entry goes quiet
//     the moment the string changes, because the item stops being blocked. This one
//     fails the build even in warn-only mode.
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
//   node scripts/check-bank-licences.mjs --write-lock [--measurements <file>]
//                                                   re-lock reviewed blocked items; an
//                                                   entry whose text moved needs a
//                                                   measurement of that text
//   node scripts/check-bank-licences.mjs --verify-published <served.json>
//                                                   check the published-field hashes
//                                                   against a dump of the served bank
//
// Flags: --bank <dir> (default public/bank), --lock <file>
//        (default scripts/bank-licence-lock.json)

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';

const TEXT_FIELDS = [
  'stem', 'options', 'correct_index', 'correct_indices', 'explanation_correct',
  'explanations_wrong', 'key_point', 'item_type', 'track', 'section', 'topic',
];
const SOURCE_FIELDS = ['title', 'url', 'section', 'grounds', 'adaptation', 'licence'];
// The subset of an item the built site actually serves. A lock entry carries a
// second hash over these four fields so anyone can check it from the live assets.
const PUBLISHED_FIELDS = ['stem', 'options', 'grounds', 'licence'];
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

// The same item hashed over only the fields the built site serves, in the same
// JSON.stringify style. The full fingerprint above still decides whether an item
// has been edited; this one exists so a reader of the live site can verify a lock
// entry without the build tree.
export function publishedFingerprint(item) {
  const vals = {
    stem: item.stem,
    options: item.options,
    grounds: item.source ? item.source.grounds : undefined,
    licence: itemLicence(item),
  };
  const pick = {};
  for (const f of PUBLISHED_FIELDS) if (vals[f] !== undefined) pick[f] = vals[f];
  return crypto.createHash('sha256').update(JSON.stringify(pick)).digest('hex');
}

export function checkBankLicences({ bankDir = BANK_INPUT, lockPath = 'scripts/bank-licence-lock.json', writeLock = false, measurements = null } = {}) {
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
    blocked.push({ id: item.id, file, licence: c.raw, hash, published: publishedFingerprint(item) });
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

  // A lock entry is a statement about an item whose source carries NC or ND. If the
  // item's licence string moves, the entry stops being checked at all (the item is no
  // longer blocked), so the lock would go quiet exactly when it should speak. Compare
  // the recorded licence with the current one on every entry. A re-lock that keeps the
  // licence the same raises nothing; a re-lock that changes it is the explicit
  // acceptance, so --write-lock itself does not report it.
  if (!writeLock) {
    const where = new Map(items.map((x) => [x.item.id, { item: x.item, file: x.file }]));
    for (const [id, entry] of Object.entries(lock.items)) {
      if (!entry || entry.licence === undefined) continue;
      const at = where.get(id);
      if (!at) continue;
      const now = itemLicence(at.item);
      if (now === undefined) continue;
      const was = String(entry.licence).trim();
      const is = String(now).trim();
      if (was !== is) {
        failures.push({ id, file: at.file, reason: 'licence-changed',
          detail: `locked as ${was}, now ${is}; if the change is intended, re-lock it, otherwise restore the licence` });
      }
    }
  }

  let dropped = [];
  if (writeLock) {
    const itemById = new Map(items.map((x) => [x.item.id, x.item]));
    const next = { version: 1,
      // keep the note already in the lock: it carries who reviewed and on what basis
      note: lock.note || 'Items whose source carries NonCommercial or NoDerivatives. Reviewed; replace, do not edit.',
      items: {} };
    // A re-lock must certify measured text, not the latest text. An entry whose hash is
    // unchanged is carried over as it stands. An entry whose text moved needs a
    // measurement of that exact text, and a measurement that found a close paraphrase
    // cannot be locked at all.
    for (const b of blocked) {
      const prior = lock.items[b.id];
      if (prior && prior.hash === b.hash) {
        const kept = { licence: b.licence, hash: b.hash, published_hash: b.published };
        if (prior.measured) kept.measured = prior.measured;
        next.items[b.id] = kept;
        continue;
      }
      const m = measurements ? measurements.get(b.id) : undefined;
      const item = itemById.get(b.id);
      if (!m) {
        failures.push({ id: b.id, file: b.file, reason: 'unmeasured-text',
          detail: 'this entry would certify text nobody measured; measure the rewritten text, then re-lock' });
        continue;
      }
      if (JSON.stringify(m.options || []) !== JSON.stringify((item && item.options) || [])) {
        failures.push({ id: b.id, file: b.file, reason: 'measurement-stale',
          detail: 'the measurement was taken on different option text; measure this text, then re-lock' });
        continue;
      }
      if (m.classes && m.classes['close paraphrase'] > 0) {
        failures.push({ id: b.id, file: b.file, reason: 'measured-paraphrase',
          detail: `${m.classes['close paraphrase']} option string(s) measured as a close paraphrase of the page; reword before locking` });
        continue;
      }
      next.items[b.id] = { licence: b.licence, hash: b.hash, published_hash: b.published,
        measured: { page: m.page || null, url: m.url || null, max_run: m.max_run,
          strings: (m.strings || []).length, classes: m.classes || {} } };
    }
    dropped = Object.keys(lock.items || {}).filter((id) => !next.items[id]);
    fs.writeFileSync(lockPath, JSON.stringify(next, null, 1) + '\n');
  }

  return { ok: failures.length === 0, bank: bankDir, files: files.length, items: items.length, counts, blocked, failures, dropped };
}

// Check every published_hash in a lock against a dump of the served bank: an array
// of item objects as the live site serves them (id, stem, options, source).
export function verifyPublishedLock({ lockPath = 'scripts/bank-licence-lock.json', served }) {
  const lock = fs.existsSync(lockPath) ? JSON.parse(fs.readFileSync(lockPath, 'utf8')) : { version: 1, items: {} };
  const by = new Map((served || []).map((it) => [it.id, it]));
  const failures = [];
  let checked = 0;
  for (const [id, entry] of Object.entries(lock.items || {})) {
    if (!entry || entry.published_hash === undefined) {
      failures.push({ id, reason: 'no-published-hash', detail: 're-lock the item to record the published-field hash' });
      continue;
    }
    const it = by.get(id);
    if (!it) {
      failures.push({ id, reason: 'not-served', detail: 'locked item is not in the served bank' });
      continue;
    }
    checked += 1;
    if (publishedFingerprint(it) !== entry.published_hash) {
      failures.push({ id, reason: 'served-text-changed',
        detail: 'the served text no longer matches the reviewed text; the item was edited after review' });
    }
  }
  return { ok: failures.length === 0, checked, entries: Object.keys(lock.items || {}).length, failures };
}

function main() {
  const args = process.argv.slice(2);
  const flag = (name, fallback) => { const i = args.indexOf(name); return i === -1 ? fallback : args[i + 1]; };
  const jsonOut = args.includes('--json');
  const writeLock = args.includes('--write-lock');
  const strict = args.includes('--strict');
  const bankDir = flag('--bank', BANK_INPUT);
  const lockPath = flag('--lock', 'scripts/bank-licence-lock.json');
  const verifyPublished = flag('--verify-published', null);
  if (verifyPublished) {
    const served = JSON.parse(fs.readFileSync(verifyPublished, 'utf8'));
    const v = verifyPublishedLock({ lockPath, served });
    if (jsonOut) console.log(JSON.stringify(v, null, 1));
    else if (v.ok) console.log(`published hashes ok: ${v.checked} of ${v.entries} lock entries match the served bank`);
    else {
      for (const f of v.failures) console.error(`FAIL ${f.id} ${f.reason}: ${f.detail}`);
      console.error(`published hashes: ${v.failures.length} failure(s) across ${v.entries} entries`);
    }
    process.exit(v.ok ? 0 : 1);
  }
  const measurementsPath = flag('--measurements', null);
  let measurements = null;
  if (measurementsPath) {
    const body = JSON.parse(fs.readFileSync(measurementsPath, 'utf8'));
    measurements = new Map((body.items || body).map((m) => [m.id, m]));
  }
  const r = checkBankLicences({ bankDir, lockPath, writeLock, measurements });
  // Warn-only is for the blank-licence finding, which is thousands of items wide and is
  // a decision about the bank. A licence that moved under a lock entry is the opposite:
  // one item, one edit, and it overwrites a reviewed decision. That one fails the build
  // whether or not --strict was asked for.
  const drift = r.failures.some((f) => f.reason === 'licence-changed');
  // Same rule for the measurement refusals. A re-lock that certifies text nobody measured
  // is the one thing this gate must never let through, so it fails the build whether or
  // not --strict was asked for.
  const unmeasured = r.failures.some((f) => ['unmeasured-text', 'measurement-stale', 'measured-paraphrase'].includes(f.reason));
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
    if (drift) console.error('licence-changed is not covered by warn-only: a licence that moved under a lock entry fails this build. Restore the licence, or re-lock on purpose.');
    if (unmeasured) console.error('unmeasured-text, measurement-stale and measured-paraphrase are not covered by warn-only: a re-lock that would certify text nobody measured fails this build. Measure that text, or restore it, then re-lock.');
  }
  if (writeLock && !jsonOut) {
    console.log(`locked ${r.blocked.length} blocked-source items -> ${lockPath}`);
    if (r.dropped.length) console.log(`dropped ${r.dropped.length} entry(ies) whose item is no longer blocked or no longer in the bank: ${r.dropped.slice(0, 5).join(', ')}${r.dropped.length > 5 ? ', ...' : ''}`);
    const refused = r.failures.filter((f) => ['unmeasured-text', 'measurement-stale', 'measured-paraphrase'].includes(f.reason));
    if (refused.length) console.log(`not locked ${refused.length} item(s): ${refused.slice(0, 5).map((f) => `${f.id} ${f.reason}`).join(', ')}${refused.length > 5 ? ', ...' : ''}`);
  }
  process.exit((strict && !r.ok) || drift || unmeasured ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
