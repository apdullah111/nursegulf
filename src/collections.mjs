/**
 * The focused-practice collections, as data.
 *
 * They live here rather than inside taxonomy.ts because two places count them and only one of them
 * is the app. Study prints how many items a collection holds, and Study is a manifest screen: it
 * reads the counts the build published and never loads the pool those items live in, so the number
 * has to be counted at build time (scripts/bank-counts.mjs) and written into public/bank/index.json.
 * A second copy of these predicates inside the counting script would drift from this one, and the
 * card would then disagree with the picker it opens. One copy, read by both, cannot.
 *
 * A spec either names an item type (the case sets) or lists words to look for in some of the item's
 * text fields. `section` is the one exact match a collection makes, and it stays exact on purpose:
 * the ids are the bank's own, not a spelling of a section name.
 */
export const COLLECTION_SPECS = [
  {
    id: 'critical_care', track: 'nclex', name: 'Critical care and ICU', icon: 'activity',
    blurb: 'Ventilation, vasoactive infusions, sepsis, shock, rapid deterioration.',
    fields: ['section', 'topic', 'tags'],
    anyOf: ['critical', 'icu', 'intensive', 'emergency', 'shock', 'sepsis'],
  },
  {
    id: 'pharm_focus', track: 'nclex', name: 'Pharmacology drills', icon: 'pill',
    blurb: 'High-alert drugs, antidotes, interactions, monitoring parameters.',
    section: 'pharmacology',
    fields: ['topic', 'tags'],
    anyOf: ['pharm', 'medication', 'drug'],
  },
  {
    id: 'prioritisation', track: 'nclex', name: 'Prioritisation and delegation', icon: 'target',
    blurb: 'Who to see first, what to delegate, what to escalate. The highest-yield habit on the exam.',
    fields: ['topic', 'tags'],
    anyOf: ['priorit', 'delegat', 'assignment', 'leadership', 'triage'],
  },
  {
    id: 'fluids', track: 'nclex', name: 'Fluids and electrolytes', icon: 'droplet',
    blurb: 'Tonicity, potassium and sodium, acid-base, transfusion reactions.',
    fields: ['topic', 'tags'],
    anyOf: ['fluid', 'electrolyte', 'acid', 'potassium', 'sodium', 'transfusion'],
  },
  {
    id: 'maternal_focus', track: 'nclex', name: 'Maternal and newborn', icon: 'baby',
    blurb: 'Antenatal, intrapartum, postpartum, newborn transition.',
    fields: ['section', 'topic', 'tags'],
    anyOf: ['maternal', 'obstetric', 'newborn', 'labour', 'labor', 'postpartum', 'pregnan'],
  },
  {
    id: 'case_studies', track: 'nclex', name: 'Clinical judgment case studies', icon: 'layers', cases: true,
    blurb: 'Six linked items per case, one per clinical-judgment step.',
    itemType: 'case_study',
  },
  /* The Gulf sets are practice, not simulation: the SNLE paper carries no case sets, so they are
     reached from Study rather than offered on the Mock page. */
  {
    id: 'community_health', track: 'gulf', name: 'Community and public health', icon: 'users',
    blurb: "Health disparities, equity and the nurse's public-health role. Not an SNLE blueprint area: a focused set drawn from the community and public health items.",
    section: 'community_health',
  },
  {
    id: 'case_studies_gulf', track: 'gulf', name: 'Case study practice', icon: 'layers', cases: true,
    blurb: 'Linked screens that walk a clinical-judgment sequence. Practice only: the SNLE paper is four-option single-best-answer items.',
    itemType: 'case_study',
  },
];

/** Does this item belong to the collection? The app and the build both ask this one function. */
export function collectionMatches(spec, item) {
  if (spec.itemType) return (item.itemType ?? item.item_type) === spec.itemType;
  if (spec.section && item.section === spec.section) return true;
  const words = spec.anyOf || [];
  if (!words.length) return false;
  const hay = (spec.fields || [])
    .map((f) => (f === 'tags' ? (item.tags || []).join(' ') : String(item[f] ?? '')))
    .join(' ')
    .toLowerCase();
  return words.some((w) => hay.includes(w));
}

export const collectionsFor = (track) => COLLECTION_SPECS.filter((s) => s.track === track);
