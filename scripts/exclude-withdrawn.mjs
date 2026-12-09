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
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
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
    const found = String(row.decision || '').match(FILE) || [];
    for (const rel of found) named.add(rel);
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

/* The same frame at another size is the same frame. */
const wanted = new Set();
for (const rel of named) {
  wanted.add(rel);
  const stem = rel.replace(/-(320|640|960)\.(webp|png|svg|jpg|jpeg)$/, '.$2');
  for (const w of [320, 640, 960]) wanted.add(stem.replace(/\.(webp|png|svg|jpg|jpeg)$/, `-${w}.$1`));
}

let removed = 0;
const gone = [];
for (const rel of [...wanted].sort()) {
  const target = join(DIST, 'interview', rel);
  if (!existsSync(target)) continue;
  unlinkSync(target);
  removed += 1;
  gone.push(rel);
}

console.log(`exclude-withdrawn: ${named.size} file(s) named by the ledger, ${removed} removed from dist`
  + (removed ? `: ${gone.join(', ')}` : ''));
