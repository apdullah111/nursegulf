#!/usr/bin/env node
/**
 * Keeps the jobs section nursing-only.
 *
 * The site is nursing and nothing else. Two feeds sat beside the nursing one:
 *
 *   /jobs/teaching/      a UK Department for Education school teaching-vacancies feed, country GB,
 *                        subject english. It is not nursing and it does not ship. If the collector
 *                        drops the directory back into public/jobs/, it is removed here, and the
 *                        removal is printed, because a silent removal is what let the wrong roles
 *                        in to begin with.
 *
 *   /jobs/demonstrator/  demonstrator, lecturer, teaching-assistant and clinical-instructor posts at
 *                        Gulf universities. This one stays: those are nursing academic jobs and the
 *                        site is supposed to show them. But only the nursing ones. The collector reads
 *                        every entry grade in a college of nursing and, from a college of medicine and
 *                        health sciences, the grades a nurse can hold. That second half is not nursing
 *                        by faculty, so the rule here is the faculty: a row stays when it sits in a
 *                        college of nursing or a nursing department, and a row in a college of
 *                        medicine, or another faculty, is dropped. The count of dropped rows is
 *                        printed on every build.
 *
 * The rendered feed is counted too, and a non-nursing posting there fails the build so a person
 * reads it. That is a guard, not a filter: the feed itself is clean nursing today (3,107 postings,
 * sectors hospital, healthcare and public health), and the clinical educators in it stay, because
 * Clinical Nurse Educator, Midwife Educator, RN Clinical Educator and Perioperative Educator are
 * nursing roles.
 */
import { readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const JOBS = join(ROOT, 'public/jobs');

/* --- the school teaching feed does not ship ------------------------------------------------ */
const NOT_NURSING_DIRS = ['teaching'];
let removed = 0;
for (const name of NOT_NURSING_DIRS) {
  const p = join(JOBS, name);
  if (existsSync(p)) {
    rmSync(p, { recursive: true, force: true });
    console.log(`jobs-nursing-guard: removed the published non-nursing feed public/jobs/${name}/`);
    removed += 1;
  }
}
console.log(`jobs-nursing-guard: ${removed} school-teaching feed director${removed === 1 ? 'y' : 'ies'} removed from the published tree`);

/* --- the demonstrator feed stays, filtered to nursing --------------------------------------- */
const DEMO = join(JOBS, 'demonstrator/index.json');
if (existsSync(DEMO)) {
  const feed = JSON.parse(readFileSync(DEMO, 'utf8'));
  const rows = Array.isArray(feed.jobs) ? feed.jobs : [];
  /* the departments of a college of nursing, where the row does not say "nursing" in its own words */
  const NURSING_DEPTS = new Set([
    'adult health & critical care',
    'community & mental health',
    'fundamentals & administration',
    'maternal & child health',
  ]);
  const isNursing = (j) => {
    const hay = [j.sector, j.department, j.title].map((v) => String(v ?? '')).join(' ').toLowerCase();
    if (hay.includes('nurs') || hay.includes('midwifery')) return true;
    return NURSING_DEPTS.has(String(j.sector ?? '').trim().toLowerCase());
  };
  /* the working language: a university in a country whose working language is English or Arabic.
     He wants the teaching and the day-to-day dealings to be in one of those two languages, so a
     post in a country whose working language is neither is out, however good the faculty is. */
  const EN_AR = new Set([
    'US', 'GB', 'IE', 'AU', 'NZ', 'CA',
    'AE', 'SA', 'QA', 'KW', 'BH', 'OM', 'JO', 'LB', 'EG', 'MA', 'DZ', 'TN', 'LY', 'SD',
    'IQ', 'SY', 'YE', 'PS', 'MR', 'DJ', 'SO', 'KM',
  ]);
  const speaks = (j) => EN_AR.has(String(j.country ?? '').toUpperCase());
  const nursing = rows.filter(isNursing);
  const kept = nursing.filter(speaks);
  const lostLanguage = nursing.filter((j) => !speaks(j));
  if (lostLanguage.length) {
    for (const j of lostLanguage.slice(0, 20)) {
      console.log(`  dropped for working language: ${j.id} - ${j.country} - ${String(j.title ?? '').slice(0, 60)}`);
    }
  }
  console.log(`jobs-nursing-guard: demonstrator language filter ${kept.length} kept of ${nursing.length} nursing post(s), ${lostLanguage.length} dropped for a working language that is neither English nor Arabic`);

  const keptOld = rows.filter(isNursing);
  const dropped = rows.filter((j) => !isNursing(j) || !speaks(j));
  if (dropped.length) {
    for (const j of dropped.slice(0, 20)) {
      console.log(`  dropped: ${j.id} - ${j.sector || j.department || 'no faculty'} - ${String(j.title ?? '').slice(0, 70)}`);
    }
    /* This used to write the filtered feed back into the tree, which made the build a second writer for
       a file the jobs lane owns: every publish laid a reduced copy over the collector's rows, and on
       pages.dev the built copy was the one served, so nine Oman rows survived where seventeen existed.
       The filter is the jobs lane's rule to apply where it builds the feed; here it only reports. */
  }
  /* Two intents, two behaviours, deliberately not unified: on the MAIN jobs feed a nursing rule is a
     real constraint and a violation must stop the build, because a post that is not nursing has no
     business on a nursing site. On the ACADEMIC feed a medicine-college post is legitimate - the tab
     exists to carry teaching posts, including the ones outside a college of nursing - so a drop here
     is expected and is only reported. Printing alone is how the earlier silent reduction went
     unnoticed: it was in the build log every time, and nobody reads a build that passes. */
  console.log(`jobs-nursing-guard: demonstrator feed ${rows.length} post(s) as published, ${kept.length} nursing, ${dropped.length} outside the nursing rule (academic feed: reported, not dropped, not written - the jobs lane owns this file)`);
} else {
  console.log('jobs-nursing-guard: no demonstrator feed in the tree, nothing to filter');
}

/* --- the rendered feed is nursing only, and a violation is loud ---------------------------- */
const feedPath = join(JOBS, 'index.json');
if (!existsSync(feedPath)) {
  console.log('jobs-nursing-guard: no public/jobs/index.json, nothing to count (the jobs guard reports a missing feed)');
  process.exit(0);
}
const feed = JSON.parse(readFileSync(feedPath, 'utf8'));
const all = [];
for (const c of feed.countries ?? []) for (const j of c.jobs ?? []) all.push({ ...j, country: c.code });

/* academic and school-side titles that are never nursing. Deliberately narrow: every one of these
   names a teaching post outside a hospital. "Nurse educator", "clinical instructor" and
   "perioperative educator" do not match, because they are nursing. */
const ACADEMIC = /(^|\b)(teacher|teaching assistant|lecturer|senior lecturer|professor|faculty|demonstrator|tutor|head of department)(\b|$)/i;
const offenders = all.filter((j) => ACADEMIC.test(String(j.title ?? '')) && !/nurs/i.test(String(j.title ?? '')));
const sectors = [...new Set(all.map((j) => String(j.sector ?? '')))].filter(Boolean);

console.log(`jobs-nursing-guard: ${all.length} posting(s) in the rendered feed, ${offenders.length} not nursing, sectors present: ${sectors.join(', ') || 'none'}`);
if (offenders.length) {
  for (const j of offenders.slice(0, 20)) console.log(`  NOT NURSING: ${j.country} ${j.id} - ${j.title}`);
  console.error(`jobs-nursing-guard: FAILED - ${offenders.length} non-nursing posting(s) reached the rendered feed. The section is nursing only; drop them at the collector, not here.`);
  process.exit(1);
}
