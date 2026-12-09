#!/usr/bin/env node
/**
 * Refuses to build a site around a jobs feed that is missing, tiny or stale.
 *
 * Why this exists: the build used to fall back to public/jobs/index.json, which was a two-day-old
 * snapshot of 234 postings. A build with no real feed then shipped that snapshot's numbers - the CV
 * page said "234 postings across 15 countries" while the live feed held 5,741 in 17 - and nothing
 * failed. A fixture that is also a valid input is a loaded gun, so the fixture is gone and this runs
 * first: no build proceeds on a feed it cannot stand behind.
 *
 * Thresholds are deliberately generous. The real feed is ~5,700 rows, the old fixture 234, so 1,000
 * separates them by a mile. Two days is longer than the daily refresh should ever be late.
 *
 * MIN_ROWS is a dead-feed floor, not a health check: a feed that lost most of its rows overnight is
 * still far above it. So there is a second floor, MIN_FRACTION of the last count this repo stood
 * behind, kept in scripts/jobs-baseline.json. That file is raised by hand
 * (node scripts/jobs-guard.mjs --write-baseline) and never written by a build, because a floor that
 * a bad day can lower is not a floor.
 *
 * Satisfy it by putting the collector's real output at public/jobs/index.json before the build (the
 * deploy step copies the repo's jobs/ directory in), or pass --feed <path>. The copy has to happen for
 * this build: a file left over from an earlier one is exactly what this must not accept.
 */
import fs from 'fs';
import path from 'path';

const MIN_ROWS = 1000;
/* The share of the last stood-behind count a feed has to keep. 0.7 fails a feed that lost nearly a
   third of its rows, which is the kind of day this exists to catch, and leaves room for a source
   that genuinely drops a country or two. */
const MIN_FRACTION = 0.7;
const BASELINE_FILE = new URL('./jobs-baseline.json', import.meta.url);
let baselineRows = 0;
let baselineCountries = 0;
try {
  const b = JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8'));
  baselineRows = Number(b.rows) || 0;
  baselineCountries = Number(b.countries_with_jobs) || 0;
} catch { /* no baseline committed yet: MIN_ROWS is the only floor */ }
const floor = Math.max(MIN_ROWS, Math.ceil(baselineRows * MIN_FRACTION));
/* Coverage is a different signal from volume, so it gets its own floor and a stricter one. Rows move
   for good reasons (a board is excluded, a tenant is added). A country with rows going to zero means a
   whole market left the feed, which is the failure a reader would notice first, so the recorded count
   of countries with rows is a hard floor rather than a fraction of itself. It is raised by hand in
   scripts/jobs-baseline.json like the row floor, and never written by a build. */
const MAX_AGE_HOURS = 48;
/* Only the file the copy step placed for THIS build. dist/ is deliberately not a candidate: a stale
   dist from an earlier build holds the real feed and passes both checks, so it would vouch for a feed
   that has stopped updating while everything reports green. */
const CANDIDATES = ['public/jobs/index.json'];

const argv = process.argv.slice(2);
const feedArg = argv.indexOf('--feed');
const candidates = feedArg >= 0 ? [argv[feedArg + 1]] : CANDIDATES;

let file = null;
let raw = null;
for (const p of candidates) {
  if (!p) continue;
  try {
    raw = fs.readFileSync(p, 'utf8');
    file = p;
    break;
  } catch { /* next */ }
}

if (!file) {
  console.error(
    `jobs-guard: no jobs feed to build from.\n` +
      `  looked for: ${candidates.join(', ')}\n` +
      `  the collector's output must be copied there first (repo jobs/index.json -> public/jobs/index.json)`
  );
  process.exit(1);
}

let feed;
try {
  feed = JSON.parse(raw);
} catch (e) {
  console.error(`jobs-guard: ${file} is not readable as JSON (${e.message})`);
  process.exit(1);
}

const countries = Array.isArray(feed?.countries) ? feed.countries : [];
const rows = countries.reduce(
  (n, c) => n + (Number(c?.count) || (Array.isArray(c?.jobs) ? c.jobs.length : 0)),
  0
);
const withJobs = countries.filter((c) => (Number(c?.count) || 0) > 0).length;
const generatedAt = typeof feed?.generated_at === 'string' ? feed.generated_at : '';
const at = Date.parse(generatedAt);
const ageHours = Number.isNaN(at) ? null : (Date.now() - at) / 36e5;

const facts = `path=${file} rows=${rows} countries=${countries.length} with_jobs=${withJobs} generated_at=${generatedAt || '(none)'} age_hours=${ageHours === null ? 'unknown' : ageHours.toFixed(1)}`;

if (argv.includes('--write-baseline')) {
  const reasonArg = argv.indexOf('--reason');
  let reason = '';
  if (reasonArg >= 0 && argv[reasonArg + 1]) reason = argv[reasonArg + 1];
  else {
    try { reason = JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8')).reason || ''; } catch { /* none */ }
  }
  fs.writeFileSync(
    BASELINE_FILE,
    JSON.stringify({ rows, countries_with_jobs: withJobs, generated_at: generatedAt, written_at: new Date().toISOString(), reason }, null, 2) + '\n'
  );
  console.log(`jobs-guard: baseline written at ${rows} rows (${facts})`);
  process.exit(0);
}

if (rows < floor) {
  console.error(
    `jobs-guard: the feed holds ${rows} rows, under the floor of ${floor}` +
      (baselineRows ? ` (${MIN_FRACTION} of the ${baselineRows} rows in scripts/jobs-baseline.json)` : ` (the ${MIN_ROWS} row minimum)`) +
      `.\n  ${facts}`
  );
  process.exit(1);
}
if (baselineCountries && withJobs < baselineCountries) {
  console.error(
    `jobs-guard: the feed holds rows for ${withJobs} countries, down from ${baselineCountries} recorded in scripts/jobs-baseline.json.` +
      `\n  A country with rows going to zero means a whole market left the feed. If that is intended, re-record the baseline by hand.\n  ${facts}`
  );
  process.exit(1);
}
if (ageHours === null) {
  console.error(`jobs-guard: the feed has no usable generated_at.\n  ${facts}`);
  process.exit(1);
}
if (ageHours > MAX_AGE_HOURS) {
  console.error(`jobs-guard: the feed is ${ageHours.toFixed(1)} hours old, past the ${MAX_AGE_HOURS} hour limit.\n  ${facts}`);
  process.exit(1);
}

console.log(`jobs-guard ok: ${facts}`);
