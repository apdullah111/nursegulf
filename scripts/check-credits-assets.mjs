/**
 * The credits record, checked before the site is built.
 *
 * public/credits/assets.json is the roster's record of every photograph, logo and interior the
 * interview pages show: what it is, which page it came from, what kind of source that page is, and
 * whether it is cleared. The credits page reads it directly, so a row that says an image is carried
 * while naming no page behind it would put an attribution on the page that credits nothing, and an
 * uncleared row would publish a source that was never cleared. Both fail the build here.
 *
 * Every row that carries an image must name the page it came from (source_url) and must carry a
 * decision. A row with no image is allowed to carry neither: a hospital with no photograph of
 * itself is a fact the record keeps, not an error.
 */
import fs from 'node:fs';

const FILE = 'public/credits/assets.json';
const PENDING = new Set(['', 'pending', 'unchecked', 'to check', 'tbc', 'tbd', '?']);

export function problems(rows) {
  const out = [];
  if (!Array.isArray(rows)) return ['the record is not an array of rows'];
  for (const [i, r] of rows.entries()) {
    const where = `${r && r.hospital ? r.hospital : `row ${i}`}${r && r.kind ? ` (${r.kind})` : ''}`;
    if (!r || typeof r !== 'object') { out.push(`${where}: not an object`); continue; }
    if (r.carries_image) {
      if (typeof r.source_url !== 'string' || !r.source_url.trim()) {
        out.push(`${where}: carries an image but names no source_url`);
      }
      /* image_url is deliberately absent on a row whose host refuses a direct fetch: the site holds
         its own copy of the file and the record keeps the page it came from. source_url is the one
         that must be there, because that is what a reader checking the picture needs. */
    }
    if (typeof r.decision !== 'string' || PENDING.has(r.decision.trim().toLowerCase())) {
      out.push(`${where}: decision is ${r.decision === undefined ? 'missing' : `"${r.decision}"`}, so the row is not cleared`);
    }
  }
  return out;
}

function selfTest() {
  const ok = [{ hospital: 'H', kind: 'photo', carries_image: true, source_url: 'https://h.example/a', image_url: 'https://h.example/a.jpg', decision: 'used on the card' },
              { hospital: 'L', kind: 'logo', carries_image: true, source_url: 'https://l.example/logo', decision: 'used as the logo' },
              { hospital: 'G', kind: 'photo', carries_image: false, decision: 'no photograph of itself' }];
  const cases = [
    ['an image with no source page', [{ hospital: 'H', carries_image: true, image_url: 'https://h.example/a.jpg', decision: 'used' }]],
    ['an uncleared decision', [{ hospital: 'H', carries_image: true, source_url: 'https://h.example/a', image_url: 'https://h.example/a.jpg', decision: 'pending' }]],
    ['a missing decision', [{ hospital: 'H', carries_image: true, source_url: 'https://h.example/a', image_url: 'https://h.example/a.jpg' }]],
  ];
  let caught = 0;
  if (problems(ok).length) { console.error('self-test FAILED: a good record is rejected'); process.exit(1); }
  for (const [name, rows] of cases) {
    if (problems(rows).length) caught += 1;
    else console.error(`self-test FAILED: ${name} is accepted`);
  }
  if (caught !== cases.length) process.exit(1);
  console.log(`credits record: self-test rejects all ${caught} kinds of bad row and accepts a clean one`);
}

selfTest();
const rows = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const found = problems(rows);
if (found.length) {
  console.error(`FAIL: ${found.length} row(s) in ${FILE} cannot be published as they stand:`);
  for (const p of found) console.error(`  ${p}`);
  process.exit(1);
}
const images = rows.filter((r) => r.carries_image).length;
const hosts = new Set(rows.filter((r) => r.carries_image && r.source_url).map((r) => r.source_url.replace(/^https?:\/\//, '').split('/')[0]));
console.log(`credits record: ${rows.length} row(s), ${images} carrying an image, from ${hosts.size} domain(s), every one cleared and sourced`);
