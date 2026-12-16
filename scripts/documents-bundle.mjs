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
import { stampFrom } from './documents-stamp.mjs';

/* The collector writes documents/ at the repo root; public/ is the tree that actually ships. Rather
   than make the deploy remember to copy one into the other, the copy happens here, every build, from
   the committed collector output. Nothing is fetched: if documents/manifest.json is not there yet,
   this stops with the one command that makes it. */
const OUT = 'public/documents';
const COLLECTOR = 'documents';

function publishTree() {
  const man = path.join(COLLECTOR, 'manifest.json');
  if (!fs.existsSync(man)) return false;
  /* The collector's working state never ships: its cache (probe results, notice text, and the fetched
     bodies of the documents it watches) and the two files the collector keeps beside it - state.json,
     the per-document etags and statuses, and log.jsonl, the change history. Until 16 December 2026 the
     sweep's carry copied all of it into public/documents/, so /documents/cache/ answered 200 on both
     hosts (372 files, 176 MB, bodies included) and so did /documents/state.json and
     /documents/log.jsonl. Nothing reads any of it at runtime: the section's only fetch is
     documents/manifest.json. The writer is fixed (the carry now excludes them), and this refuses
     rather than shipping them again if anything puts them back. */
  for (const [name, what] of [
    ['cache', 'the probe results, notice text and fetched bodies of the documents it watches'],
    ['state.json', 'the per-document etags and statuses'],
    ['log.jsonl', 'the change history'],
  ]) {
    const p = path.join(OUT, name);
    if (!fs.existsSync(p)) continue;
    console.error(`documents-bundle: ${p} exists, and the collector's working state is not published.`);
    console.error(`  ${name} is ${what}.`);
    console.error('  remove it; the sweep carry in .github/workflows/documents-recheck.yml excludes it.');
    process.exit(1);
  }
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
/* Which probe the page may date itself from, and nothing else. The rule lives in
   scripts/documents-stamp.mjs because this script and the runtime fetcher in src/documents.ts are two
   readers of one manifest, and two copies of the rule is how the page came to print one stamp in its
   HTML and another after hydration on 15 December.

   Two fallbacks have been removed from here, and neither may come back. raw.generated_at is the
   emit's own clock: on 13 December the page dated itself 2026-12-09T13:03:58Z while the newest probe
   was 2026-12-09T01:13:43Z, so a build time stood in for a sweep. And the newest `last_probe` in
   documents/state.json is written by the mirror stage (documents/build.py stage_fetch): it records
   when a file was last FETCHED, not probed. That one printed 12:06:26 - a single unmirrored row's
   mirror retry - under a sentence promising the newest completed sweep, and without that row's retry
   it would have printed a mirror date from 9 December. A manifest that cannot say where its date came
   from now prints no sweep at all, and the page says nothing rather than something invented.
   WC-B2 in docs/world-class-standard.md. */
const PROBE_SOURCES = JSON.parse(fs.readFileSync(new URL('../src/probe-sources.json', import.meta.url), 'utf8'));
const { probeAt, note: probeNote } = stampFrom(raw, PROBE_SOURCES);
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
