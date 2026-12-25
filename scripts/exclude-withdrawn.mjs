/* Exclude withdrawn images from the deployed output.

   A static host cannot unpublish a file by hiding the card that shows it: the URL still answers 200
   to anyone who has it. The owner withdrew these frames - identifiable patients, children, staff -
   and the ledger records each one as carries_image:false with a decision that names the file. So the
   build drops the file from dist. The file stays in the repository, because the withdrawal is his to
   reverse and the ledger says it can be restored on his word.

   What is dropped: the named file and its -320/-640/-960 siblings, since they are the same frame at
   another size. What is not dropped: anything a record still carries, so a page that references an
   excluded file fails check-internal-links rather than shipping a broken image.
*/
import { copyFileSync, existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIST = 'dist';
const CREDITS = 'public/credits/assets.json';
const BANK = 'public/interview/bank.json';
const FILE = /(?:photos|logos)\/[A-Za-z0-9._-]+\.(?:webp|png|svg|jpg|jpeg)/g;

const named = new Set();

if (existsSync(CREDITS)) {
  const rows = JSON.parse(readFileSync(CREDITS, 'utf8'));
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || row.carries_image !== false) continue;
    /* The decision is the first place a row names its file, and it is not the only one: four rows
       record the frame in `what` and never repeat it in the decision, so the build could not see
       them and their frames stayed served. Read both, and `file` when a row carries it. */
    const found = [...String(row.decision || '').matchAll(FILE), ...String(row.what || '').matchAll(FILE)];
    for (const m of found) named.add(m[0]);
    if (typeof row.file === 'string' && FILE.test(row.file)) named.add(row.file);
  }
}

if (existsSync(BANK)) {
  const bank = JSON.parse(readFileSync(BANK, 'utf8'));
  const records = Array.isArray(bank) ? bank : bank.collections || [];
  for (const rec of records) {
    if (!rec || rec.carries_image !== false) continue;
    if (rec.logo) named.add(rec.logo.replace(/^\/+/, ''));
    for (const photo of rec.photos || []) if (photo && photo.src) named.add(photo.src.replace(/^\/+/, ''));
  }
}

/* A frame a card still shows is not withdrawn, whatever a row says about it. Two ledger rows name
   a file that is the cover of a live card - cleopatra's and magdi-yacoub's - and the withdrawal
   step must never trade a photograph a reader is looking at for the placeholder. */
const inUse = new Set();
if (existsSync(BANK)) {
  const b = JSON.parse(readFileSync(BANK, 'utf8'));
  for (const rec of Array.isArray(b) ? b : b.collections || []) {
    if (!rec) continue;
    if (rec.logo) inUse.add(rec.logo.replace(/^\/+/, ''));
    for (const photo of rec.photos || []) if (photo && photo.src) inUse.add(photo.src.replace(/^\/+/, ''));
    if (rec.hero && typeof rec.hero === 'string') inUse.add(rec.hero.replace(/^\/+/, ''));
  }
}
for (const rel of [...named]) if (inUse.has(rel)) { named.delete(rel); console.log(`exclude-withdrawn: ${rel} is on a card, so it is not withdrawn`); }

/* The same frame at another size is the same frame. */
const wanted = new Set();
for (const rel of named) {
  wanted.add(rel);
  const stem = rel.replace(/-(320|640|960)\.(webp|png|svg|jpg|jpeg)$/, '.$2');
  for (const w of [320, 640, 960]) wanted.add(stem.replace(/\.(webp|png|svg|jpg|jpeg)$/, `-${w}.$1`));
}

/* The real frame goes, and a neutral placeholder takes its place at the same path. Two reasons,
   and the second is the one that forced it: a static host cannot withdraw a URL by deleting the
   file, because an edge cache will keep serving the bytes it already has (cf-cache-status: HIT,
   s-maxage 604800), and Pages refreshes a path by deploying a new asset at it. So the path stays
   live and serves a card that says the photograph was withdrawn, which is true and is not the
   photograph. */
const PLACEHOLDER = 'public/credits/withdrawn.webp';
let removed = 0;
let placed = 0;
const gone = [];
for (const rel of [...wanted].sort()) {
  const target = join(DIST, 'interview', rel);
  if (existsSync(target)) {
    unlinkSync(target);
    removed += 1;
    gone.push(rel);
  }
  if (!/\.(webp|png|jpg|jpeg)$/i.test(rel)) continue;
  if (!existsSync(PLACEHOLDER)) {
    console.error(`exclude-withdrawn: ${PLACEHOLDER} is missing; ${rel} would answer 404 and an edge cache could keep the old bytes`);
    process.exit(1);
  }
  /* Every withdrawn path gets the placeholder whether or not a file was there: the served tree and
     the build do not hold the same copies, and a path that answers 404 in one origin and 200 in the
     other is a hole somebody has to explain later. */
  copyFileSync(PLACEHOLDER, target);
  placed += 1;
}

/* The deployed manifest is the other place a withdrawn photograph is described: each entry carries
   its native pixel size, the widths produced, its source URL, its credit and its caption. The copy
   in the repository stays as the record; the copy that ships drops every withdrawn base name, so
   nothing in the deployed output describes a frame he withdrew. */
const MANIFEST = join(DIST, 'interview/photos/manifest.json');
let manifestStripped = 0;
if (existsSync(MANIFEST)) {
  const bases = new Set();
  for (const rel of named) {
    const m = rel.match(/([^/]+?)(?:-(?:320|640|960))?\.(?:webp|png|svg|jpg|jpeg)$/i);
    if (m) bases.add(m[1]);
  }
  const man = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  const before = JSON.stringify(man);
  /* One sweep per level: the records used to sit at the top of the manifest, and the manifest now
     wraps them under `photos`. Sweeping only the top level left every withdrawn frame described
     there - its native size and the widths produced - which is the one thing this strip exists to
     stop. */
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
    if (after === before) throw new Error('manifest strip removed a key but wrote the same bytes');
    writeFileSync(MANIFEST, after);
  }
}

console.log(`exclude-withdrawn: ${named.size} file(s) named by the ledger, ${removed} real file(s) removed, ${placed} path(s) carrying the withdrawn placeholder, ${manifestStripped} withdrawn record(s) stripped from the deployed manifest`);
