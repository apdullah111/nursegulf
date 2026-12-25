#!/usr/bin/env node
/* Every item that names a source has to say what that source's licence is, and where to read it.
 *
 * The fault this exists for: an item can cite a page and say nothing about the terms it is used
 * under, and nothing else in the build notices. The site is public, the bank grows by hundreds of
 * items a day, and a licence that is not written down is a licence nobody checked. Two refusals:
 *
 *  1. An item with a source URL and no licence field. A URL is not a licence.
 *  2. An item with a source URL and no licence URL. "CC BY 4.0" with nowhere to read the deed is a
 *     claim a reader cannot check, and a licence string this project cannot point at is one it has
 *     not verified.
 *
 * The items that exist today mostly carry neither, and they cannot be fixed by guessing: the licence
 * for a source has to come from the source. So the debt is recorded rather than silently passed -
 * scripts/source-licence-baseline.json lists every item that was in that state when the guard
 * landed, and the guard fails on anything that is not on it. The number may only go down; run with
 * --write after an item gains its licence fields to shrink the list, and the report says how far it
 * has come down.
 *
 * usage: check-source-licences.mjs [--write] [--selftest]
 */
import fs from 'node:fs';
import path from 'node:path';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';

const BASELINE = 'scripts/source-licence-baseline.json';
const BANKS = {
  practice: () => {
    const items = [];
    for (const f of fs.readdirSync(BANK_INPUT).filter((n) => /^batch-.*\.json$/.test(n)).sort()) {
      const b = JSON.parse(fs.readFileSync(path.join(BANK_INPUT, f), 'utf8'));
      for (const v of Object.values(b)) if (Array.isArray(v)) for (const it of v) if (it && typeof it === 'object') items.push(it);
    }
    return items;
  },
  interview: () => {
    const b = JSON.parse(fs.readFileSync('public/interview/bank.json', 'utf8'));
    const items = [];
    for (const c of b.collections || []) for (const it of c.items || []) items.push(it);
    return items;
  },
};

const urlOf = (it) => {
  const s = it && it.source;
  if (!s || typeof s !== 'object') return '';
  return typeof s.url === 'string' ? s.url.trim() : '';
};
const licenceOf = (it) => String((it.source && it.source.licence) || '').trim();
/* A source that states no terms can still be cited as the grounds for a question written in our own
   words, but only when the absence was actually checked and recorded: the basis, what was searched,
   and when. A bare url with nothing behind it still fails, and so does an empty licence_url with no
   basis. The basis must never cover an item that reproduces the source's text, so any item carrying
   an adaptation or quote field is refused by name rather than passed. */
const basisOf = (it) => String((it.source && it.source.licence_basis) || '').trim();
const checkOf = (it) => String((it.source && it.source.licence_check) || '').trim();
const checkedAtOf = (it) => String((it.source && it.source.licence_checked_at) || '').trim();
const REPRODUCES = ['adaptation', 'adapted', 'quote', 'quoted', 'quoted_text', 'reproduces', 'reproduced', 'excerpt'];
export const reproducesSource = (it) => {
  for (const k of REPRODUCES) {
    const v = it[k] !== undefined ? it[k] : (it.source ? it.source[k] : undefined);
    if (typeof v === 'string' ? v.trim().length > 0 : v === true) return true;
  }
  return false;
};
export const noTermsAccepted = (it) => basisOf(it) === 'no-terms-stated' && !!checkOf(it) && !!checkedAtOf(it) && !reproducesSource(it);
const licenceUrlOf = (it) => String((it.source && it.source.licence_url) || '').trim();

/* An item is unlicensed when it names a source and cannot say what that source permits, or cannot
   point a reader at the terms. Items with no source are the bank's own writing and are not this
   guard's business. */
