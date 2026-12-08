/* One item per ruled duplicate group in a session.

   The bank holds items written from the same fact - the same 15-15 rule asked nine different ways.
   Serving nine of them in one ten-item set teaches one fact and makes a bank of thousands feel like a
   bank of dozens. The bank writer stamps a `fact_group` slug on every item that sits in a ruled
   duplicate group; this module is the selection rule that spends one slot per group, not one slot per
   item.

   Three properties, and the third is the one that keeps this honest:

     * an item with no fact_group is unaffected - it is a fact in its own right, which is why most of
       the bank carries no slug at all;
     * an item with a slug can only be taken when its group has not already been used in this session;
     * the rule changes selection only. It does not reorder the candidates, does not drop an item from
       the bank, and returns fewer items rather than reaching past a group it has already spent.

   A group ruled legitimate rather than padding may serve two. That is a property of the group, not a
   second field on the item, so the caller passes the cap in: `capFor(group)` returns 1 by default and
   2 for a group whose verdict says so. Where the verdict is not known, one is the safe answer: a
   legitimate pair losing its second item costs one question, a padding group served twice is the
   defect this exists to stop. */

/** The group an item belongs to, or null when it is a fact on its own. */
export function factGroupOf(item) {
  const g = item && (item.factGroup ?? item.fact_group);
  return typeof g === 'string' && g.trim() ? g.trim() : null;
}

/** How many items one group may contribute to a session. One unless the group is ruled legitimate. */
export function capFor(item) {
  const v = item && (item.factGroupVerdict ?? item.fact_group_verdict);
  return typeof v === 'string' && /^(legitimate|allow_two|allow-2)$/i.test(v.trim()) ? 2 : 1;
}

/**
 * Take up to `count` items from ordered queues, spending at most one slot per fact group.
 *
 * The queues are already in the order the caller wants (least-seen first, then seeded random), and
 * this walks them round-robin the way a mixed session does. A blocked candidate is stepped over and
 * not revisited: it cannot be used later in the same session, so leaving it in the queue would only
 * make the next round slower.
 */
export function pickFromQueues(queues, count, opts = {}) {
  const groupOf = opts.groupOf || factGroupOf;
  const capOf = opts.capFor || capFor;
  const used = new Map();
  const cursor = queues.map(() => 0);
  const out = [];
  while (out.length < count) {
    let took = false;
    for (let q = 0; q < queues.length && out.length < count; q += 1) {
      const list = queues[q];
      while (cursor[q] < list.length) {
        const item = list[cursor[q]];
        cursor[q] += 1;
        const group = groupOf(item);
        if (!group) { out.push(item); took = true; break; }
        const cap = Math.max(1, Number(capOf(item)) || 1);
        const n = used.get(group) || 0;
        if (n < cap) {
          used.set(group, n + 1);
          out.push(item);
          took = true;
          break;
        }
      }
    }
    if (!took) break;
  }
  return out;
}

/** Groups a picked set spends more slots on than their verdict allows. Empty is the property. */
export function groupRepeats(picked, groupOf = factGroupOf, capOf = capFor) {
  const seen = new Map();
  const repeats = [];
  for (const item of picked) {
    const g = groupOf(item);
    if (!g) continue;
    const n = (seen.get(g) || 0) + 1;
    seen.set(g, n);
    if (n > Math.max(1, Number(capOf(item)) || 1)) repeats.push(g);
  }
  return repeats;
}
