#!/usr/bin/env node
/**
 * Fill the two derived fields the CV page reads and the profile does not always carry: `years` and
 * `specialties`.
 *
 * The fault this exists for: a rebuilt cv/profile.json carried total, described, source and items,
 * and nothing else. The page and the field check both read `years` and `specialties`, so the build
 * failed rather than shipping a country whose frequency line would print zero over 27 real postings.
 *
 * Both are derived from the posting records the country's own cv/req-<CC>.json holds - the spec and
 * the years each record states - so nothing here is invented and nothing is defaulted to zero:
 *
 *   years        the count of records at each stated year, with unstated records counted under
 *                "unstated" rather than folded into 0.
 *   specialties  each cluster's record count and item counts, exactly as build-profile.mjs groups
 *                them. When the country has described postings but its file holds no records, this
 *                is set to null: unknown, not zero, and the page says so instead of printing a
 *                breakdown it does not have.
 *
 * Idempotent. It writes only those two keys.
 *
 * usage: node scripts/cv/fill-profile-derived.mjs [--dir public/cv] [--dry]
 */
import fs from 'node:fs';
import path from 'node:path';

const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : d;
};
const DIR = arg('dir', path.join('public', 'cv'));
const DRY = process.argv.includes('--dry');

const profilePath = path.join(DIR, 'profile.json');
const profile = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
let changed = 0;

for (const [cc, v] of Object.entries(profile.countries || {})) {
  const described = Number(v.described || 0);
  let postings = [];
  try {
    const doc = JSON.parse(fs.readFileSync(path.join(DIR, `req-${cc}.json`), 'utf8'));
    postings = Array.isArray(doc.postings) ? doc.postings : [];
  } catch { /* no file for this country: the country is then described with nothing behind it */ }

  const years = {};
  const specialties = {};
  let withSpec = 0;
  for (const rec of postings) {
    const y = rec.years === null || rec.years === undefined || rec.years === '' ? 'unstated' : String(rec.years);
    years[y] = (years[y] || 0) + 1;
    const spec = rec.spec;
    if (spec) {
      withSpec += 1;
      const s = (specialties[spec] ||= { total: 0, items: {} });
      s.total += 1;
      for (const id of rec.items || []) s.items[id] = (s.items[id] || 0) + 1;
    }
  }

  const nextYears = postings.length ? years : { unstated: described };
  const nextSpecialties = withSpec > 0 ? specialties : (described > 0 ? null : {});

  const before = JSON.stringify({ y: v.years, s: v.specialties });
  const after = JSON.stringify({ y: nextYears, s: nextSpecialties });
  if (before === after) { console.log(`${cc}: derived fields already right`); continue; }
  console.log(`${cc}: ${postings.length} records -> years ${JSON.stringify(nextYears)}, specialties ${nextSpecialties === null ? 'null (unknown)' : Object.keys(nextSpecialties).length + ' cluster(s)'}`);
  if (DRY) continue;
  v.years = nextYears;
  v.specialties = nextSpecialties;
  changed += 1;
}

if (!DRY) fs.writeFileSync(profilePath, JSON.stringify(profile, null, 1));
console.log(`fill-profile-derived: ${changed} country entr${changed === 1 ? 'y' : 'ies'} rewritten${DRY ? ' (dry run)' : ''}`);
