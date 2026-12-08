/** The order a hospital's options are served in, drawn from the item's own id.
 *
 *  The bank was written with the answer already in place: of its 242 items, 193 put the key at
 *  option 2, 49 at option 1, and none at 3 or 4. A reader can learn that and stop reading the
 *  options. So the served order is drawn per item - but it has to be the same order on every
 *  build and in both modes, or a reader who reloads sees a different page and the Read view
 *  stops matching the Test view.
 *
 *  Hence the seed: FNV-1a over the item id, then mulberry32, then one Fisher-Yates pass. No
 *  Math.random, no date, no counter, nothing that depends on how many items were drawn before.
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

/** The option indices in the order they are served, for an item with `n` options. */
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

/** The item as served: same item, options in their drawn order, `correct` pointing at the
 *  option the bank's `correct` named. Everything else rides along untouched; `why` is one
 *  string per item, so there is no second positional pointer to remap. */
export function shuffleItem(item) {
  const options = item && Array.isArray(item.options) ? item.options : null;
  const correct = item ? item.correct : undefined;
  if (!options || options.length < 2 || !Number.isInteger(correct) || correct < 0 || correct >= options.length) {
    return item;
  }
  const order = orderOf(item.id, options.length);
  return { ...item, options: order.map((i) => options[i]), correct: order.indexOf(correct) };
}
