/**
 * Why 140 documents in public/drugs still carry their own <head>.
 *
 * The library was emitted by a generator that wrote a whole document per drug: its own title,
 * description, canonical, og set, icon list and stylesheet link, in 140 separate files. That is the
 * debt this module exists to pay off. Today those documents carry the site header, the site footer
 * and one shared stylesheet (drugs.css), so the section looks like one product, but their heads are
 * still their own and can still drift: a canonical can be edited in one file and not the other 139,
 * an og set can be added to a page and forgotten, and nothing in the build notices.
 *
 * The shell builds every page from a body fragment (public/drugs/fragments/<id>.html) plus a small
 * head JSON beside it, and prerender calls it. As of this pass that is the only way a drug page
 * exists: every head is written here, so the drift the paragraphs above describe can no longer
 * happen. scripts/drugs-page-fix.mjs is gone with it - it rewrote the committed documents in place,
 * and its first fix targeted an inline rule that no longer exists, so it had become a script that
 * reported success while doing nothing.
 *
 * To add a drug: add its record to public/drugs/icu-drugs.json, write the fragment and its head
 * JSON, and the build does the rest. Do not write a document by hand, and do not add a script that
 * rewrites pages in place; that is the pattern this directory spent two days escaping.
 */
/**
 * The shell for the ICU drug library.
 *
 * The library's generator owns the body of a drug page and nothing else: it emits one
 * <main class="ng-drug"> fragment plus a small JSON of head strings. This module owns the document
 * around it - the head, the icon links, the canonical, the og set, the ld+json graph, the site
 * header and the site footer - so there is exactly one owner for each half and no page can end up
 * with two canonicals or none.
 *
 * It runs at build time from scripts/prerender.mjs, after the app has been built, and writes
 * dist/drugs/<id>.html plus one dist/drugs/drugs.css carrying the site tokens and the drug shapes.
 */
import fs from 'node:fs';
import fsx from 'fs';

/* The founder line and the address: the same file the app and the prerender read. */
const SITE_FACTS = JSON.parse(fsx.readFileSync('src/site-facts.json', 'utf8'));
const escHtml = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
import path from 'node:path';

import { SITE_URL } from './site.mjs';

/* The address comes from scripts/site.mjs, the one place it lives, so a drug page cannot
   canonicalise to the other host. Trailing slash stripped because every use below appends
   its own path ('/favicon.ico', '/drugs/', '/#website'). */
export const SITE = SITE_URL.replace(/\/+$/, '');
export const FRAGMENTS = 'public/drugs/fragments';
export const OUT = 'dist/drugs';

/* The site's own icon set, the same five links its pages carry. A drug page without them asks the
   browser for /favicon.ico on every visit and gets a 404. */
const ICONS = [
  `<link rel="icon" href="${SITE}/favicon.ico" sizes="any" />`,
  `<link rel="icon" type="image/png" sizes="16x16" href="${SITE}/favicon-16.png" />`,
  `<link rel="icon" type="image/png" sizes="32x32" href="${SITE}/favicon-32.png" />`,
  `<link rel="icon" type="image/png" sizes="48x48" href="${SITE}/favicon-48.png" />`,
  `<link rel="apple-touch-icon" sizes="180x180" href="${SITE}/apple-touch-icon.png" />`,
].join('\n');

/* The same sections the app's own header carries, in the same order. Static pages cannot mount the
   app, so the bar is emitted here; the tokens and the shapes are the site's own. */
const NAV = [
  ['/', 'Home'],
  ['/pathways/', 'Pathways'],
  ['/interview/', 'Interview'],
  ['/courses/', 'Courses'],
  ['/books/', 'Books'],
  ['/practice/', 'Practice'],
  ['/drugs/', 'Drugs'],
];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* The app's logo mark, inlined. A static page cannot import the icon set the app bundles, and a
   library page whose wordmark is bare text while every app page carries the mark is the first
   thing that reads as a different website. The path is Tabler's heartbeat, the same glyph the app
   uses, drawn in currentColor so the tile's gradient supplies the ink. */
const MARK = '<svg class="logo-ic" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19.5 13.572l-7.5 7.428l-2.896-2.868m-6.117-8.104a5 5 0 0 1 9.013-3.022a5 5 0 1 1 7.5 6.572"/><path d="M3 13h2l2 3l2-6l1 3h3"/></svg>';

/* The app's backdrop, as markup. It is the same three teal washes, dot field and veil the app
   paints behind every route, emitted here because a static document cannot mount the shell that
   normally owns them. Nothing in it is content: it is aria-hidden and pointer-events:none. */
const BACKDROP = '<div class="bg" aria-hidden="true">'
  + '<span class="aurora a1"></span><span class="aurora a2"></span><span class="aurora a3"></span>'
  + '<span class="grid"></span><span class="veil"></span></div>';

