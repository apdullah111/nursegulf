/* Every catalogue container in the built HTML has to carry data-browse.
 *
 * The account gate asks for an account on any control that is not browsing, and it reads that from
 * the artifact: a control inside [data-browse] is browsing. This check reads the same artifact, so a
 * container that loses its mark fails the build instead of quietly putting a wall back in front of
 * the reading.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const ROOT = 'dist';
const CONTAINERS = ['sec-tabs', 'fund-row', 'jobs-filters', 'sch-list', 'sch-card', 'sch-detail', 'books-filters', 'ui-empty-actions'];

const walk = async (dir) => {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
};

const files = await walk(ROOT);
if (!files.length) {
  console.error('browse-marks: no built HTML found under dist - refusing to pass on an empty map');
  process.exit(1);
}

let seen = 0;
const bad = [];
for (const f of files) {
  const html = await readFile(f, 'utf8');
  for (const m of html.matchAll(/<[a-zA-Z][^>]*>/g)) {
    const tag = m[0];
    const cls = /class="([^"]*)"/.exec(tag);
    if (!cls) continue;
    const names = cls[1].split(/\s+/);
    const hit = CONTAINERS.find((c) => names.includes(c));
    if (!hit) continue;
    seen += 1;
    if (!/\bdata-browse\b/.test(tag)) bad.push(`${f}: .${hit} without data-browse -> ${tag.slice(0, 120)}`);
  }
}

if (!seen) {
  console.error('browse-marks: not one catalogue container in the built HTML - the check is looking at nothing');
  process.exit(1);
}
if (bad.length) {
  console.error('browse-marks: ' + bad.length + ' container(s) would put the gate back in front of the reading:');
  for (const b of bad.slice(0, 12)) console.error('  ' + b);
  process.exit(1);
}
console.log('browse-marks: ' + seen + ' catalogue containers carry data-browse');
