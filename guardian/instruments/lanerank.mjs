import fs from 'node:fs';
import path from 'node:path';
import { rankShare, longestShare } from '/tmp/abw/scripts/option-length-rule.mjs';
const dir = process.argv[2] || '/tmp/abw/bank-input';
const items = [];
for (const f of fs.readdirSync(dir).filter((x) => /^batch-.*\.json$/.test(x))) {
  const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  for (const it of (Array.isArray(d) ? d : d.items || [])) items.push(it);
}
const ent = (sel) => sel.filter((i) => (i.options || []).length === 4 && Number.isInteger(i.correct_index))
  .map((i) => ({ lens: i.options.map((o) => String(o).trim().length), key: i.correct_index }));
const show = (sel, label) => {
  const r = rankShare(ent(sel)); const L = longestShare(ent(sel));
  const p = (x) => (100 * x).toFixed(2);
  console.log(`${label}: judged=${r.n} flat=${r.flat} tied=${r.tied} | longest ${p(r.share.longest)}% | SECOND ${p(r.share.second)}% | third ${p(r.share.third)}% | shortest ${p(r.share.shortest)}% || longest-picker random ${p(L.random)}% earliest ${p(L.earliest)}%`);
};
show(items, 'ALL four-option');
for (const t of ['gulf','nclex']) show(items.filter((i) => i.track === t), 'track ' + t);
show(items.filter((i) => i.item_type === 'case_study'), 'case_study');