export function header(current) {
  /* Every page under /drugs/ is the Drugs section, not just its index: a drug page marked as no
     section at all is a page the bar cannot answer for. */
  const inSection = (href) => href === current || (href === '/drugs/' && String(current || '').startsWith('/drugs/'));
  const links = NAV.map(([href, label]) => {
    const here = inSection(href) ? ' aria-current="page"' : '';
    return `<a href="..${href}"${here}>${esc(label)}</a>`;
  }).join('');
  return `<header class="top"><div class="top-in">`
    + `<a class="logo" href="../" aria-label="NurseGulf home"><span class="logo-mark">${MARK}</span><span class="logo-word">NurseGulf</span></a>`
    + `<nav class="nav-d" aria-label="Main">${links}</nav>`
    + `</div></header>`;
}

export function footer() {
  return `<footer class="foot"><div class="foot-in">`
    + `<p class="foot-line">Nursing exam practice for the Gulf and NCLEX tracks. Progress is kept on this device, and in your account when you are signed in.</p>`
    + `<p class="foot-founder">${escHtml(SITE_FACTS.founder)}</p>`
    + `<p class="foot-links"><a href="../privacy">Privacy</a> <a href="../credits/">Credits</a></p>`
    + `</div></footer>`;
}

export function head({ title, description, canonicalPath, breadcrumb = [], about = null }) {
  const url = SITE + canonicalPath;
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: breadcrumb.map((name, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name,
          item: i === 0 ? SITE + '/' : i === 1 ? SITE + '/drugs/' : url,
        })),
      },
      {
        '@type': 'WebPage',
        '@id': url + '#page',
        url,
        name: title,
        description,
        isPartOf: { '@id': SITE + '/#website' },
        inLanguage: 'en',
        ...(about ? { about } : {}),
      },
    ],
  };
  return `<meta charset="utf-8" />`
    + `<meta name="viewport" content="width=device-width,initial-scale=1" />`
    + `<title>${esc(title)}</title>`
    + `<meta name="description" content="${esc(description)}" />`
    + `<link rel="canonical" href="${url}" />`
    + `<meta property="og:type" content="article" />`
    + `<meta property="og:site_name" content="NurseGulf" />`
    + `<meta property="og:title" content="${esc(title)}" />`
    + `<meta property="og:description" content="${esc(description)}" />`
    + `<meta property="og:url" content="${url}" />`
    + `<meta property="og:image" content="${SITE}/og-image-1200x630.jpg" />`
    + `\n${ICONS}\n`
    + `<link rel="stylesheet" href="drugs.css" />`
    + `<script type="application/ld+json">${JSON.stringify(graph)}</script>`;
}

/* One guideline block, one citation - and not one word moved.
 *
 * The generator writes a guideline as <p class="guideline"> with the society and year first, and
 * the document behind it in a following <p class="basis">. Read in that order a reader meets a
 * society before the document it came from, so the two want to be presented the other way round.
 * That is presentation, so it lives in the stylesheet: the pair is wrapped in one block here and
 * the basis is ordered above the statement with flex order. Nothing is merged and nothing is
 * dropped - an earlier version folded the two paragraphs into one and deleted the society name
 * wherever the document line repeated it, which read as tidying and behaved as data loss. A drug
 * page's text is the generator's text, and the only thing this function adds is a wrapper.
 */
const GUIDELINE = /<p class="guideline">([\s\S]*?)<\/p>(\s*)<p class="basis">([\s\S]*?)<\/p>/g;

export function foldGuidelineCitations(html) {
  return html.replace(GUIDELINE, (whole, statement, gap, basis) =>
    `<div class="gl"><p class="guideline">${statement}</p>${gap}<p class="basis">${basis}</p></div>`);
}

export function document({ body, headData }) {
  return `<!doctype html><html lang="en"><head>${head(headData)}</head><body>`
    + BACKDROP
    + header(headData.canonicalPath)
    + body
    + footer()
    + `</body></html>`;
}

