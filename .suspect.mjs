import fs from 'node:fs';
const dir = 'public/bank';
const stop = new Set('the a an and or of to in for is are be with without not no it its this that these those you your he she his her they their as at on by from can could should would may might will than then more most less least if when while because so do does did has have had was were which who whom what'.split(' '));
const toks = (s) => new Set(String(s).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 3 && !stop.has(w)));
const jac = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n += 1; return n / Math.max(1, a.size + b.size - n); };
let items = 0, flagged = 0, total = 0;
const samples = [];
for (const f of fs.readdirSync(dir).filter((x) => /^batch-.*\.json$/.test(x)).sort()) {
  const d = JSON.parse(fs.readFileSync(dir + '/' + f, 'utf8'));
  for (const raw of (Array.isArray(d) ? d : d.items || [])) {
    if (!['mcq', 'sata'].includes(String(raw.item_type || 'mcq'))) continue;
    const opts = (raw.options || []).map(String);
    const corr = Array.isArray(raw.correct_indices) ? raw.correct_indices.map(Number) : [Number(raw.correct_index)];
    const reasons = Array.isArray(raw.explanations_wrong) ? raw.explanations_wrong.map(String) : [];
    if (!reasons.length) continue;
    items += 1;
    const distract = opts.map((_, i) => i).filter((i) => !corr.includes(i));
    const asIs = distract.map((i) => jac(toks(opts[i]), toks(reasons[distract.indexOf(i)])));
    // best match for each reason across distractors
    let better = 0;
    reasons.forEach((r, k) => {
      const scores = distract.map((i) => jac(toks(opts[i]), toks(r)));
      const best = scores.indexOf(Math.max(...scores));
      if (best !== k) better += 1;
    });
    total += reasons.length;
    if (better >= Math.ceil(reasons.length / 2) && reasons.length > 1) {
      flagged += 1;
      if (samples.length < 5) samples.push({ f, id: raw.id, better, of: reasons.length });
    }
  }
}
console.log(JSON.stringify({ items, flagged, flaggedPct: +(100 * flagged / items).toFixed(1), samples }));
