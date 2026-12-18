#!/usr/bin/env node
/* Every card on the home page either navigates or is intentionally gated, and the answer is written down.
 *
 * WHY THIS EXISTS: the account gate is a capture-phase click listener over the whole document that decides with
 * two selector lists. That means a NEW card inherits the registration wall by default and nothing tells anyone -
 * which is exactly what happened to Jobs and Scholarships, two public, crawlable, sitemap-listed pages that
 * opened "Create your account" when a student tapped the card for them. A list that decides behaviour fails
 * silently in the permissive direction; this test makes the list explicit and fails when reality disagrees.
 *
 * The contract: a card marked [data-browse] navigates, because the gate honours that attribute. A card without it
 * is gated, and it must be named below as a card that is MEANT to ask. A card that is neither - a new one, or one
 * whose intent changed - fails, and the fix is to decide which it is rather than to add a name quietly.
 *
 * Usage: node scripts/check-home-cards.mjs [--dir dist]
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
/* REPORT-ONLY MODE, because a gate that can take the site down has to prove itself first. Run with --report-only
   against a tree you know is good: it prints exactly what it would have refused on and exits 0, so the gate can be
   watched before it is given the power to stop a publish. A gate that has never been seen passing is as dangerous as
   one that has never been seen failing. */
const reportOnly = process.argv.includes('--report-only');
const dirIdx = args.indexOf('--dir');
const dir = dirIdx >= 0 && args[dirIdx + 1] ? args[dirIdx + 1] : 'dist';
const file = join(dir, 'index.html');
if (!existsSync(file)) {
  console.error(`check-home-cards: no index.html in ${dir}`);
  process.exit(2);
}

/* LABELS ARE COMPARED NORMALISED, because a heading is written by a designer and this list is written by an engineer:
   the scholarships card's heading carries a typographic apostrophe, and a test keyed on plain text fails on it while
   the page is perfectly correct. Normalising folds the punctuation that changes without meaning - curly to straight
   quotes, the dashes, the non-breaking space, collapsed whitespace - so the list can be typed on a normal keyboard and
   still match the page. If a heading's WORDS change, the list has to change too, which is the point: it is a decision,
   not a spelling. */
const norm = (t) => t
  .replace(/[\u2018\u2019\u02bc]/g, "'")
  .replace(/[\u201c\u201d]/g, '"')
  .replace(/[\u2010-\u2015]/g, '-')
  .replace(/\u00a0/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .toLowerCase();

/* The cards that are MEANT to ask for an account, named by the label the card carries. Adding a card to the home
   page means adding it here with a reason, or marking it [data-browse]; silence is no longer an option. */
const GATED_ON_PURPOSE = new Set([
  'Adult nursing',
  'Maternal-child nursing',
  'Nursing fundamentals',
  'Management and leadership',
].map(norm));

/* The cards that must navigate. If one of these loses its [data-browse] it silently becomes a door again. */
const MUST_NAVIGATE = new Set(['Nursing vacancies by country', "Scholarships and master's programmes"].map(norm));

const html = readFileSync(file, 'utf8');
/* Each card is an element carrying class="topic". Its label is the text of its .tag span; its treatment is
   whether the element carries data-browse. */
const cards = [];
const re = /<(button|div)\b([^>]*\bclass="topic"[^>]*)>([\s\S]*?)<\/\1>/g;
let m;
while ((m = re.exec(html))) {
  const attrs = m[2];
  const body = m[3];
  /* The label is the card's heading, not its tag: the tag on a section card is a count ("614 items"), and a list
     keyed by counts would break every time the bank changed size. */
  const h3 = /<h3[^>]*>([\s\S]*?)<\/h3>/.exec(body);
  const label = h3 ? norm(h3[1].replace(/<[^>]+>/g, ' ')) : '';
  cards.push({ label, browse: /\bdata-browse\b/.test(attrs) });
}

if (!cards.length) {
  console.error('check-home-cards: no cards found in the home page - the selector is stale, which is a failure, not a pass');
  process.exit(2);
}

const problems = [];
for (const c of cards) {
  if (c.browse) {
    if (!MUST_NAVIGATE.has(c.label) && !GATED_ON_PURPOSE.has(c.label)) {
      problems.push(`${c.label}: marked data-browse but is not on the navigate list - decide and record it`);
    }
    continue;
  }
  if (MUST_NAVIGATE.has(c.label)) problems.push(`${c.label}: must navigate, and it is not marked data-browse`);
  else if (!GATED_ON_PURPOSE.has(c.label)) problems.push(`${c.label}: neither marked data-browse nor named as gated on purpose`);
}
for (const want of MUST_NAVIGATE) {
  if (!cards.some((c) => c.label === want)) problems.push(`${want}: expected on the home page and not found`);
}

console.log(`check-home-cards: ${cards.length} cards - ${cards.filter((c) => c.browse).length} navigate, ${cards.filter((c) => !c.browse).length} gated`);
for (const c of cards) console.log(`  ${c.browse ? 'NAVIGATES' : 'GATED    '}  ${c.label}`);
if (problems.length) {
  for (const p of problems) console.error(`  FAIL ${p}`);
  console.error(`check-home-cards: ${problems.length} problem(s)${reportOnly ? ' (report-only, not refusing)' : ''}`);
  process.exit(reportOnly ? 0 : 1);
}
console.log('check-home-cards: every card navigates or is gated on purpose');
