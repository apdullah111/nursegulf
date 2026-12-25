/* One member of a duplicate family per draw.

   Why this exists: 34 families in scripts/duplicate-stems-baseline.json are the same question in
   different words, and a nurse who meets two of them in one session stops trusting the bank. The
   harm is co-appearance, not the second item existing, so nothing is deleted. Every member stays in
   the bank, stays visible when a reader browses a section, and is held back only from the draw that
   already spent a slot on its sibling.

   The baseline is the single source. It already knows the families and the pairs; each family now
   also says how a draw treats it:

     keeps   the one member a draw serves, and why. Every other member of that family is held back
             from that draw.
     coexist the family is a template match, not one fact twice - different numbers, different
             drugs, different case scenarios, the four letters of PICOT - and every member may be
             drawn. The reason is recorded beside it.

   Three properties, in the same spirit as scripts/fact-groups.mjs:

     * an item in no family is untouched;
     * the filter only reorders selection, never the bank, and a draw returns fewer items rather
       than repeating a fact to reach the count;
     * when the kept member is not in the candidate pool - a section-scoped draw, say - the family
       still contributes one member rather than none, so a scoped draw never loses the fact.

   This module is pure: no fs, no JSON import, so the app can import it and a node test can too. */

/** Turn the baseline's families into a lookup: id -> { family, keeps, coexist, members }. */
export function buildFamilyTable(baseline) {
  const byId = new Map();
  const families = (baseline && baseline.families) || [];
  families.forEach((fam, index) => {
    const ids = Array.isArray(fam.ids) ? fam.ids : [];
    if (ids.length < 2) return;
    const coexist = fam.coexist === true;
    const keeps = coexist ? null : (typeof fam.keeps === 'string' ? fam.keeps : null);
    for (const id of ids) {
      byId.set(id, {
        family: index,
        keeps,
        coexist,
        /* the member this family contributes when the kept one is absent: the kept id when there is
           one, otherwise the lowest id, so the choice is stable across runs and machines */
        representative: keeps && ids.includes(keeps) ? keeps : [...ids].sort()[0],
        members: ids,
      });
    }
  });
  return { byId, count: families.length };
}

/** The family key for one item, or null when it belongs to no family that a draw has to cap. */
export function familyGroupOf(item, table) {
  if (!item || !table || !table.byId) return null;
  const row = table.byId.get(item.id);
  if (!row || row.coexist) return null;
  return `dup-family-${row.family}`;
}

/**
 * Hold back every member of a capped family except the one this draw will serve.
 *
 * The kept member wins when it is present. When it is not, the family still contributes its
 * representative, so a draw scoped to one section does not lose a fact whose kept wording sits in
 * another. Items outside any family pass through untouched and in their original order.
 */
export function oneMemberPerFamily(items, table) {
  if (!Array.isArray(items) || !table || !table.byId) return items;
  const chosen = new Map();
  for (const item of items) {
    const row = item && table.byId.get(item.id);
    if (!row || row.coexist) continue;
    const current = chosen.get(row.family);
    if (!current) { chosen.set(row.family, item.id); continue; }
    /* prefer the kept member whenever it appears, and otherwise keep the first seen */
    if (row.keeps && item.id === row.keeps) chosen.set(row.family, item.id);
  }
  const dropped = [];
  const out = items.filter((item) => {
    const row = item && table.byId.get(item.id);
    if (!row || row.coexist) return true;
    const winner = chosen.get(row.family);
    if (winner === item.id) return true;
    dropped.push(item.id);
    return false;
  });
  return Object.assign(out, { dropped });
}

/** The ids a filter held back, for a caller that wants to say so. */
export function heldBack(filtered) {
  return (filtered && filtered.dropped) || [];
}
