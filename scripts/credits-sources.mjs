/**
 * One reader for the documents the interview pages state a fact from.
 *
 * The credits page renders these rows in React, and scripts/prerender.mjs renders the same rows into
 * the served HTML so a crawler or a reader without JavaScript gets them. Two copies of this rule
 * would drift the moment one of them changed, and the drift would be invisible until somebody
 * compared the page with the HTML, so the rule lives here once and both sides import it.
 *
 * Where a source sits in the bank depends on the kind of set it is: a card item carries its source
 * on the item, a reported question carries it on the question, and a hiring or notes block carries
 * its own. A set can be half sourced, which is why an entry with no label is skipped rather than
 * rendered as an empty row.
 */
const TERMS = /(cc\s*by|cc0|public domain|open government licen[cs]e|licen[cs]e|copyright|\u00a9|all rights|reuse|prohibit|duplication|terms unresolved|public information|no copyright restriction)/i;

export function licenceOf(label) {
  for (const g of label.match(/\(([^()]*)\)/g) || []) if (TERMS.test(g)) return g.slice(1, -1);
  const loose = label.match(/(duplication or distribution prohibited|no reproduction|no reuse terms stated|terms not stated|all rights (?:owned and )?reserved|cc\s*by[^,;)]*|cc0|public domain)/i);
  return loose ? loose[0] : 'terms not recorded';
}

export function citedDocuments(bank) {
  const map = new Map();
  const add = (s, setName) => {
    if (!s || typeof s.label !== 'string' || !s.label.trim()) return;
    const key = `${s.url || ''}|${s.label}`;
    const row = map.get(key) || { label: s.label, url: typeof s.url === 'string' ? s.url : '', licence: licenceOf(s.label), sets: [] };
    if (!row.sets.includes(setName)) row.sets.push(setName);
    map.set(key, row);
  };
  for (const c of (bank && bank.collections) || []) {
    const setName = String(c.name || c.id);
    for (const it of c.items || []) add(it.source, setName);
    if (c.hiring) add(c.hiring.source, setName);
    for (const n of c.notes || []) add(n && n.source, setName);
    /* A collection grouped by country (the licensing set is) names the country a document stands
       behind, because "Licensing by country" is the same answer for eleven different regulators and
       a reader checking a claim needs the one that applies. Any other collection keeps its own name. */
    for (const g of c.reported || []) {
      const groupName = g && g.title && (c.reported || []).length > 1 ? `${setName} · ${g.title}` : setName;
      for (const q of g.questions || []) add(q && q.source, groupName);
    }
  }
  return [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/* One lookup for both renderers: the static HTML and the hydrated page call this with the same map
   (src/credits-note.json hostNotes), keyed by host without a leading www. A host with no entry
   returns an empty string, so nothing renders for it. */
export function hostNoteFor(url, hostNotes) {
  if (!url || !hostNotes) return '';
  const host = url.replace(/^https?:\/\//, '').split('/')[0].replace(/^www\./, '');
  return hostNotes[host] || '';
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* The same markup src/Credits.tsx renders, so the hydrated page does not replace what the HTML
   already said with something that looks different. */
export function documentCardHtml(d, hostNotes) {
  const host = d.url ? d.url.replace(/^https?:\/\//, '').split('/')[0] : '';
  return (
    '<li class="ui-card credit">' +
    '<p class="credit-what">Document</p>' +
    `<h4 class="credit-who">${esc(d.label)}</h4>` +
    `<p class="credit-licence">${esc(d.licence)}</p>` +
    `<p class="credit-note">Cited by: ${esc(d.sets.join(', '))}</p>` +
    (d.url ? `<a class="credit-link" href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">${esc(host)}</a>` : '') +
    (hostNoteFor(d.url, hostNotes) ? `<p class="credit-host-note">${esc(hostNoteFor(d.url, hostNotes))}</p>` : '') +
    '</li>'
  );
}

export function documentsSectionHtml(docs, hostNotes) {
  if (!docs || !docs.length) return '';
  return (
    '<h2 class="credit-sec">Documents cited on the interview pages</h2>' +
    '<p class="ui-note">The interview pages carry no source line, so this is where every document behind them is named: its terms, where to read it, and the sets it stands behind. It is built from the bank, so a document that arrives with a new set appears here with it.</p>' +
    '<ul class="credit-list">' + docs.map((d) => documentCardHtml(d, hostNotes)).join('') + '</ul>'
  );
}
