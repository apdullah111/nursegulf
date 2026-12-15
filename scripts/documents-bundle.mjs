/**
 * The documents snapshot the build renders from.
 *
 * The section's rows have to be in the served HTML - a form-finder that only exists after
 * JavaScript runs is invisible to a search engine and blank on a slow connection, and this is a
 * section whose whole point is being found by someone who needs a form today. So the build reads
 * the published manifest and writes a module the app can render synchronously. The client still
 * re-reads the manifest on load, so a long-lived tab cannot show yesterday's dates.
 *
 * It reads public/documents/manifest.json first: public/ is what actually ships, and the build must
 * not depend on a file outside the published tree or on a network call.
 */
import fs from 'node:fs';
import path from 'node:path';

/* The collector writes documents/ at the repo root; public/ is the tree that actually ships. Rather
   than make the deploy remember to copy one into the other, the copy happens here, every build, from
   the committed collector output. Nothing is fetched: if documents/manifest.json is not there yet,
   this stops with the one command that makes it. */
const OUT = 'public/documents';
const COLLECTOR = 'documents';

function publishTree() {
  const man = path.join(COLLECTOR, 'manifest.json');
  if (!fs.existsSync(man)) return false;
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of ['manifest.json', 'catalog.json']) {
    const s = path.join(COLLECTOR, f);
    if (fs.existsSync(s)) fs.copyFileSync(s, path.join(OUT, f));
  }
  const files = path.join(COLLECTOR, 'files');
  if (fs.existsSync(files)) {
    const dest = path.join(OUT, 'files');
    fs.mkdirSync(dest, { recursive: true });
    const live = new Set();
    let copied = 0;
    for (const name of fs.readdirSync(files)) {
      const from = path.join(files, name);
      /* files/ holds a quarantine directory beside the mirrored files; only files are published */
      if (!fs.statSync(from).isFile()) continue;
      live.add(name);
      const to = path.join(dest, name);
      if (!fs.existsSync(to)) { fs.copyFileSync(from, to); copied++; }
    }
    if (copied) console.log(`documents-bundle: copied ${copied} file(s) from ${files} to ${dest}`);
    /* The mirror is committed, so it outlives the collector's decisions: a file the collector has
       quarantined or dropped stayed here for ever, kept shipping, and went on being linked from the
       page long after the row lost its download. The copy above only adds. This removes what the
       collector no longer publishes, so the shipped set is the collector's set. */
    const stale = fs.readdirSync(dest)
      .filter((name) => fs.statSync(path.join(dest, name)).isFile() && !live.has(name))
      .sort();
    for (const name of stale) fs.unlinkSync(path.join(dest, name));
    if (stale.length) console.log(`documents-bundle: pruned ${stale.length} file(s) no longer published by the collector: ${stale.join(', ')}`);
  }
  return true;
}

publishTree();

const CANDIDATES = ['public/documents/manifest.json', 'documents/manifest.json'];
const src = CANDIDATES.find((p) => fs.existsSync(p));
if (!src) {
  console.error('documents-bundle: no manifest at ' + CANDIDATES.join(' or '));
  console.error('  run: python3 documents/build.py all   (the collector writes documents/, this step publishes it)');
  process.exit(1);
}
const raw = JSON.parse(fs.readFileSync(src, 'utf8'));
if (!Array.isArray(raw.documents) || !raw.documents.length) {
  console.error(`documents-bundle: ${src} has no documents list`);
  process.exit(1);
}
const pick = (d) => ({
  id: d.id, title: d.title, country: d.country, purpose: d.purpose,
  section: d.section ?? null, link_only: d.status === 'link',
  authority: d.authority ?? null, version: d.version ?? null, filename: d.filename ?? null,
  status: d.status, bytes: d.bytes ?? null, content_type: d.content_type ?? null,
  last_verified: d.last_verified ?? null, download: d.download ?? null, url: d.url,
});
/* probe_at is what the page prints as "last sweep". It may only come from a probe.
   It used to fall back to raw.generated_at, which is the emit's own clock: on 13 December the page
   dated itself 2026-12-09T13:03:58Z while the newest last_probe in documents/state.json was
   2026-12-09T01:13:43Z, so a build time stood in for a sweep. The fallback is gone; when there is no
   probe the field is empty and the page says nothing about a sweep rather than saying something
   false. WC-B2 in docs/world-class-standard.md. */
