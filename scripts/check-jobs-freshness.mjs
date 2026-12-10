#!/usr/bin/env node
/**
 * An index and the files it indexes must come from one crawl.
 *
 * The fault this exists for: jobs/index.json was republished from the 2026-12-09T10:30 crawl while
 * jobs/countries/*.json stayed on the 2026-12-08T18:46 generation, so the page advertised 3,120
 * permitted vacancies and served a United Kingdom list of 759 rows from a board whose terms forbid
 * republication. Nothing in the build noticed, because nothing compared the two generations.
 *
 * The check is on timestamps, not on row counts: a country file older than the index that points at
 * it is stale by definition, whatever it holds. A tree with no country files (the build tree, where
 * the collector owns jobs/) is not a failure; the files are checked where they live, on main.
 *
 * usage: check-jobs-freshness.mjs [dir]
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2] || 'public/jobs';
const indexPath = path.join(root, 'index.json');
const countriesDir = path.join(root, 'countries');

if (!fs.existsSync(indexPath)) {
  console.log(`jobs-freshness: no ${indexPath}, nothing to compare`);
  process.exit(0);
}
const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
const indexAt = Date.parse(index.generated_at || '');
if (!Number.isFinite(indexAt)) {
  console.error('jobs-freshness: FAILED - index.json carries no readable generated_at');
  process.exit(1);
}
/* A stamp older than a day means the collector did not run, and the page would advertise vacancies
   from yesterday as today's. This is the rule that would have caught the 2026-12-09 index sitting on
   the site while every build reported clean. */
const MAX_AGE_HOURS = 26;
const ageHours = (Date.now() - indexAt) / 3600000;
if (ageHours > MAX_AGE_HOURS) {
  const rows = Array.isArray(index.countries)
    ? index.countries.reduce((n, c) => n + Number(c.count || 0), 0)
    : Number(index.total || 0);
  console.error(`jobs-freshness: FAILED - jobs/index.json was generated ${index.generated_at}, ${ageHours.toFixed(1)} hours old, over the ${MAX_AGE_HOURS}-hour limit, ${rows} rows`);
  process.exit(1);
}
if (!fs.existsSync(countriesDir)) {
  /* An index that claims countries with no files to back them is not "nothing to check": it is a
     tree that would serve counts it cannot produce. Only an index with no countries at all passes. */
  const claimed = Array.isArray(index.countries)
    ? index.countries.reduce((n, c) => n + Number(c.count || 0), 0)
    : Number(index.total || 0);
  if (claimed > 0) {
    console.error(`jobs-freshness: FAILED - ${indexPath} lists ${claimed} rows but this tree has no ${countriesDir}, so the counts have no files behind them`);
    process.exit(1);
  }
  console.log(`jobs-freshness: index ${index.generated_at} lists no rows and there are no country files to check`);
  process.exit(0);
}

const problems = [];
const seen = [];
for (const name of fs.readdirSync(countriesDir).filter((f) => f.endsWith('.json'))) {
  const file = path.join(countriesDir, name);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const at = Date.parse(data.generated_at || '');
  if (!Number.isFinite(at)) { problems.push(`${name}: no readable generated_at`); continue; }
  if (at < indexAt) {
    problems.push(`${name}: generated ${data.generated_at}, older than the index it is listed under (${index.generated_at}), ${data.count} rows`);
  }
  seen.push(`${name.replace(/\.json$/, '')}=${data.count}`);
}
if (problems.length) {
  console.error('jobs-freshness: FAILED - these country files predate the index that references them:');
  for (const p of problems) console.error('  ' + p);
  process.exit(1);
}
console.log(`jobs-freshness: index ${index.generated_at}, ${seen.length} country file(s) at or after it: ${seen.join(' ')}`);
