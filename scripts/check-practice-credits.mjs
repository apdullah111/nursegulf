#!/usr/bin/env node
/* The practice credits, checked before the site is built.
   src/credits-practice.json joins each credited practice item to its source page; this fails when
   the join and the bank disagree, when the fixed sentence is changed, or when the word the licence
   ruling forbids comes back. It reads the artefacts, not a record of them.
   usage: check-practice-credits.mjs [--selftest] */
import fs from 'node:fs';
import path from 'node:path';
import { practiceSourcesHtml, PRACTICE_CREDIT_SENTENCE } from '../src/credits-practice.mjs';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';

const SENTENCE = PRACTICE_CREDIT_SENTENCE;
const FORBIDDEN = /Adapted and rewritten|Adapted from/;

export function problemsOf({ credits, bankIds, component, sources, shared, shell }) {
  const out = [];
  const anchors = new Set(credits.pages.map((p) => p.anchor));
  if (anchors.size !== credits.pages.length) out.push('duplicate anchors in the credit pages');
  for (const p of credits.pages) {
    /* A public-domain source has no deed to link, so the deed rule cannot apply to it. What replaces
       the deed is the claim's provenance: the record has to carry a credit_line that names where the
       public-domain claim comes from, and a source_url to the page itself. Every other licence still
       has to link its creativecommons.org deed. Owner's decision, 10 December 2026. */
    const publicDomain = /^public domain$/i.test(String(p.licence || '').trim());
    const required = publicDomain
      ? ['title', 'creator', 'licence', 'source_url', 'credit_line']
      : ['title', 'creator', 'licence', 'licence_url', 'source_url'];
    for (const f of required) if (!String(p[f] || '').trim()) out.push(`${p.anchor}: ${f} is empty`);
    if (publicDomain) {
      const line = String(p.credit_line || '');
      const creator = String(p.creator || '').trim();
      if (creator && line && !line.toLowerCase().includes(creator.toLowerCase())) {
        out.push(`${p.anchor}: the public-domain credit_line does not name the source of the claim (${creator})`);
      }
    } else if (!/^https:\/\/creativecommons\.org\/licenses\//.test(p.licence_url)) {
      out.push(`${p.anchor}: licence_url is not a creativecommons.org deed`);
    }
  }
  const used = new Set();
  for (const [id, at] of Object.entries(credits.by_item)) {
    if (!bankIds.has(id)) out.push(`${id}: credited but not in the practice bank`);
    if (!credits.pages[at]) out.push(`${id}: points at page ${at}, which does not exist`);
    else used.add(at);
  }
  credits.pages.forEach((p, i) => { if (!used.has(i)) out.push(`${p.anchor}: no item points at this page`); });
  for (const id of credits.held_out.items) if (id in credits.by_item) out.push(`${id}: held out of the credit build but credited`);
  /* The sentence lives in src/credits-practice.mjs, which both the React section and the served HTML
     are built from. The component must take it from there rather than keep a second copy, and the
     generated block must actually carry it. */
  if (!String(shared || '').includes(SENTENCE)) out.push('src/credits-practice.mjs does not carry the fixed sentence');
  if (!/from '\.\/credits-practice\.mjs'/.test(String(component || ''))) out.push('practiceCredit.tsx does not take the sentence from src/credits-practice.mjs');
  if (!String(shell || '').includes(SENTENCE)) out.push('the served block does not carry the fixed sentence');
  /* The block is generated from the same records the practice items are joined against, so a page
     with no card in the served HTML is a reader being told nothing about work the site credits. */
  const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  for (const p of credits.pages) {
    if (!String(shell || '').includes(`id="${esc(p.anchor)}"`)) out.push(`${p.anchor}: the served block carries no card for this page`);
    if (!String(shell || '').includes(esc(p.title))) out.push(`${p.anchor}: the served block does not name this page's title`);
  }
  for (const [file, text] of Object.entries(sources)) if (FORBIDDEN.test(text)) out.push(`${file}: carries a forbidden modification sentence`);
  return out;
}

function main() {
  const credits = JSON.parse(fs.readFileSync('src/credits-practice.json', 'utf8'));
  const bankIds = new Set();
  for (const f of fs.readdirSync(BANK_INPUT).filter((n) => /^batch-.*\.json$/.test(n))) {
    const b = JSON.parse(fs.readFileSync(path.join(BANK_INPUT, f), 'utf8'));
    for (const v of Object.values(b)) if (Array.isArray(v)) for (const it of v) if (it && it.id) bankIds.add(it.id);
  }
  const component = fs.readFileSync('src/practiceCredit.tsx', 'utf8');
  const shared = fs.readFileSync('src/credits-practice.mjs', 'utf8');
  const shell = practiceSourcesHtml(credits);
  const sources = {
    'src/credits-practice.json': JSON.stringify(credits),
    'src/practiceCredit.tsx': component,
    'src/Credits.tsx': fs.readFileSync('src/Credits.tsx', 'utf8'),
  };
  const args = { credits, bankIds, component, sources, shared, shell };
  if (process.argv.includes('--selftest')) {
    const bad = [
      ['an id missing from the bank', { ...args, bankIds: new Set() }],
      ['the sentence changed', { ...args, shared: 'x' }],
      ['the component keeping its own copy', { ...args, component: 'no import here' }],
      ['a page with no card in the served block', { ...args, shell: practiceSourcesHtml({ pages: credits.pages.slice(1) }) }],
      ['the forbidden sentence', { ...args, sources: { f: 'Adapted and rewritten for NurseGulf.' } }],
      ['a held-out item credited', { ...args, credits: { ...credits, held_out: { ...credits.held_out, items: [Object.keys(credits.by_item)[0]] } } }],
      /* The public-domain allowance is narrow on purpose: no deed is allowed, but the claim still has
         to say where it comes from. Both planted faults below must be refused. */
      ['a public-domain page with no credit_line', { ...args, credits: { ...credits, pages: credits.pages.map((p, i) => (i === 0 ? { ...p, licence: 'Public domain', licence_url: '', credit_line: '' } : p)) } }],
      ['a public-domain credit_line that names nobody', { ...args, credits: { ...credits, pages: credits.pages.map((p, i) => (i === 0 ? { ...p, licence: 'Public domain', licence_url: '', credit_line: 'Public domain, no source recorded.' } : p)) } }],
      ['a CC BY page with no deed URL', { ...args, credits: { ...credits, pages: credits.pages.map((p, i) => (i === 0 ? { ...p, licence: 'CC BY 4.0', licence_url: '' } : p)) } }],
    ];
    let ok = true;
    for (const [name, a] of bad) { const n = problemsOf(a).length; console.log(`selftest ${name}: ${n ? 'refused' : 'NOT REFUSED'}`); if (!n) ok = false; }
    process.exit(ok && problemsOf(args).length === 0 ? 0 : 1);
  }
  const out = problemsOf(args);
  if (out.length) { console.error('check-practice-credits: FAILED'); out.slice(0, 30).forEach((p) => console.error(' - ' + p)); process.exit(1); }
  console.log(`check-practice-credits: ${credits.pages.length} source pages, ${Object.keys(credits.by_item).length} items credited, ${credits.held_out.items.length} held out, all joined to the bank`);
}
main();
