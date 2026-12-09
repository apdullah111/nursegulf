/* Exclude a retired collection's images from the deployed output.

   The retire flag removes the card from the wall and, since this pass, the page from the sitemap and
   the artefact. That leaves the photographs: they are still served at photos/<id>.webp and its
   numbered siblings, which is a removed hospital's frames at a guessable path. The owner chose not
   to be associated with that hospital, so the files leave dist and the path answers 404.

   Not a withdrawal, and deliberately not the withdrawn placeholder: a withdrawal is a frame that was
   published and must be explained at its own URL; a retirement is a record that never should have
   been published, so there is nothing to explain. The files stay in the repository - the retire flag
   is his to reverse - and the next build puts them back the moment it is.

   A logo shared with a live record is not deleted: only files no live record still references go.
*/
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIST = 'dist';
const BANK = 'public/interview/bank.json';
const MANIFEST = join(DIST, 'interview/photos/manifest.json');

const bank = JSON.parse(readFileSync(BANK, 'utf8'));
const records = Array.isArray(bank) ? bank : bank.collections || [];
const retired = records.filter((c) => c && c.retired);
const live = records.filter((c) => c && !c.retired);

/* Every file a live record still references, so a shared logo survives. */
const keep = new Set();
for (const c of live) {
  if (c.logo) keep.add(String(c.logo).replace(/^\/+/, ''));
  for (const p of c.photos || []) if (p && p.src) keep.add(String(p.src).replace(/^\/+/, ''));
}

const bases = new Set();
for (const c of retired) bases.add(c.id);

/* The record id, its numbered siblings, and every width the build produces for each. */
const wanted = new Set();
for (const id of bases) {
  wanted.add(`photos/${id}.webp`);
  for (let n = 2; n <= 12; n += 1) wanted.add(`photos/${id}-${n}.webp`);
}
const withWidths = new Set(wanted);
for (const rel of wanted) {
  for (const w of [320, 640, 960]) withWidths.add(rel.replace(/\.webp$/, `-${w}.webp`));
}

let removed = 0;
const gone = [];
for (const rel of [...withWidths].sort()) {
  if (keep.has(rel)) continue;
  const target = join(DIST, 'interview', rel);
  if (!existsSync(target)) continue;
  rmSync(target, { force: true });
  removed += 1;
  gone.push(rel);
}

/* The deployed manifest describes each photograph by base name; a retired base name goes with it. */
let manifestStripped = 0;
if (existsSync(MANIFEST)) {
  const man = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  const before = JSON.stringify(man);
  const sweep = (obj) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
    for (const key of Object.keys(obj)) {
      if (bases.has(key.replace(/-(?:320|640|960)$/i, ''))) {
        delete obj[key];
        manifestStripped += 1;
      }
    }
  };
  sweep(man);
  sweep(man.photos);
  if (manifestStripped) {
    const after = JSON.stringify(man, null, 2);
    if (after === before) throw new Error('retired strip removed a key but wrote the same bytes');
    writeFileSync(MANIFEST, after);
  }
}

console.log(`exclude-retired: ${retired.length} retired record(s), ${removed} file(s) removed from the artefact, ${manifestStripped} manifest record(s) stripped`);
if (gone.length) console.log(`exclude-retired: removed ${gone.slice(0, 6).join(', ')}${gone.length > 6 ? `, +${gone.length - 6} more` : ''}`);
