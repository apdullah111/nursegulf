import fs from 'fs';
import path from 'path';
/**
 * Served-HTML text for the 24 section routes: /learn/<section>/ and /practice/<section>/.
 *
 * These routes are client-rendered, so without this a crawler gets a title, a description and an
 * empty #root. The content is the same three facts the page itself shows, and every one of them comes
 * from data already in the repository: the taxonomy for what the section is and what the blueprint
 * says about it, the bank manifest for how much of the bank tests it. Nothing here is typed by hand,
 * and nothing is added to the sentence beyond those three.
 *
 * Two rules, because publishing 24 sentences at once is the worst possible way to get one wrong:
 *   - a section with no published weight drops the weight clause; it does not get a softer wording
 *     that says the same thing without the number
 *   - a section with no items says so; the count is never quietly left out
 */

const TRACK_LABEL = { gulf: 'SNLE', nclex: 'NCLEX-RN' };

/* The bank itself, read at build time, because the study screen states what a section covers and the
   served HTML said only its weight. Read from public/bank rather than typed: the topics and the item
   mix are what the bank holds today, and they change when the bank does. */
const TYPE_LABEL = {
  mcq: 'multiple choice', sata: 'select-all-that-apply', cloze: 'cloze',
  highlight: 'highlight', matrix: 'matrix', case_study: 'case study', bowtie: 'bowtie',
};
const plural = (n, one, many) => `${Number(n).toLocaleString('en-US')} ${n === 1 ? one : many}`;
const human = (s) => String(s).replace(/_/g, ' ');

let DETAIL = null;
function detail() {
  if (DETAIL) return DETAIL;
  DETAIL = new Map();
  const dir = 'public/bank';
  const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  for (const f of index.files || []) {
    const data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const it of data.items || []) {
      const key = `${it.track || ''}|${it.section || ''}`;
      let e = DETAIL.get(key);
      if (!e) { e = { items: 0, topics: new Map(), types: new Map() }; DETAIL.set(key, e); }
      e.items++;
      if (it.topic) e.topics.set(it.topic, (e.topics.get(it.topic) || 0) + 1);
      if (it.item_type) e.types.set(it.item_type, (e.types.get(it.item_type) || 0) + 1);
    }
  }
  return DETAIL;
}

/** The bank rows behind a route: the route id and every bank section id that resolves to it. */
function sectionDetail(f) {
  let acc = null;
  const keys = (f.bankSections && f.bankSections.length) ? f.bankSections : [f.id];
  for (const key of keys) {
    const d = detail().get(`${f.track}|${key}`);
    if (!d) continue;
    if (!acc) acc = { items: 0, topics: new Map(), types: new Map() };
    acc.items += d.items;
    for (const [k, n] of d.topics) acc.topics.set(k, (acc.topics.get(k) || 0) + n);
    for (const [k, n] of d.types) acc.types.set(k, (acc.types.get(k) || 0) + n);
  }
  return acc;
}

/** The item mix the section is practised on. Zero is said out loud, as everywhere else here. */
function mixClause(f) {
  const d = sectionDetail(f);
  if (!d || !d.items) return '';
  /* The total in this sentence is the one the page already states, and the mix is only written when
     the rows agree with it. A breakdown that adds up to a different number from the count beside it
     is the sort of sentence a reader notices and nobody can explain. */
  if (Number(d.items) !== Number(f.items)) return '';
  const parts = [...d.types.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${TYPE_LABEL[k] || human(k)}`);
  if (!parts.length) return '';
  return esc(`Of those, ${parts.join(', ')}.`);
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const stop = (s) => (/[.!?]$/.test(s) ? s : s + '.');

/** The blueprint clause, or the bare name when the taxonomy carries no weight for the section. */
function blueprint(f) {
  const label = TRACK_LABEL[f.track] || f.track;
  if (f.weight === null || f.weight === undefined) return esc(stop(f.name));
  const range = f.range ? `, published range ${f.range[0]} to ${f.range[1]}` : '';
  return esc(`${f.name} is ${f.weight} per cent of the ${label} exam${range}.`);
}

/** How much of the bank tests the section. Zero is said out loud. */
function coverage(f, screen) {
  if (screen === 'practice') {
    return f.items > 0
      ? esc(`${f.items} items in the bank are ready to practise in this section.`)
      : esc('No items are ready to practise in this section yet.');
  }
  return f.items > 0
    ? esc(`${f.items} items in the bank test it.`)
    : esc('No items in the bank test it yet.');
}

/**
 * The block for one app route, or '' when the route is not a section route. It sits inside #root, so
 * React replaces it on mount and a reader never sees it twice.
 */
export function sectionBlock(rel, facts) {
  const m = /^(learn|practice)\/(.+)$/.exec(String(rel || ''));
  if (!m) return '';
  const screen = m[1];
  const f = (facts || []).find((x) => x.id === m[2]);
  if (!f) return '';
  const blurb = (f.blurb || '').trim();
  /* The study screen also states what the section covers and what the bank holds for it: without
     those two the block was a weight, a blurb and a count, about 60 characters clear of the floor
     and no help to a reader who arrived from a search. Practice keeps the shorter block, because
     its page is a scored run and the item mix is the same list it shows on screen. */
  const body = [blueprint(f), blurb ? esc(stop(blurb)) : '', coverage(f, screen)]
    .concat(screen === 'learn' ? [mixClause(f)] : [])
    .filter(Boolean).join(' ');
  return `<div class="wrap"><h1>${esc(f.name)}</h1><p>${body}</p></div>`;
}

/** The routes this module can write a block for, from the facts it was given. */
export function sectionRoutes(facts) {
  const out = [];
  for (const f of facts || []) {
    for (const screen of ['practice', 'learn']) out.push(`${screen}/${f.id}`);
  }
  return out;
}