/** Every fragment rendered into a full document, and the one stylesheet they share. */
export function build({ root = '.', css }) {
  const dir = path.join(root, FRAGMENTS);
  if (!fs.existsSync(dir)) return { pages: 0, missing: true };
  const ids = fs.readdirSync(dir).filter((f) => f.endsWith('.html')).map((f) => f.replace(/\.html$/, '')).sort();
  /* No fragments is not a broken build: the shell and the library ship as separate patches, so the
     first deploy of the shell lands before any page exists to put in it. Say so and emit nothing;
     the coverage and link checks then see exactly the site that is there. A fragment that exists and
     is malformed still throws below, which is the case worth failing on. */
  if (!ids.length) { console.log('drug-shell: no fragments yet - nothing to assemble'); return { pages: 0 }; }
  const out = path.join(root, OUT);
  fs.mkdirSync(out, { recursive: true });
  let pages = 0;
  const problems = [];
  for (const id of ids) {
    const body = foldGuidelineCitations(fs.readFileSync(path.join(dir, id + '.html'), 'utf8').trim());
    if (!body.startsWith('<main class="ng-drug"')) problems.push(`${id}: fragment is not one main.ng-drug`);
    const jf = path.join(dir, id + '.json');
    if (!fs.existsSync(jf)) { problems.push(`${id}: no head JSON beside the fragment`); continue; }
    const headData = JSON.parse(fs.readFileSync(jf, 'utf8'));
    for (const k of ['title', 'description', 'canonicalPath']) {
      if (!headData[k]) problems.push(`${id}: head JSON has no ${k}`);
    }
    fs.writeFileSync(path.join(out, id + '.html'), document({ body, headData }));
    pages += 1;
  }
  if (problems.length) throw new Error('drug-shell: ' + problems.slice(0, 8).join('; '));
  fs.writeFileSync(path.join(out, 'drugs.css'), css);
  /* The fragments are source, not pages: they must not be published beside the documents. */
  const stray = path.join(out, 'fragments');
  if (fs.existsSync(stray)) fs.rmSync(stray, { recursive: true, force: true });
  return { pages, ids };
}


/* ------------------------------------------------------------------- index
 *
 * The section's front door, in the same shell as every page behind it. It is built from
 * icu-drugs.json rather than written by hand, so a card cannot claim anything the record does not
 * hold: every field on a card is a field on the drug. The pill carries the record's own tier in a
 * word that means something - full record, dose only, rate only - and the record's tier_note is the
 * line under it, so a reader is never asked to interpret an adjective we invented.
 */
const PILL = { deep: 'Full record', thin: 'Dose only', rate: 'Rate only' };

const num = (n) => String(n).replace(/\.0+$/, '');
const doseText = (b, unit) => {
  if (!b || b.lo == null) return '';
  const lo = num(b.lo);
  const hi = b.hi == null ? lo : num(b.hi);
  return (hi === lo ? lo : lo + '\u2013' + hi) + ' ' + (unit || '');
};
/* One sentence, cut at a word boundary: a card is a glance, and a glance cannot carry a paragraph. */
const clip = (s, max) => {
  if (!s) return '';
  const t = String(s).replace(/\s+/g, ' ').trim();
  const m = t.match(/^(.{20,}?[.?!])(\s|$)/);
  let out = m ? m[1] : t;
  /* cut at a word boundary: "nothi..." reads as a bug, "nothing..." reads as a card that is
     shorter than the sentence it came from */
  if (out.length > max) out = out.slice(0, max).replace(/[\s,;:.\u2013-]+$/, '').replace(/\s+\S*$/, '') + '\u2026';
  return out;
};
/* A dose ceiling cut mid-token reads as a smaller ceiling than it is. Cut at a clause instead, and
   let the card's own line clamp do the rest if one clause is still long. */
const firstClause = (s) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  const m = t.match(/^(.+?[.;])(\s|$)/);
  return (m ? m[1] : t).replace(/[.;]$/, '');
};

function card(r) {
  const pill = PILL[r.tier] || PILL.deep;
  const rows = [];
  const start = doseText(r.start, r.unit);
  if (start) rows.push(['Start', start]);
  if (r.route) rows.push(['Route', r.route]);
  if (r.rateCeiling && r.rateCeiling.text) rows.push(['Ceiling', firstClause(r.rateCeiling.text)]);
  const harm = r.keyHarm && r.keyHarm.text ? firstClause(r.keyHarm.text) : '';
  const note = r.tier !== 'deep' && r.meta && r.meta.tier_note ? String(r.meta.tier_note).replace(/\s+/g, ' ').trim() : '';
  const n = (r.sources || []).length;
  return `<a class="dcard" href="${esc(r.id)}.html">`
    + `<span class="dcard-top"><h3>${esc(r.name)}</h3><span class="dpill ${esc(r.tier)}">${esc(pill)}</span></span>`
    + (r.inn ? `<span class="dcard-inn">${esc(r.inn)}</span>` : '')
    + (r.klass ? `<span class="dcard-klass">${esc(r.klass)}</span>` : '')
    + (note ? `<span class="dcard-note">${esc(note)}</span>` : '')
    + `<span class="dcard-f">`
    + rows.map(([k, v]) => `<span class="frow"><span class="fk">${esc(k)}</span><span class="fv">${esc(v)}</span></span>`).join('')
    + `</span>`
    + (harm ? `<span class="dcard-harm"><span class="hlabel">Harm to watch</span><span class="htext">${esc(harm)}</span></span>` : '')
    + `<span class="dcard-foot"><span>${n} cited source${n === 1 ? '' : 's'}</span><span class="dcard-go">Open</span></span>`
    + `</a>`;
}

