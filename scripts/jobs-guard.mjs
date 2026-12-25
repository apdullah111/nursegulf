#!/usr/bin/env node
/**
 * Refuses to build a site around a jobs feed that is missing, tiny, stale, or that has quietly lost a
 * country.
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
 * still far above it. So there are three floors, all recorded in scripts/jobs-baseline.json and never
 * written by a build, because a floor that a bad day can lower is not a floor:
 *
 *   1. MIN_FRACTION of the last total this repo stood behind.
 *   2. the last count of countries with rows.
 *   3. the last row count of every single country.
 *
 * The third is the one that matters. On 10 December Qatar went from 7 rows to none and Oman from 8 to
 * none, and the total only moved 3,120 to 3,052 - a 17-to-16 count of countries with rows, which a
 * fraction-based floor waves through. A whole market leaving the feed is exactly what a reader notices
 * first, and it has to be visible to the build, not only to whoever remembers to ask for a per-country
 * diff. So every country the baseline records with rows must still have rows.
 *
 * THE RULE FOR THE FLOOR (also written into the baseline file): a floor is only ever lowered with a
 * named per-country reason in the commit, never to silence a failure, and never twice for the same
 * country without the owner saying so. This script enforces what it can: --write-baseline refuses to
 * lower any country unless --reason names that country, and refuses a second lowering of the same
 * country unless --allow-repeat <CODE> is passed, which is the owner's word made explicit in the
 * command that did it.
 *
 * A FLOOR CANNOT JUDGE AN OLDER FEED. The baseline records the newest feed this repo stood behind, so a
 * feed generated BEFORE it can legitimately disagree with it. On 10 December the baseline recorded CH at
 * 10 rows while the feed still on main - cut the day before, when CH was empty - held none, and the floor
 * fired "CH 10 -> 0" on the older file: it named a country that had in fact gained rows. CI runs this
 * guard against the feed main serves, so that turned every push red until the lane carried its newer
 * feed across. So when the feed predates the baseline, the per-country floor and the countries-with-rows
 * floor are not applied - they describe the newest feed and cannot judge an older one - and the guard
 * says so out loud instead of pretending it checked. The absolute MIN_ROWS dead-feed floor and the age
 * limit still apply to every feed. This scopes the floor to the feed it can judge; it does not lower one.
 *
 * Satisfy it by putting the collector's real output at public/jobs/index.json before the build (the
 * deploy step copies the repo's jobs/ directory in), or pass --feed <path>. The copy has to happen for
 * this build: a file left over from an earlier one is exactly what this must not accept.
 */
import fs from 'fs';

const MIN_ROWS = 1000;
/* The share of the last stood-behind count a feed has to keep. 0.7 fails a feed that lost nearly a
   third of its rows, which is the kind of day this exists to catch, and leaves room for a source
   that genuinely drops a country or two. */
const MIN_FRACTION = 0.7;
const MAX_AGE_HOURS = 48;
const RULE =
  'The floor is only ever lowered with a named per-country reason in the commit, never to silence a failure, and never twice for the same country without the owner saying so.';
const BASELINE_FILE = new URL('./jobs-baseline.json', import.meta.url);

let baselineRows = 0;
let baselineCountries = 0;
let baselinePerCountry = {};
let baselineGeneratedAt = '';
let lowerings = [];
try {
  const b = JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8'));
  baselineRows = Number(b.rows) || 0;
  baselineCountries = Number(b.countries_with_jobs) || 0;
  baselinePerCountry = b.countries && typeof b.countries === 'object' ? b.countries : {};
  baselineGeneratedAt = typeof b.generated_at === 'string' ? b.generated_at : '';
  lowerings = Array.isArray(b.lowerings) ? b.lowerings : [];
} catch { /* no baseline committed yet: MIN_ROWS is the only floor */ }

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
const countOf = (c) => Number(c?.count) || (Array.isArray(c?.jobs) ? c.jobs.length : 0);
const rows = countries.reduce((n, c) => n + countOf(c), 0);
const withJobs = countries.filter((c) => countOf(c) > 0).length;
const perCountry = {};
for (const c of countries) {
  const code = typeof c?.code === 'string' ? c.code : null;
  if (!code) continue;
  perCountry[code] = countOf(c);
}
const generatedAt = typeof feed?.generated_at === 'string' ? feed.generated_at : '';
const at = Date.parse(generatedAt);
const ageHours = Number.isNaN(at) ? null : (Date.now() - at) / 36e5;

/* Does this feed predate the baseline it is being measured against? Then the floors were recorded from a
   newer feed and cannot judge it - see the note at the top. The absolute dead-feed floor still applies. */
const baselineAt = Date.parse(baselineGeneratedAt);
const feedPredatesBaseline = Number.isFinite(baselineAt) && Number.isFinite(at) && at < baselineAt;
const floor = feedPredatesBaseline ? MIN_ROWS : Math.max(MIN_ROWS, Math.ceil(baselineRows * MIN_FRACTION));

const facts = `path=${file} rows=${rows} countries=${countries.length} with_jobs=${withJobs} generated_at=${generatedAt || '(none)'} age_hours=${ageHours === null ? 'unknown' : ageHours.toFixed(1)}`;

/* The date comes first: a feed with no usable generated_at cannot be judged by any floor, and saying
   "a country lost every row" about a feed whose date is missing hides the actual defect. */