const stateCandidates = ['documents/state.json', 'public/documents/state.json'];
let newestProbe = '';
let probeSource = '';
for (const cand of stateCandidates) {
  if (!fs.existsSync(cand)) continue;
  try {
    const st = JSON.parse(fs.readFileSync(cand, 'utf8'));
    for (const v of Object.values(st.documents || {})) {
      const t = v && v.last_probe;
      if (typeof t === 'string' && t > newestProbe) newestProbe = t;
    }
    if (newestProbe) { probeSource = cand; break; }
  } catch (e) {
    console.error('documents-bundle: could not read ' + cand + ': ' + e.message);
  }
}
/* Which probe the page may date itself from. The collector now says so itself: probe_source is
   'probe' when the field is the finish time of a probe this run, 'recorded' when it is the newest
   probe already on record, and 'verified' when it is the newest verification. All three are probe
   evidence; none of them is the emit clock. A manifest written before probe_source existed has none,
   and then the newest last_probe in state is used - the fallback that produced the wrong date on
   13 December is gone and cannot come back, because raw.generated_at is never consulted. */
const rawProbe = typeof raw.probe_at === 'string' && raw.probe_at ? raw.probe_at : '';
/* The list of provenance values lives in src/probe-sources.json and is read by this script AND by
   the runtime fetcher in src/documents.ts. Two copies of this rule is how the page came to print one
   stamp in its HTML and another after hydration on 15 December: the bundle refused an untrusted
   probe_at and the fetcher accepted it. */
const PROBE_SOURCES = JSON.parse(fs.readFileSync(new URL('../src/probe-sources.json', import.meta.url), 'utf8'));
const trusted = PROBE_SOURCES.includes(raw.probe_source);
let probeAt = '';
let probeNote = '';
if (rawProbe && trusted) {
  probeAt = rawProbe; probeNote = `manifest probe_at, probe_source ${raw.probe_source}`;
} else if (newestProbe) {
  probeAt = newestProbe;
  probeNote = 'newest last_probe in ' + probeSource
    + (rawProbe ? ` (manifest probe_at ${rawProbe} carries no probe_source, so it was not trusted)` : '');
} else if (rawProbe) {
  probeAt = rawProbe; probeNote = 'manifest probe_at (no probe state to check it against)';
}
const out = {
  probe_at: probeAt,
  counts: raw.counts || {},
  documents: raw.documents.map(pick),
};
fs.mkdirSync('src/generated', { recursive: true });
/* Every address the catalogue knows, mapped to the card it belongs to. The pathway pages use this
   to send a reader to the Documents entry instead of handing them a file: a pathway page carries no
   PDF of its own any more. */
const LINKS = {};
for (const d of raw.documents) {
  LINKS[d.url] = d.id;
  for (const alt of d.also_at || []) LINKS[alt] = d.id;
}

fs.writeFileSync(
  'src/generated/documents.ts',
  '/* generated by scripts/documents-bundle.mjs - do not edit */\n'
  + "import type { Doc } from '../documents';\n\n"
  + 'export const DOCUMENTS_SNAPSHOT: { probe_at: string; counts: Record<string, number>; documents: Doc[] } = '
  + JSON.stringify(out) + ';\n'
  + '\n/** official address -> the id of the card that holds it */\n'
  + 'export const DOC_LINKS: Record<string, string> = ' + JSON.stringify(LINKS) + ';\n',
);
console.log(`documents-bundle: ${out.documents.length} rows from ${src}`);
console.log(probeAt
  ? `documents-bundle: last sweep ${probeAt} - ${probeNote}`
  : 'documents-bundle: no probe recorded, so the page will print no sweep time');
