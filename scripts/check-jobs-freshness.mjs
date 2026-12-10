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
 * One rule is on the count: an index that exists and lists no rows at all is a collector that wrote
 * nothing, and the page would say "0 vacancies" while claiming to be today's crawl. A missing index
 * is still a pass - a tree that has never had a feed is not a tree that lost one - so the first
 * 05:00 push can land into a tree that has none.
 *
 * usage: check-jobs-freshness.mjs [dir] [--selftest]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MAX_AGE_HOURS = 26;

function rowsOf(index) {
  return Array.isArray(index.countries)
    ? index.countries.reduce((n, c) => n + Number(c.count || 0), 0)
    : Number(index.total || 0);
}

/* Returns { code, out: [[stream, line], ...] } so the selftest can read a case without a child
   process and the CLI can print exactly what it printed before. */
function run(root, nowMs = Date.now()) {
  const out = [];
  const say = (line) => out.push(['log', line]);
  const fail = (line) => out.push(['err', line]);
  const done = (code) => ({ code, out });

  const indexPath = path.join(root, 'index.json');
  const countriesDir = path.join(root, 'countries');

  if (!fs.existsSync(indexPath)) {
    say(`jobs-freshness: no ${indexPath}, nothing to compare`);
    return done(0);
  }
  const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  const indexAt = Date.parse(index.generated_at || '');
  if (!Number.isFinite(indexAt)) {
    fail('jobs-freshness: FAILED - index.json carries no readable generated_at');
    return done(1);
  }
  /* An index with no rows is not a quiet day on the boards: it is the collector having written an
     empty file over a good one, and it would serve "0 vacancies" as today's crawl. A missing index
     is handled above as a pass, so this rule only ever fires on a feed that exists and is empty. */
  const rows = rowsOf(index);
  if (!(rows > 0)) {
    fail(`jobs-freshness: FAILED - ${indexPath} exists and lists 0 rows (generated ${index.generated_at}); an index with no vacancies is a collector that wrote nothing, not a quiet board`);
    return done(1);
  }
  /* A stamp older than a day means the collector did not run, and the page would advertise vacancies
     from yesterday as today's. This is the rule that would have caught the 2026-12-09 index sitting
     on the site while every build reported clean. */
  const ageHours = (nowMs - indexAt) / 3600000;
  if (ageHours > MAX_AGE_HOURS) {
    fail(`jobs-freshness: FAILED - jobs/index.json was generated ${index.generated_at}, ${ageHours.toFixed(1)} hours old, over the ${MAX_AGE_HOURS}-hour limit, ${rows} rows`);
    return done(1);
  }
  if (!fs.existsSync(countriesDir)) {
    /* An index that claims countries with no files to back them is not "nothing to check": it is a
       tree that would serve counts it cannot produce. Only an index with no countries at all passes. */
    if (rows > 0) {
      fail(`jobs-freshness: FAILED - ${indexPath} lists ${rows} rows but this tree has no ${countriesDir}, so the counts have no files behind them`);
      return done(1);
    }
    say(`jobs-freshness: index ${index.generated_at} lists no rows and there are no country files to check`);
    return done(0);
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
    fail('jobs-freshness: FAILED - these country files predate the index that references them:');
    for (const p of problems) fail('  ' + p);
    return done(1);
  }
  say(`jobs-freshness: index ${index.generated_at}, ${seen.length} country file(s) at or after it: ${seen.join(' ')}`);
  return done(0);
}

/* Five trees, one per rule, so a rule that stops firing is visible rather than assumed. Each case
   plants the fault and asserts the exit code the rule is for. */
function selftest() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'jobs-freshness-'));
  const now = Date.parse('2026-12-10T18:00:00Z');
  const iso = (ms) => new Date(ms).toISOString();
  const tree = (name, build) => {
    const dir = path.join(base, name);
    fs.mkdirSync(dir, { recursive: true });
    build(dir);
    return dir;
  };
  const writeIndex = (dir, body) => fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(body));
  const cases = [
    ['missing index passes', tree('missing', () => {}), 0],
    ['zero rows fails', tree('zero', (d) => writeIndex(d, { generated_at: iso(now), countries: [{ name: 'uk', count: 0 }] })), 1],
    ['stale index fails', tree('stale', (d) => writeIndex(d, { generated_at: iso(now - 30 * 3600e3), countries: [{ name: 'uk', count: 3 }] })), 1],
    ['unreadable stamp fails', tree('nostamp', (d) => writeIndex(d, { countries: [{ name: 'uk', count: 3 }] })), 1],
    ['fresh index with matching country files passes', tree('fresh', (d) => {
      writeIndex(d, { generated_at: iso(now), countries: [{ name: 'uk', count: 2 }] });
      fs.mkdirSync(path.join(d, 'countries'));
      fs.writeFileSync(path.join(d, 'countries', 'uk.json'), JSON.stringify({ generated_at: iso(now), count: 2 }));
    }), 0],
    ['country file older than the index fails', tree('behind', (d) => {
      writeIndex(d, { generated_at: iso(now), countries: [{ name: 'uk', count: 2 }] });
      fs.mkdirSync(path.join(d, 'countries'));
      fs.writeFileSync(path.join(d, 'countries', 'uk.json'), JSON.stringify({ generated_at: iso(now - 3600e3), count: 2 }));
    }), 1],
  ];
  let bad = 0;
  for (const [label, dir, want] of cases) {
    const r = run(dir, now);
    if (r.code !== want) {
      bad += 1;
      console.error(`selftest FAILED: ${label}: wanted exit ${want}, got ${r.code}`);
      for (const [s, l] of r.out) console.error(`  ${s}: ${l}`);
    }
  }
  fs.rmSync(base, { recursive: true, force: true });
  if (bad) { console.error(`jobs-freshness selftest: ${bad} of ${cases.length} cases wrong`); process.exit(1); }
  console.log(`jobs-freshness selftest: ${cases.length}/${cases.length} cases behave`);
}

const args = process.argv.slice(2);
if (args.includes('--selftest')) {
  selftest();
} else {
  const r = run(process.argv[2] || 'public/jobs');
  for (const [stream, line] of r.out) (stream === 'err' ? console.error : console.log)(line);
  process.exit(r.code);
}