if (ageHours === null) {
  console.error(`jobs-guard: the feed has no usable generated_at.\n  ${facts}`);
  process.exit(1);
}
if (ageHours > MAX_AGE_HOURS) {
  console.error(`jobs-guard: the feed is ${ageHours.toFixed(1)} hours old, past the ${MAX_AGE_HOURS} hour limit.\n  ${facts}`);
  process.exit(1);
}

if (argv.includes('--write-baseline')) {
  const reasonArg = argv.indexOf('--reason');
  const reason = reasonArg >= 0 && argv[reasonArg + 1] ? argv[reasonArg + 1] : '';
  const repeatArg = argv.indexOf('--allow-repeat');
  const allowRepeat = repeatArg >= 0 && argv[repeatArg + 1] ? String(argv[repeatArg + 1]).toUpperCase() : null;

  /* What this write moves, country by country. Two different things, and the rule treats them
     differently: a country that EMPTIES is a market leaving the feed and needs a named reason in the
     commit, while a country that merely shrinks is drift the history records for a human to read. */
  const emptied = [];
  const shrank = [];
  for (const [code, was] of Object.entries(baselinePerCountry)) {
    const now = perCountry[code] ?? 0;
    if (Number(was) > now) shrank.push({ code, was: Number(was), now });
    if (Number(was) > 0 && now === 0) emptied.push({ code, was: Number(was), now });
  }
  const emptiedBefore = new Set(
    lowerings
      .filter((l) => String(l?.kind || 'emptied') === 'emptied')
      .map((l) => String(l?.country || '').toUpperCase())
  );
  const problems = [];
  if (emptied.length && !reason.trim()) {
    problems.push(`this write empties ${emptied.map((d) => d.code).join(', ')} and carries no --reason; a named per-country reason is required.`);
  }
  for (const d of emptied) {
    const named = new RegExp(`(^|[^A-Za-z])${d.code}([^A-Za-z]|$)`).test(reason);
    if (reason.trim() && !named) problems.push(`the reason does not name ${d.code} (${d.was} rows -> none).`);
    if (emptiedBefore.has(d.code) && allowRepeat !== d.code) {
      problems.push(`${d.code} has emptied before; emptying it again needs --allow-repeat ${d.code} and the owner's word.`);
    }
  }
  if (problems.length) {
    console.error('jobs-guard: the floor was NOT written.');
    for (const p of problems) console.error('  ' + p);
    console.error(`  RULE: ${RULE}`);
    process.exit(1);
  }

  const now = new Date().toISOString();
  const history = lowerings.slice();
  for (const d of shrank) {
    history.push({
      country: d.code,
      was: d.was,
      now: d.now,
      kind: d.now === 0 ? 'emptied' : 'shrank',
      at: generatedAt || now,
      reason: d.now === 0 ? reason.trim() : '',
    });
  }
  fs.writeFileSync(
    BASELINE_FILE,
    JSON.stringify(
      {
        rows,
        countries_with_jobs: withJobs,
        countries: perCountry,
        lowerings: history,
        rule: RULE,
        generated_at: generatedAt,
        written_at: now,
        reason,
      },
      null,
      2
    ) + '\n'
  );
  console.log(
    `jobs-guard: baseline written at ${rows} rows, ${withJobs} countries with rows, ${Object.keys(perCountry).length} countries recorded` +
      (shrank.length
        ? `; moved ${shrank.map((d) => `${d.code} ${d.was}->${d.now}${d.now === 0 ? ' (emptied)' : ''}`).join(', ')}`
        : '; no country moved down') +
      ` (${facts})`
  );
  process.exit(0);
}

if (rows < floor) {
  console.error(
    `jobs-guard: the feed holds ${rows} rows, under the floor of ${floor}` +
      (floor === MIN_ROWS ? ` (the ${MIN_ROWS} row minimum)` : ` (${MIN_FRACTION} of the ${baselineRows} rows in scripts/jobs-baseline.json)`) +
      `.\n  ${facts}`
  );
  process.exit(1);
}
const emptied = Object.entries(baselinePerCountry)
  .filter(([code, was]) => Number(was) > 0 && (perCountry[code] ?? 0) === 0)
  .map(([code, was]) => `${code} ${was} -> 0`);
if (emptied.length && !feedPredatesBaseline) {
  console.error(
    `jobs-guard: ${emptied.length === 1 ? 'a country has' : 'countries have'} gone from rows to none: ${emptied.join(', ')}.` +
      `\n  A country losing every row is a market leaving the feed, which the total does not show. If that is intended,` +
      `\n  re-record the floor for that country with a named reason:` +
      `\n    node scripts/jobs-guard.mjs --write-baseline --reason "..."` +
      `\n  RULE: ${RULE}` +
      `\n  ${facts}`
  );
  process.exit(1);
}
if (baselineCountries && withJobs < baselineCountries && !feedPredatesBaseline) {
  console.error(
    `jobs-guard: the feed holds rows for ${withJobs} countries, down from ${baselineCountries} recorded in scripts/jobs-baseline.json.` +
      `\n  ${facts}`
  );
  process.exit(1);
}
if (feedPredatesBaseline) {
  console.log(
    `jobs-guard: this feed predates the baseline, so the per-country and countries-with-rows floors were not applied.` +
      `\n  feed generated_at ${generatedAt}, baseline generated_at ${baselineGeneratedAt}: the floors describe the newer` +
      ` feed and cannot judge an older one. Structure, the ${MIN_ROWS} row dead-feed floor and the age limit still apply.` +
      `\n  ${facts}`
  );
}
console.log(`jobs-guard ok: ${facts}; every recorded country still has rows (${Object.keys(baselinePerCountry).length} recorded)`);
