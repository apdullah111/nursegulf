/* The duplicate families the draw has to respect.

   scripts/duplicate-stems-baseline.json is the single source: it is where the 34 families and 45
   pairs already live, and each family now says how a draw treats it - "keeps" names the one member a
   draw serves and why, or "coexist" records that the family is a template match rather than one fact
   written twice. Nothing is deleted and nothing is hidden: every member stays in the bank and stays
   visible when a reader browses a section. Only a draw holds a sibling back, because the harm is a
   nurse meeting the same fact twice in one session, not the second item existing.

   The rule itself lives in scripts/family-draw.mjs so the app and the node test in
   scripts/family-draw-test.mjs run the same code rather than two copies of it. */
import baseline from '../scripts/duplicate-stems-baseline.json';
import { buildFamilyTable, familyGroupOf as groupOf, oneMemberPerFamily as filter, heldBack as held } from '../scripts/family-draw.mjs';

export const FAMILY_TABLE = buildFamilyTable(baseline as any);

/** The family key for one item, or null when no draw has to cap it. */
export const familyGroupOf = (item: any): string | null => groupOf(item, FAMILY_TABLE);

/** The pool with every capped family reduced to the one member this draw will serve. */
export function oneMemberPerFamily<T>(items: T[]): T[] {
  /* Unconstrained on purpose: the callers are an Item[], a QuotaItem[] and the test's fakes, and a
     constraint here only pushes inference onto the constraint instead of the argument. */
  return filter(items as any[], FAMILY_TABLE) as T[];
}

/** The ids that filter held back, when a caller wants to say which. */
export const heldBack = (items: any[]): string[] => held(items as any);

export const familyCount = FAMILY_TABLE.count;
