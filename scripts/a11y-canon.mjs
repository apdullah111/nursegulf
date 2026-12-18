#!/usr/bin/env node
/**
 * a11y-canon.mjs - the canonical form of an a11y record, so two runs can be compared on their FACTS.
 *
 * WHY THIS FILE EXISTS. The sweep commits only when its numbers moved. Comparing the files byte for byte
 * committed on the run's timestamp; stripping the timestamp committed on the order a report listed pages
 * in; and after both were fixed it still committed on worstPages, a top-N list in which every member
 * scores 0, so membership is decided by the order the sweep visited them. Each of those was found by
 * being shown it, one live run at a time. This file is the enumeration instead: every field is
 * classified once, here, and the next field is added to a list rather than discovered in production.
 *
 * FACT - a reader would act on it, and two runs that disagree mean something:
 *   findings.json    base, viewport, count, nodes[], unrevealed.count, unrevealed.elements[],
 *                    unrevealed.pages[]
 *   summary*.json    pages[] (per page: url, title, lang, h1Count, status, score, counts, rules),
 *                    pagesAudited, pagesFailed, failed[], pageFacts{} (badLang, missingLang,
 *                    missingTitle, multiH1, noH1, noMain), byImpact{}, rules[]
 * RENDERING - derived from facts in a way that can reorder, truncate or restate them:
 *   generated        the run's own timestamp
 *   worstPages       a top-N list; with tied scores its membership is iteration order
 *   note             prose that restates unrevealed.count
 *   the two markdown reports, entirely - a report is a rendering of the JSON, and the JSON decides
 *
 * THE RULE THAT CATCHES THE REST, and the reason worstPages was not a fact: any list with a tie-break is
 * a rendering. A top-N list of tied zeros has no fact in it at all.
 *
 * Usage:
 *   node scripts/a11y-canon.mjs <file>        print the canonical JSON
 *   node scripts/a11y-canon.mjs --self-test   assert the canon still sees the changes that matter
 */
import fs from 'node:fs';

/** Keys that are renderings of facts. Everything not named here is a fact. */
export const RENDERINGS = new Set(['generated', 'worstPages', 'note']);

export function canon(v) {
  if (Array.isArray(v)) return v.map(canon).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v).sort()) {
      if (RENDERINGS.has(k)) continue;
      o[k] = canon(v[k]);
    }
    return o;
  }
  return v;
}

const selfTest = () => {
  const base = {
    pagesAudited: 2,
    pagesFailed: 0,
    pages: [
      { url: 'https://example/a', title: 'A', lang: 'en', h1Count: 1, status: 200, score: 0, counts: {}, rules: [] },
      { url: 'https://example/b', title: 'B', lang: 'en', h1Count: 1, status: 200, score: 0, counts: {}, rules: [] },
    ],
    pageFacts: { noH1: [], noMain: [] },
    byImpact: { serious: { nodes: 0, pages: 0, violations: 0 } },
    rules: [],
    failed: [],
    worstPages: [{ url: 'https://example/a' }],
    generated: '2026-12-18T00:00:00.000Z',
  };
  const pageSet = JSON.parse(JSON.stringify(base));
  pageSet.pages = [pageSet.pages[0]]; // one page disappears; every count stays plausible
  pageSet.pagesAudited = 1;
  const fact = JSON.parse(JSON.stringify(base));
  fact.pages[1].status = 500; // one fact moves
  const rendering = JSON.parse(JSON.stringify(base));
  rendering.generated = '2026-12-19T00:00:00.000Z';
  rendering.worstPages = [{ url: 'https://example/b' }];
  rendering.note = 'a different sentence';

  const c = (x) => JSON.stringify(canon(x));
  const failures = [];
  if (c(base) !== c(rendering)) failures.push('a rendering-only difference changed the canon');
  if (c(base) === c(pageSet)) failures.push('a page disappearing did NOT change the canon');
  if (c(base) === c(fact)) failures.push('a changed page fact did NOT change the canon');
  for (const f of failures) console.error('a11y-canon: CONTROL FAILED - ' + f);
  if (failures.length) {
    console.error('a11y-canon: the canon no longer measures what the gate needs; refusing to decide.');
    process.exit(1);
  }
  console.log('a11y-canon: self-test ok - renderings ignored, a page set change seen, a fact change seen');
};

const arg = process.argv[2];
if (!arg) {
  console.error('usage: a11y-canon.mjs <file> | --self-test');
  process.exit(2);
}
if (arg === '--self-test') {
  selfTest();
  process.exit(0);
}
try {
  process.stdout.write(JSON.stringify(canon(JSON.parse(fs.readFileSync(arg, 'utf8')))));
} catch (e) {
  process.stdout.write('UNPARSABLE:' + arg);
  process.exit(1);
}
