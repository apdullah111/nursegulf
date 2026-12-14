import fs from 'node:fs';
import { spread } from './option-length-rule.mjs';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';

const dir = process.argv[2] || BANK_INPUT;
const files = fs.readdirSync(dir).filter((n) => /^batch-.*\.json$/.test(n));
let items = 0, single = 0, ul = 0;
const ids = [];
for (const f of files) {
  const d = JSON.parse(fs.readFileSync(dir + '/' + f, 'utf8'));
  for (const v of Object.values(d)) {
    if (!Array.isArray(v)) continue;
    for (const it of v) {
      if (!it || !it.id) continue;
      items += 1;
      if (it.item_type !== 'mcq') continue;
      const ci = Array.isArray(it.correct_indices) ? it.correct_indices : [];
      if (ci.length > 1) continue;
      const key = Number.isFinite(it.correct_index) ? it.correct_index : (ci.length === 1 ? ci[0] : undefined);
      if (!Number.isFinite(key)) continue;
      single += 1;
      const s = spread(it.options);
      const L = s.lens.map((n, i) => (n === s.longest ? i : -1)).filter((i) => i >= 0);
      if (L.length === 1 && L[0] === key) { ul += 1; ids.push(it.id); }
    }
  }
}
console.log(JSON.stringify({ dir, items, single_answer_mcq: single, unique_longest: ul, sample: ids.slice(0, 4) }));