/** The library's front door, built from the library's own data. */
export function buildIndex({ root = '.', css }) {
  const file = path.join(root, 'public/drugs/icu-drugs.json');
  if (!fs.existsSync(file)) return { cards: 0, missing: true };
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const recs = data.drugs || [];
  const groups = new Map();
  for (const r of recs) {
    const g = r.group || { id: '?', name: 'Other', order: 99 };
    if (!groups.has(g.id)) groups.set(g.id, { id: g.id, name: g.name, order: g.order || 0, items: [] });
    groups.get(g.id).items.push(r);
  }
  const ordered = [...groups.values()].sort((a, b) => a.order - b.order);
  const title = 'ICU drug library: doses, rate ceilings and monitoring \u00b7 NurseGulf';
  const description = `${recs.length} adult ICU drugs, each with the labelled starting dose, the ceiling on how fast it may go in, and the harm that follows a wrong rate. Every dose traced to the section of the label it came from.`;
  const jump = ordered.map((g) => `<a href="#group-${esc(g.id.toLowerCase())}">${esc(g.name)}<b>${g.items.length}</b></a>`).join('');
  /* Fragments that are not a drug record: the comparison page is one. They get a section of their
     own rather than a card among the drugs, and they are found from the directory so a new one
     appears without anyone remembering to add it here. A page nothing links to is a page a visitor
     cannot reach, which is the defect this whole section started with. */
  const known = new Set(recs.map((r) => r.id));
  const fragDir = path.join(root, FRAGMENTS);
  const extras = fs.existsSync(fragDir)
    ? fs.readdirSync(fragDir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5))
        .filter((id) => !known.has(id)).sort().map((id) => {
          let h = {};
          try { h = JSON.parse(fs.readFileSync(path.join(fragDir, id + '.json'), 'utf8')); } catch { h = {}; }
          const label = (h.breadcrumb && h.breadcrumb[h.breadcrumb.length - 1]) || id;
          return `<a class="dcard" href="${esc(id)}.html"><span class="dcard-top"><h3>${esc(label)}</h3>`
            + `<span class="dpill">Reference</span></span>`
            + (h.description ? `<span class="dcard-klass">${esc(clip(h.description, 150))}</span>` : '')
            + `<span class="dcard-foot"><span>Read</span><span class="dcard-go">Open</span></span></a>`;
        })
    : [];
  const body = `<main class="ng-idx">`
    + `<div class="idx-hero">`
    + `<p class="idx-eyebrow"><span class="dot"></span>${recs.length} records \u00b7 every dose cited</p>`
    + `<h1>ICU <em>drug library</em></h1>`
    + `<p class="idx-lede">${recs.length} drugs, each with the labelled starting dose, the ceiling on how fast it may go in, and the harm that follows a wrong rate. Every dose is traced to the section of the label it came from.</p>`
    + `<p class="idx-scope">Adult ICU \u00b7 the same records drive <a href="../sim/">the ICU simulator</a> \u00b7 educational use only</p>`
    + `</div>`
    + `<ul class="dkey">`
    + `<li><span class="dpill deep">Full record</span>Dose, kinetics, mechanism, monitoring and the labelled ceiling.</li>`
    + `<li><span class="dpill thin">Dose only</span>The labelled dose, what changes as it goes up or down, and the warnings that matter at the bedside.</li>`
    + `<li><span class="dpill rate">Rate only</span>The labelled dose, the ceiling on the rate, and what to watch while it goes in.</li>`
    + `</ul>`
    + `<nav class="idx-jump" aria-label="Drug groups">${jump}</nav>`
    + (extras.length ? `<section class="idx-group"><h2><span class="gid">More</span>Reference<span class="gcount">${extras.length}</span></h2><div class="idx-grid">${extras.join('')}</div></section>` : '')
    + ordered.map((g) => `<section class="idx-group" id="group-${esc(g.id.toLowerCase())}">`
        + `<h2><span class="gid">Group ${esc(g.id)}</span>${esc(g.name)}<span class="gcount">${g.items.length}</span></h2>`
        + `<div class="idx-grid">${g.items.map(card).join('')}</div>`
        + `</section>`).join('')
    + `</main>`;
  const html = document({
    body,
    headData: { title, description, canonicalPath: '/drugs/', breadcrumb: ['Home', 'ICU drug library'] },
  });
  const out = path.join(root, OUT);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'index.html'), html);
  if (css) fs.writeFileSync(path.join(out, 'drugs.css'), css);
  return { cards: recs.length, groups: ordered.length };
}
