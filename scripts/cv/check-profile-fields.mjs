#!/usr/bin/env node
/**
 * Every field the CV page reads must exist on every country entry in cv/profile.json.
 *
 * The fault this exists for: the profile builder stopped writing `specialties` and the page, which
 * indexes it by cluster name, died on the first destination chip with "cannot read properties of
 * undefined". The exception named the data key, so no search of the source could find it. A producer
 * changed shape and no consumer was checked.
 *
 * The fields below are the ones src/Cv.tsx reads off profile.countries[cc]: `described` gates the
 * country, `specialties[cluster]` carries total and items, `items` goes to Object.entries, `years`
 * feeds the experience line, `total` and `source` are printed. A cluster key that is not in the
 * vocabulary prints its identifier instead of its name, so it fails here too.
 *
 * usage: check-profile-fields.mjs [profile.json]
 */
import fs from 'node:fs';
import path from 'node:path';

const file = process.argv[2] || 'public/cv/profile.json';
const vocabFile = path.join(path.dirname(file), '..', '..', 'src', 'cv', 'vocabulary.json');
const profile = JSON.parse(fs.readFileSync(file, 'utf8'));
let vocab = { clusters: [] };
try {
  const v = JSON.parse(fs.readFileSync(vocabFile, 'utf8'));
  vocab = v.clusters ? v : { clusters: v.clusters || [] };
} catch { /* the vocabulary is a check, not a requirement */ }
const clusterNames = new Set(
  (Array.isArray(vocab.clusters) ? vocab.clusters : Object.keys(vocab.clusters || {}))
    .map((c) => (typeof c === 'string' ? c : c.id))
);

const REQUIRED = ['described', 'total', 'items', 'specialties', 'years'];
const bad = [];
for (const [cc, v] of Object.entries(profile.countries || {})) {
  if (!v || typeof v !== 'object') { bad.push(`${cc}: entry is not an object`); continue; }
  for (const k of REQUIRED) {
    if (!(k in v)) bad.push(`${cc}: missing "${k}", which src/Cv.tsx reads`);
  }
  if (v.items && typeof v.items !== 'object') bad.push(`${cc}: "items" is not an object, so Object.entries throws`);
  const sp = v.specialties;
  if (sp && typeof sp === 'object') {
    for (const [name, s] of Object.entries(sp)) {
      if (!s || typeof s !== 'object') { bad.push(`${cc}: specialties["${name}"] is not an object`); continue; }
      if (!('total' in s)) bad.push(`${cc}: specialties["${name}"] has no total`);
      if (!('items' in s)) bad.push(`${cc}: specialties["${name}"] has no items`);
      if (clusterNames.size && name !== 'general' && !clusterNames.has(name)) {
        bad.push(`${cc}: specialties key "${name}" is not a cluster in the vocabulary, so its label would print the id`);
      }
    }
  }
  /* Two different silences, and they are not the same failure. Years may be almost entirely
     "unstated": GB states a number in 12 of 156 adverts, LB in none, because those adverts never
     name a required tenure. That passes, and the page says the requirement is not stated. A
     breakdown with no specialties over 27 described postings is the header having lost them, and
     that fails. */
  if (v.described > 0 && v.specialties === null) {
    bad.push(`${cc}: "specialties" is null though it describes ${v.described} postings, so the breakdown its records carry is missing`);
  }
  if (v.described > 0 && !(v.specialties && Object.keys(v.specialties).length)) {
    bad.push(`${cc}: described ${v.described} postings but no specialties, so the frequency line would read zero`);
  }
  if (!v.years || typeof v.years !== 'object' || !Object.keys(v.years).length) {
    bad.push(`${cc}: "years" is empty, so the page cannot say whether a tenure was stated at all`);
  }
}
if (bad.length) {
  console.error('profile-fields: FAILED - the page reads fields the profile does not carry:');
  for (const b of bad) console.error('  ' + b);
  process.exit(1);
}
console.log(`profile-fields: ${Object.keys(profile.countries || {}).length} countries carry every field the CV page reads`);
