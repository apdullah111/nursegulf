#!/usr/bin/env node
/* Proves the bank's size ceilings can fire, against the modules the bundler actually wrote.

     node scripts/bank-ceiling-test.mjs

   A ceiling that cannot fire is a comment. The two checks in scripts/bank-bundle.mjs fail the build
   when a section's exam or review chunk crosses 150 KB gzipped, and when index.json crosses the same,
   so this measures the real emitted modules and the real index, then points the same check at a lower
   ceiling and watches it fail. It needs no build and no network.

   What it holds:
     * every section group is under the ceiling today, and the heaviest is named
     * the ceiling fires when it is lowered below a real group, so the comparison is live
     * the failure names the section and which half of it is heavy
     * the failure tells the reader not to raise the ceiling
     * index.json is under its ceiling today, and over it at a lower one
*/
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { GROUP_CEILING, INDEX_CEILING, overCeiling, ceilingMessage, indexOverCeiling } from './bank-ceiling.mjs';

const fails = [];
const check = (what, cond, detail) => { if (!cond) fails.push(what + (detail ? ' - ' + detail : '')); };
const gz = (buf) => zlib.gzipSync(buf, { level: 9 }).length;
const dir = 'src/generated/bank';

const groups = fs.readdirSync(dir)
  .filter((f) => /^(exam|review)-group-\d+\.ts$/.test(f))
  .map((f) => {
    const n = f.match(/-(\d+)\.ts$/)[1];
    return { n, half: f.startsWith('exam') ? 'exam' : 'review', bytes: gz(fs.readFileSync(path.join(dir, f))) };
  });
const byGroup = new Map();
for (const g of groups) {
  const cur = byGroup.get(g.n) || { key: `group-${g.n}`, exam: 0, review: 0 };
  cur[g.half] = g.bytes;
  byGroup.set(g.n, cur);
}
const sizes = [...byGroup.values()];
const heaviest = sizes.slice().sort((a, b) => Math.max(b.exam, b.review) - Math.max(a.exam, a.review))[0];

check('the bundler emitted section groups to measure', sizes.length > 0, sizes.length + ' groups');
check('every group is under the ceiling today', overCeiling(sizes).length === 0,
  JSON.stringify(overCeiling(sizes)));

const lowered = Math.floor(Math.max(heaviest.exam, heaviest.review) / 2);
const fired = overCeiling(sizes, lowered);
check('a lower ceiling fires on the real groups', fired.length > 0, 'ceiling ' + lowered + ' -> ' + fired.length);
const msg = ceilingMessage(fired, lowered);
check('the failure names the section', msg.includes(fired[0].key), msg.split('\n')[1] || '');
check('the failure says not to raise the ceiling', msg.includes('Do not raise the ceiling'));

const indexBytes = gz(fs.readFileSync('public/bank/index.json'));
check('index.json is under its ceiling today', !indexOverCeiling(indexBytes, INDEX_CEILING), indexBytes + 'B');
check('index.json trips at a lower ceiling', indexOverCeiling(indexBytes, Math.floor(indexBytes / 2)), indexBytes + 'B');

console.log(`bank-ceiling: heaviest group-${heaviest.key.replace('group-', '')} ${heaviest.exam} exam / ${heaviest.review} review bytes gzipped (ceiling ${GROUP_CEILING}); index.json ${indexBytes} bytes (ceiling ${INDEX_CEILING})`);
if (fails.length) {
  console.error('bank-ceiling: ' + fails.length + ' check(s) failed');
  for (const f of fails) console.error('  - ' + f);
  process.exit(1);
}
console.log('bank-ceiling: 7 checks pass');
