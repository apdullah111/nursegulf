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
function placeKey(item, target) {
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

/** The order each item's options are DISPLAYED in, from the item ids and a collection salt.
 *
 *  The served bank carries no key, so nothing here may depend on which option is right. The
 *  display order is fixed once, when the bank loads: each item's options are turned by a seeded
 *  number of places and read forwards or backwards by a seeded flip, so where the right answer
 *  lands varies from item to item whatever positions the author keyed. It does not change when a
 *  key arrives, so a card never rearranges under a reader, and a grade is read from the option's
 *  text, never from a position.
 *
 *  `salt` is per collection (src/interview-deal-salts.json). A seeded draw over a small set can
 *  leave a position unused or over-used; scripts/find-deal-salts.mjs picks the first salt whose
 *  draw spreads that collection's real keys, and scripts/check-option-dealing.mjs fails the build
 *  when a collection's keys stop being spread, so new items get a new salt instead of a lower bar.
 *
 *  Returns Map(item id -> order), where displayed[i] = original[order[i]].
 */
/* FNV leaves the low bits of near-identical ids almost the same, and these are taken mod 2 and 4:
   finish the hash so every bit of the id reaches them. */
const mixed = (text) => {
  let h = seedOf(text);
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
};

export function dealOrders(items, salt = 0) {
  const list = Array.isArray(items) ? items : [];
  const out = new Map();
  for (const it of list) {
    if (!it || !it.id || !Array.isArray(it.options) || it.options.length < 2) continue;
    const m = it.options.length;
    const turn = mixed(`${salt}:${it.id}:turn`) % m;
    const flip = mixed(`${salt}:${it.id}:flip`) % 2 === 1;
    const seq = Array.from({ length: m }, (_, j) => (flip ? m - 1 - j : j));
    const order = new Array(m);
    for (let j = 0; j < m; j += 1) order[(j + turn) % m] = seq[j];
    out.set(it.id, order);
  }
  return out;
}
