#!/usr/bin/env node
/**
 * Keeps the jobs section nursing-only.
 *
 * The site is for nursing and nothing else. Two feeds that are not nursing were being published as
 * their own JSON endpoints - a UK Department for Education teaching-vacancies feed at
 * /jobs/teaching/ and a Gulf university demonstrator and lecturer feed at /jobs/demonstrator/.
 * Neither was linked from /jobs/, so nothing on the site ever showed them, but both answered 200 to
 * anyone who asked and a crawler is anyone.
 *
 * So they do not ship. This runs before the build: if the collector has dropped either directory
 * back into public/jobs/, it is removed here and the count is printed. A silent removal is what let
 * the wrong roles into the feed in the first place, so the line is always printed, even when the
 * count is zero.
 *
 * The rendered feed itself is counted too. The rule is a whitelist: a posting stays only if it is a
 * nursing posting. The rows in the feed today are all nursing, including the clinical educators -
 * Clinical Nurse Educator, Midwife Educator, RN Clinical Educator, Perioperative Educator are
 * nursing roles and they stay. The patterns below are the academic and school-side titles that are
 * never nursing; a row matching one of them fails the build so a person reads it, because guessing
 * that "Instructor" means a university post is how a real clinical instructor gets thrown away.
 */
import { readFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const JOBS = join(ROOT, 'public/jobs');
const NOT_NURSING_DIRS = ['teaching', 'demonstrator'];

let removed = 0;
for (const name of NOT_NURSING_DIRS) {
  const p = join(JOBS, name);
  if (existsSync(p)) {
    rmSync(p, { recursive: true, force: true });
    console.log(`jobs-nursing-guard: removed the published non-nursing feed public/jobs/${name}/`);
    removed += 1;
  }
}
console.log(`jobs-nursing-guard: ${removed} non-nursing feed director${removed === 1 ? 'y' : 'ies'} removed from the published tree`);

const feedPath = join(JOBS, 'index.json');
if (!existsSync(feedPath)) {
  console.log('jobs-nursing-guard: no public/jobs/index.json, nothing to count (the jobs guard reports a missing feed)');
  process.exit(0);
}
const feed = JSON.parse(readFileSync(feedPath, 'utf8'));
const rows = [];
for (const c of feed.countries ?? []) for (const j of c.jobs ?? []) rows.push({ ...j, country: c.code });

/* academic and school-side titles that are never nursing. Deliberately narrow: every one of these
   names a teaching post outside a hospital. "Nurse educator", "clinical instructor" and
   "perioperative educator" do not match, because they are nursing. */
const ACADEMIC = /(^|\b)(teacher|teaching assistant|lecturer|senior lecturer|professor|faculty|demonstrator|tutor|head of department)(\b|$)/i;
const offenders = rows.filter((j) => ACADEMIC.test(String(j.title ?? '')) && !/nurs/i.test(String(j.title ?? '')));
const sectors = [...new Set(rows.map((j) => String(j.sector ?? '')))].filter(Boolean);

console.log(`jobs-nursing-guard: ${rows.length} posting(s) in the rendered feed, ${offenders.length} not nursing, sectors present: ${sectors.join(', ') || 'none'}`);
if (offenders.length) {
  for (const j of offenders.slice(0, 20)) console.log(`  NOT NURSING: ${j.country} ${j.id} - ${j.title}`);
  console.error(`jobs-nursing-guard: FAILED - ${offenders.length} non-nursing posting(s) reached the rendered feed. The section is nursing only; drop them at the collector, not here.`);
  process.exit(1);
}
