/* Blueprint-quota assembly for a fixed-length mock.
   The full SNLE simulation used to be a flat random draw from the pool. That is a random sample
   with a timer on it, not a paper: with a pool whose adult share is 41.5%, a 200-item draw put
   adult outside the official 35-45% band on one run in four, and some domain outside its band on
   one run in three. This assembles the set the way the blueprint describes instead: every section
   gets its published share, and the count for each section is drawn at random inside the official
   +/-5% tolerance, so the mix varies between attempts the way a real paper does and never leaves
   the band. Nothing here knows about medicine; it only decides how many items each section gets. */

export type SectionWeight = { id: string; weight: number };

export type QuotaItem = { id: string; section: string };

/** Deterministic per-key noise, so a seed and an item id always give the same order. */
function noise(seed: number, key: string): number {
  let h = seed ^ 0x9e3779b9;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 2654435761);
  return ((h >>> 0) % 100000) / 100000;
}

/** Integer offsets that sum to zero, each inside +/- tol, so the counts still add up to the paper. */
function zeroSumOffsets(n: number, tol: number, seed: number): number[] {
  if (n < 2 || tol < 1) return new Array(Math.max(n, 0)).fill(0);
  const span = 2 * tol + 1;
  for (let attempt = 0; attempt < 400; attempt++) {
    const out: number[] = [];
    let sum = 0;
    for (let i = 0; i < n - 1; i++) {
      const v = Math.floor(noise(seed + attempt * 7919, `o${i}`) * span) - tol;
      out.push(v);
      sum += v;
    }
    const last = -sum;
    if (Math.abs(last) <= tol) {
      out.push(last);
      return out;
    }
  }
  return new Array(n).fill(0);
}

/** The target count per section for one paper, before the pool is consulted. */
export function examSetQuota(count: number, weights: SectionWeight[], seed: number): number[] {
  const total = weights.reduce((n, w) => n + (w.weight > 0 ? w.weight : 0), 0);
  if (!total || count <= 0) return weights.map(() => 0);
  const tol = Math.max(1, Math.round(count * 0.05));
  const off = zeroSumOffsets(weights.length, tol, seed);
  return weights.map((w, i) => Math.max(0, Math.round((w.weight / total) * count) + (off[i] || 0)));
}

/**
 * Assemble `count` items to the blueprint.
 *
 * `weights` are the published section shares. Each section gets its share of the paper, varied at
 * random inside the +/-5% the blueprint allows, and the items inside a section are taken
 * least-seen-first so a section only recycles once its pool is used up. If a section's pool cannot
 * meet its count, the shortfall goes to sections that still have items, so the set is always the
 * requested length when the pool can fill it at all.
 */
export function pickExamSet<T extends QuotaItem>(
  items: T[],
  count: number,
  weights: SectionWeight[],
  seen: Record<string, number> = {},
  seed: number = Date.now(),
): T[] {
  if (!Array.isArray(items) || count <= 0 || !weights.length) return [];
  const bySection = new Map<string, T[]>();
  for (const item of items) {
    const list = bySection.get(item.section);
    if (list) list.push(item);
    else bySection.set(item.section, [item]);
  }
  const quota = examSetQuota(count, weights, seed).map((want, i) => {
    const avail = (bySection.get(weights[i].id) || []).length;
    return Math.min(want, avail);
  });
  let assigned = quota.reduce((n, q) => n + q, 0);
  let guard = 0;
  while (assigned < count && guard++ < 10000) {
    let moved = false;
    for (let i = 0; i < weights.length && assigned < count; i++) {
      const avail = (bySection.get(weights[i].id) || []).length;
      if (quota[i] < avail) {
        quota[i] += 1;
        assigned += 1;
        moved = true;
      }
    }
    if (!moved) break;
  }
  const out: T[] = [];
  weights.forEach((w, i) => {
    const list = bySection.get(w.id) || [];
    const ordered = [...list].sort(
      (a, b) => (seen[a.id] || 0) - (seen[b.id] || 0) || noise(seed, a.id) - noise(seed, b.id),
    );
    out.push(...ordered.slice(0, quota[i]));
  });
  return out;
}
