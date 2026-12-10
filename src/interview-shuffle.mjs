/** The order a hospital's options are served in.
 *
 *  Two problems, one answer. The bank was written with the answer already in place: 193 of its
 *  242 items put the key at option 2, 49 at option 1, none at 3 or 4, so a reader can learn that
 *  and stop reading the options. And a draw per item, while uniform on average, is not balanced
 *  in any one set: the first hospital added after the draw landed 21 of its 50 keys on option 3,
 *  over the 40% the build allows, and would have failed it.
 *
 *  So the key positions are dealt out evenly across a collection - each position gets its share,
 *  within one - and the remaining options are placed by a draw seeded from the item id. The
 *  dealing order is seeded from the ids as well. No Math.random, no date, no counter: the same
 *  bank gives the same order on every build, in Read mode and in Test mode.
 */

export function seedOf(id) {
  let h = 0x811c9dc5;
  const s = String(id);
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** A seeded permutation of the numbers below n (mulberry32 over the seed). */
export function orderOf(id, n) {
  let a = seedOf(id);
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const swap = order[i];
    order[i] = order[j];
    order[j] = swap;
  }
  return order;
}

const answerable = (it) =>
  it && Array.isArray(it.options) && it.options.length >= 2 &&
  Number.isInteger(it.correct) && it.correct >= 0 && it.correct < it.options.length;

/** One item with its key at `target` and the other options drawn from the item id. */
export function placeKey(item, target) {
  const m = item.options.length;
  const rest = [];
  for (let i = 0; i < m; i += 1) if (i !== item.correct) rest.push(i);
  const draw = orderOf(item.id, rest.length);
  const options = new Array(m);
  options[target] = item.options[item.correct];
  let r = 0;
  for (let p = 0; p < m; p += 1) {
    if (p === target) continue;
    options[p] = item.options[rest[draw[r]]];
    r += 1;
  }
  return { ...item, options, correct: target };
}

/** The collection as served. Same items in the same order, options re-ordered, `correct` moved
 *  with its option. Every other field rides along untouched; `why` is one string per item, so
 *  there is no second positional pointer to remap. */
export function shuffleCollection(items) {
  const list = Array.isArray(items) ? items : [];
  const at = [];
  for (let i = 0; i < list.length; i += 1) if (answerable(list[i])) at.push(i);
  if (!at.length) return list.slice();
  const sizes = new Set(at.map((i) => list[i].options.length));
  if (sizes.size > 1) {
    /* Collections mixing option counts cannot be dealt evenly; draw each key position instead. */
    const out = list.slice();
    for (const i of at) out[i] = placeKey(list[i], orderOf(list[i].id, list[i].options.length)[0]);
    return out;
  }
  const m = list[at[0]].options.length;
  const dealt = at.slice().sort((a, b) => {
    const d = seedOf(list[a].id) - seedOf(list[b].id);
    if (d) return d;
    return String(list[a].id) < String(list[b].id) ? -1 : 1;
  });
  const start = seedOf(list[dealt[0]].id) % m;
  const out = list.slice();
  dealt.forEach((i, k) => { out[i] = placeKey(list[i], (start + k) % m); });
  return out;
}

/** Where each item's key goes, from the item ids alone.
 *
 *  The served bank carries no answer key, so shuffleCollection above cannot deal: it needs
 *  `correct` to know which option to move. The key arrives later, one item at a time, from
 *  ng_reveal. This is the same dealing drawn from the same ids, so a set can place its keys as
 *  they land and still be balanced across the whole collection: every position gets its share
 *  within one, and the assignment does not depend on which keys have arrived yet.
 */
export function dealTargets(items) {
  const list = Array.isArray(items) ? items : [];
  const at = [];
  for (let i = 0; i < list.length; i += 1) {
    const it = list[i];
    if (it && it.id && Array.isArray(it.options) && it.options.length >= 2) at.push(i);
  }
  const out = new Map();
  if (!at.length) return out;
  const sizes = new Set(at.map((i) => list[i].options.length));
  if (sizes.size > 1) {
    for (const i of at) out.set(list[i].id, orderOf(list[i].id, list[i].options.length)[0]);
    return out;
  }
  const m = list[at[0]].options.length;
  const dealt = at.slice().sort((a, b) => {
    const d = seedOf(list[a].id) - seedOf(list[b].id);
    if (d) return d;
    return String(list[a].id) < String(list[b].id) ? -1 : 1;
  });
  const start = seedOf(list[dealt[0]].id) % m;
  dealt.forEach((i, k) => out.set(list[i].id, (start + k) % m));
  return out;
}