export function unlicensedOf(items) {
  const out = [];
  for (const it of items) {
    if (!urlOf(it)) continue;
    const licence = licenceOf(it);
    const licenceUrl = licenceUrlOf(it);
    if (licence && /^https?:\/\//.test(licenceUrl)) continue;
    if (noTermsAccepted(it)) continue;
    if (basisOf(it) === 'no-terms-stated' && reproducesSource(it)) {
      out.push({ id: String(it.id || ''), missing: 'licence - no-terms-stated refused on an item that reproduces its source' });
      continue;
    }
    out.push({ id: String(it.id || ''), missing: !licence ? (!licenceUrl ? 'licence and licence_url' : 'licence') : 'licence_url' });
  }
  return out;
}

export function problemsOf({ found, baseline }) {
  const out = [];
  const known = { practice: new Set((baseline && baseline.practice) || []), interview: new Set((baseline && baseline.interview) || []) };
  for (const [bank, items] of Object.entries(found)) {
    for (const it of items) {
      if (!known[bank].has(it.id)) {
        out.push(`${bank} ${it.id}: names a source but has no ${it.missing} - a URL is not a licence`);
      }
    }
  }
  return out;
}

function readBaseline() {
  if (!fs.existsSync(BASELINE)) return { practice: [], interview: [] };
  return JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
}

function main() {
  const found = {};
  for (const [bank, read] of Object.entries(BANKS)) found[bank] = unlicensedOf(read());
  const baseline = readBaseline();

  if (process.argv.includes('--selftest')) {
    const clean = [{ id: 'a', source: { url: 'https://x.example/1', licence: 'CC BY 4.0', licence_url: 'https://creativecommons.org/licenses/by/4.0/' } }];
    const noLicence = [{ id: 'b', source: { url: 'https://x.example/2' } }];
    const noUrl = [{ id: 'c', source: { url: 'https://x.example/3', licence: 'CC BY 4.0' } }];
    const noSource = [{ id: 'd' }];
    const cases = [
      ['a licensed item passes', { found: { practice: unlicensedOf(clean) }, baseline: { practice: [], interview: [] } }, false],
      ['a source URL with no licence is refused', { found: { practice: unlicensedOf(noLicence) }, baseline: { practice: [], interview: [] } }, true],
      ['a licence with no deed URL is refused', { found: { practice: unlicensedOf(noUrl) }, baseline: { practice: [], interview: [] } }, true],
      ['an item with no source is not this guard', { found: { practice: unlicensedOf(noSource) }, baseline: { practice: [], interview: [] } }, false],
      ['a baselined item passes', { found: { practice: unlicensedOf(noLicence) }, baseline: { practice: ['b'], interview: [] } }, false],
    ];
    let ok = true;
    for (const [name, args, expectFail] of cases) {
      const failed = problemsOf(args).length > 0;
      console.log(`selftest ${name}: ${failed ? 'refused' : 'passed'}${failed === expectFail ? '' : ' <-- WRONG'}`);
      if (failed !== expectFail) ok = false;
    }
    process.exit(ok ? 0 : 1);
  }

  if (process.argv.includes('--write')) {
    const next = {
      note: 'Items that name a source and do not yet say what its licence is and where to read it. This list may only shrink: the guard fails on any item that is not on it. Regenerate with --write after an item gains source.licence and source.licence_url.',
      generated: new Date().toISOString(),
      practice: found.practice.map((i) => i.id).sort(),
      interview: found.interview.map((i) => i.id).sort(),
    };
    fs.writeFileSync(BASELINE, JSON.stringify(next, null, 2) + '\n');
    console.log(`check-source-licences: baseline written, practice ${next.practice.length}, interview ${next.interview.length}`);
    process.exit(0);
  }

  const out = problemsOf({ found, baseline });
  const before = { practice: (baseline.practice || []).length, interview: (baseline.interview || []).length };
  const now = { practice: found.practice.length, interview: found.interview.length };
  if (out.length) {
    console.error('check-source-licences: FAILED');
    out.slice(0, 30).forEach((p) => console.error(' - ' + p));
    if (out.length > 30) console.error(` - and ${out.length - 30} more`);
    process.exit(1);
  }
  const drift = (k) => (now[k] < before[k] ? ` down ${before[k] - now[k]} from ${before[k]}` : '');
  console.log(
    `check-source-licences: ${now.practice + now.interview} item(s) still name a source without a licence and a deed URL - practice ${now.practice}${drift('practice')}, interview ${now.interview}${drift('interview')}; every one is on the baseline and nothing new was added`
  );
}
main();
