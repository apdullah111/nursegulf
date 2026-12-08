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
import path from 'node:path';

export const SITE = 'https://apdullah111.github.io/nursegulf';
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

export function header(current) {
  const links = NAV.map(([href, label]) => {
    const here = href === current ? ' aria-current="page"' : '';
    return `<a href="..${href}"${here}>${esc(label)}</a>`;
  }).join('');
  return `<header class="top"><div class="top-in">`
    + `<a class="wordmark" href="../">NurseGulf</a>`
    + `<nav class="nav-d" aria-label="Main">${links}</nav>`
    + `</div></header>`;
}

export function footer() {
  return `<footer class="foot"><div class="foot-in">`
    + `<p class="foot-line">Nursing exam practice for the Gulf and NCLEX tracks. Progress stays on this device.</p>`
    + `<p class="foot-founder">Abdullah Hassan — Founder &amp; CEO, NurseGulf</p>`
    + `<p class="foot-links"><a href="../privacy.html">Privacy</a> <a href="../credits/">Credits</a></p>`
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

/* One guideline block, one citation.
 *
 * The generator writes a guideline as <p class="guideline"> with the society and year first, and
 * puts the document behind it in a following <p class="basis">. Read as two paragraphs, the society
 * and year a reader meets first belong to a document that is only named in the line below, so the
 * reader has to infer the link. Folded here, at render time, every block on every page reads the
 * same way: the document, then the society and year where the document does not already name them,
 * then the retrieval date, then the statement the citation supports. A block with no document line
 * is left exactly as the generator wrote it.
 */
const GUIDELINE = /<p class="guideline">([\s\S]*?)<\/p>(\s*)<p class="basis">([\s\S]*?)<\/p>/g;

export function foldGuidelineCitations(html) {
  return html.replace(GUIDELINE, (whole, statement, gap, basisText) => {
    const soc = (statement.match(/^\s*<strong>([\s\S]*?)<\/strong>/) || [null, ''])[1].trim();
    const rest = (soc ? statement.replace(/^\s*<strong>[\s\S]*?<\/strong>/, '') : statement).trim();
    const basis = basisText.trim().replace(/\.\s*$/, '');
    const ret = (basis.match(/(Retrieved\s+\S+)\s*$/i) || [null, ''])[1];
    const doc = (ret ? basis.slice(0, basis.length - ret.length) : basis).trim().replace(/[.,]\s*$/, '');
    if (!doc) return whole;
    const socName = soc.replace(/,?\s*\d{4}\s*\.?$/, '').replace(/[.,]\s*$/, '').trim();
    const socYear = (soc.match(/\b(1[89]\d{2}|20\d{2})\b/) || [null, ''])[1];
    const namesSoc = socName && doc.toLowerCase().includes(socName.toLowerCase());
    const namesYear = socYear && doc.includes(socYear);
    const cite = [doc + '.', namesSoc ? '' : soc, ret ? `<span class="gret">${ret}.</span>` : ''].filter(Boolean).join(' ');
    return `<div class="guideline"><p class="gcite">${cite}</p><p class="gstat">${rest}</p></div>`;
  });
}

export function document({ body, headData }) {
  return `<!doctype html><html lang="en"><head>${head(headData)}</head><body>`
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
