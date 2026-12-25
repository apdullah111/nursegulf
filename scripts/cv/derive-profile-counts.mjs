#!/usr/bin/env node
/**
 * Derive cv/profile.json's numbers from the files this tree already holds.
 *
 * The fault this exists for: profile.json carried a header (total, described, items) written by
 * scripts/cv/build-profile.mjs, which crawls each advert page, and a breakdown (years, specialties)
 * rewritten at build time from cv/req-<CC>.json. Nothing ran the crawler, so on 19 December the file
 * stated AE 88 adverts read over a breakdown that added to 106 records, GB 163 over 165, SA 28 over
 * 17 - a header from 10 December sitting on a breakdown from that morning, inside one file, on one
 * host. Two writers on two clocks is the defect; this makes it one generation.
 *
 * What it reads, and nothing else:
 *   <feed>            the jobs feed, for the postings each country carries. `total` IS that number,
 *                     because the page points a reader at the feed and the number beside it has to be
 *                     the same number. No crawl, no network, no new schedule.
 *   cv/req-<CC>.json  the requirement records, for described, items, years and specialties, and for
 *                     the generation each country's numbers come from.
 *
 * It writes, for every country the profile already carries and the feed still has postings for:
 *   total, described, items, years, specialties, built_at (the records file's own generation)
 * and the file's own built_at, which is the OLDEST of those, so the file never claims to be fresher
 * than its stalest input.
 *
 * A country the feed no longer carries, or whose records file is gone or empty, loses its entry: no
 * postings, no frequency claim, the same rule build-profile.mjs kept. build-profile.mjs stays in the
 * tree, unused by the build, so nobody later mistakes its absence for a deletion.
 *
 * Idempotent. A missing generation is an error, not a zero: a country whose records file states no
 * built_at cannot say when its numbers were read, and silence must not read as agreement.
 *
 * usage: node scripts/cv/derive-profile-counts.mjs [--dir public/cv] [--feed public/jobs/index.json] [--dry]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : d;
};

/** The postings each country carries, from the feed the page points a reader at. */
export function feedCounts(feed) {
  const m = new Map();
  for (const c of feed.countries || []) {
    const code = String(c.code || '');
    const n = Number(c.count ?? (Array.isArray(c.jobs) ? c.jobs.length : NaN));
    if (code && Number.isFinite(n)) m.set(code, n);
  }
  return m;
}

/**
 * One country's numbers, from the records its own file holds. The grouping is the one
 * fill-profile-derived.mjs and build-profile.mjs already use, deliberately: a record with no spec
 * contributes to `years` but not to `specialties`, and a year the record does not state is counted
 * as "unstated" rather than folded into 0.
 */
export function numbers(records) {
  const items = {};
  const years = {};
  const specialties = {};
  let withSpec = 0;
  for (const rec of records) {
    const y = rec.years === null || rec.years === undefined || rec.years === '' ? 'unstated' : String(rec.years);
    years[y] = (years[y] || 0) + 1;
    const ids = Array.isArray(rec.items) ? rec.items : [];
    for (const id of ids) items[id] = (items[id] || 0) + 1;
    const spec = rec.spec;
    if (spec) {
      withSpec += 1;
      const s = (specialties[spec] ||= { total: 0, items: {} });
      s.total += 1;
      for (const id of ids) s.items[id] = (s.items[id] || 0) + 1;
    }
  }
  return {
    described: records.length,
    items,
    years,
    specialties: withSpec > 0 ? specialties : null,
  };
}

/**
 * The whole file as it should stand, plus a per-country report of what moved. Pure: it takes the
 * profile, the feed's counts and a reader for the records files, and writes nothing.
 */
export function derive(profile, counts, dir, readJson) {
  const next = { ...profile, countries: {} };
  const report = [];
  const generations = [];
  for (const [cc, entry] of Object.entries(profile.countries || {})) {
    const total = counts.get(cc);
    if (total === undefined) {
      report.push({ cc, action: 'dropped', why: 'the feed carries no postings for it' });
      continue;
    }
    let doc;
    try {
      doc = readJson(path.join(dir, `req-${cc}.json`));
    } catch {
      report.push({ cc, action: 'dropped', why: `no req-${cc}.json in this tree` });
      continue;
    }
    const records = Array.isArray(doc.postings) ? doc.postings.filter((r) => r && typeof r === 'object') : [];
    if (!records.length) {
      report.push({ cc, action: 'dropped', why: `req-${cc}.json holds no records` });
      continue;
    }
    if (!doc.built_at) {
      throw new Error(`req-${cc}.json carries no built_at, so this country's numbers cannot state their generation`);
    }
    const n = numbers(records);
    next.countries[cc] = {
      ...entry,
      total,
      described: n.described,
      items: n.items,
      years: n.years,
      specialties: n.specialties,
      built_at: doc.built_at,
    };
    generations.push(doc.built_at);
    report.push({
      cc,
      action: 'kept',
      total,
      described: n.described,
      was: { total: entry.total, described: entry.described },
      built_at: doc.built_at,
    });
  }
  if (generations.length) next.built_at = generations.slice().sort()[0];
  return { next, report };
}

function main() {
  const DIR = path.resolve(arg('dir', path.join('public', 'cv')));
  const FEED = path.resolve(arg('feed', path.join('public', 'jobs', 'index.json')));
  const DRY = process.argv.includes('--dry');
  const profilePath = path.join(DIR, 'profile.json');

  const profile = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
  const feed = JSON.parse(fs.readFileSync(FEED, 'utf8'));
  const counts = feedCounts(feed);
  if (!counts.size) {
    console.error(`derive-profile-counts: ${FEED} carries no per-country count, so nothing can be derived. Nothing written.`);
    process.exit(1);
  }

  const { next, report } = derive(profile, counts, DIR, (p) => JSON.parse(fs.readFileSync(p, 'utf8')));

  let changed = 0;
  for (const r of report) {
    if (r.action === 'dropped') {
      console.log(`${r.cc}: ${r.why} - the profile carries no entry for it`);
      changed += 1;
      continue;
    }
    const was = r.was.total === r.total && r.was.described === r.described;
    console.log(`${r.cc}: total ${r.total}, described ${r.described}${was ? '' : ` (was ${r.was.total}/${r.was.described})`}, generation ${r.built_at}`);
    if (!was) changed += 1;
  }
  const before = JSON.stringify(profile);
  const after = JSON.stringify(next);
  if (before === after) {
    console.log('derive-profile-counts: the file already stands on one generation, nothing written');
    return;
  }
  if (DRY) {
    console.log('derive-profile-counts: would rewrite the file (dry run)');
    return;
  }
  fs.writeFileSync(profilePath, JSON.stringify(next, null, 1));
  console.log(`derive-profile-counts: rewrote ${profilePath} - ${report.filter((r) => r.action === 'kept').length} countr${report.length === 1 ? 'y' : 'ies'}, file built_at ${next.built_at}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
