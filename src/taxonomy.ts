// Track + section metadata, exam timing specs, and practice collections.
// Everything here is config: adding a track, section or collection does not touch the screens.

export type TrackId = 'gulf' | 'nclex';

export type SectionMeta = {
  id: string;
  track: TrackId;
  name: string;
  short: string;
  weight: number;          // midpoint percentage
  range?: [number, number];
  blurb: string;
  icon: string;
  aliases?: string[];
};

export type ExamSpec = {
  id: TrackId;
  name: string;
  long: string;
  adaptive: boolean;
  minItems: number;
  maxItems: number;
  timeLimitMinutes: number;
  parts: { name: string; items: number; minutes: number }[];
  breakMinutes: number;
  breakAfterItem?: number;
  caseSets: number;
  caseItemsPerSet: number;
  paceMinutes: number;     // realistic minutes per item, used to time short mocks
  options: number;
  facts: string[];
  source: { label: string; url: string };
};

export const SPECS: Record<TrackId, ExamSpec> = {
  gulf: {
    id: 'gulf',
    name: 'Saudi SNLE',
    long: 'Saudi Nursing Licensure Examination',
    adaptive: false,
    minItems: 200,
    maxItems: 200,
    timeLimitMinutes: 270,
    parts: [
      { name: 'Part 1', items: 100, minutes: 120 },
      { name: 'Part 2', items: 100, minutes: 120 },
    ],
    breakMinutes: 30,
    caseSets: 0,
    caseItemsPerSet: 0,
    paceMinutes: 1.2,
    options: 4,
    facts: [
      '200 four-option multiple-choice questions',
      'Two parts of 100 questions, 120 minutes each',
      '30-minute break between the parts',
      'Each area may vary by up to 5 points from its share',
    ],
    source: {
      label: 'SCFHS, SNLE Applicant Guide (September 2025)',
      url: 'https://scfhs.org.sa/sites/default/files/2025-09/SNLE%20Applicant%20Guide%20.pdf',
    },
  },
  nclex: {
    id: 'nclex',
    name: 'NCLEX-RN',
    long: 'NCLEX-RN, 2026 Test Plan',
    adaptive: true,
    minItems: 85,
    maxItems: 150,
    timeLimitMinutes: 300,
    parts: [{ name: 'Single session', items: 85, minutes: 300 }],
    breakMinutes: 10,
    breakAfterItem: 85,
    caseSets: 3,
    caseItemsPerSet: 6,
    paceMinutes: 2.4,
    options: 4,
    facts: [
      '85 to 150 items, length set by your answers',
      'Five-hour limit, breaks included',
      'At the minimum length: 52 content items, 18 case-study items, 15 unscored pretest items',
      'Three case studies of six items, one per clinical-judgment step',
    ],
    source: {
      label: 'NCSBN, 2026 NCLEX-RN Test Plan',
      url: 'https://www.nclex.com/',
    },
  },
};

export const SECTIONS: SectionMeta[] = [
  // ---- Saudi SNLE (SCFHS) ----
  { id: 'adult', track: 'gulf', name: 'Adult nursing', short: 'Adult', weight: 40, range: [35, 45], icon: 'stethoscope', blurb: 'Medical-surgical care of the adult: cardiac, respiratory, endocrine, renal, post-operative.' },
  { id: 'maternal_child', track: 'gulf', name: 'Maternal-child nursing', short: 'Maternal-child', weight: 30, range: [25, 35], icon: 'baby', blurb: 'Pregnancy, labour and birth, postpartum, the newborn, and paediatric care.', aliases: ['maternal-child', 'maternal', 'pediatrics', 'paediatrics'] },
  { id: 'fundamentals', track: 'gulf', name: 'Nursing fundamentals', short: 'Fundamentals', weight: 20, range: [15, 25], icon: 'heart', blurb: 'Safety, infection control, medication administration, skin integrity, core skills.' },
  { id: 'management', track: 'gulf', name: 'Management and leadership', short: 'Management', weight: 10, range: [5, 15], icon: 'users', blurb: 'Delegation, prioritisation, conflict, consent, and supervising a team.', aliases: ['leadership'] },

  // ---- NCLEX-RN, 2026 test plan ----
  { id: 'management_of_care', track: 'nclex', name: 'Management of Care', short: 'Management of Care', weight: 18, range: [15, 21], icon: 'users', blurb: 'Advocacy, delegation, prioritisation, legal and ethical practice, continuity of care.', aliases: ['management of care', 'care_management', 'management'] },
  { id: 'pharmacology', track: 'nclex', name: 'Pharmacological and Parenteral Therapies', short: 'Pharmacology', weight: 16, range: [13, 19], icon: 'pill', blurb: 'Drug classes, expected effects, adverse effects, blood products, parenteral nutrition.', aliases: ['pharm', 'pharmacological', 'pharmacology', 'medications'] },
  { id: 'physiological_adaptation', track: 'nclex', name: 'Physiological Adaptation', short: 'Physiological Adaptation', weight: 14, range: [11, 17], icon: 'activity', blurb: 'Acute illness, shock, fluid and electrolyte imbalance, multi-system response.', aliases: ['physiological', 'physio'] },
  { id: 'safety_infection', track: 'nclex', name: 'Safety and Infection Prevention and Control', short: 'Safety and Infection', weight: 13, range: [10, 16], icon: 'shield', blurb: 'Precautions, safe practice, error prevention, emergency response.', aliases: ['safety', 'infection', 'safety_and_infection', 'safety_infection_control'] },
  { id: 'reduction_risk', track: 'nclex', name: 'Reduction of Risk Potential', short: 'Reduction of Risk', weight: 12, range: [9, 15], icon: 'alert', blurb: 'Recognising deterioration, diagnostics, peri-operative risk, potential complications.', aliases: ['risk', 'risk_potential', 'reduction_of_risk'] },
  { id: 'basic_care', track: 'nclex', name: 'Basic Care and Comfort', short: 'Basic Care', weight: 9, range: [6, 12], icon: 'heart', blurb: 'Mobility, rest, nutrition, elimination, comfort and palliative care.', aliases: ['comfort', 'basic_care_and_comfort'] },
  { id: 'health_promotion', track: 'nclex', name: 'Health Promotion and Maintenance', short: 'Health Promotion', weight: 9, range: [6, 12], icon: 'leaf', blurb: 'Growth and development, screening, lifestyle, antenatal and newborn teaching.', aliases: ['health_promotion_and_maintenance', 'promotion'] },
  { id: 'psychosocial', track: 'nclex', name: 'Psychosocial Integrity', short: 'Psychosocial', weight: 9, range: [6, 12], icon: 'brain', blurb: 'Mental health, coping, crisis, substance use, therapeutic communication.', aliases: ['mental_health', 'psych'] },
];

export type Collection = {
  id: string;
  track: TrackId;
  name: string;
  blurb: string;
  icon: string;
  match: (item: { section: string; topic: string; itemType: string; tags?: string[] }) => boolean;
  /** true when the collection is a case-study set rather than single items */
  cases?: boolean;
};

const has = (hay: string, words: string[]) => words.some((w) => hay.includes(w));

export const COLLECTIONS: Collection[] = [
  {
    id: 'critical_care', track: 'nclex', name: 'Critical care and ICU', icon: 'activity',
    blurb: 'Ventilation, vasoactive infusions, sepsis, shock, rapid deterioration.',
    match: (i) => has(`${i.section} ${i.topic} ${(i.tags || []).join(' ')}`.toLowerCase(), ['critical', 'icu', 'intensive', 'emergency', 'shock', 'sepsis']),
  },
  {
    id: 'pharm_focus', track: 'nclex', name: 'Pharmacology drills', icon: 'pill',
    blurb: 'High-alert drugs, antidotes, interactions, monitoring parameters.',
    match: (i) => i.section === 'pharmacology' || has(`${i.topic} ${(i.tags || []).join(' ')}`.toLowerCase(), ['pharm', 'medication', 'drug']),
  },
  {
    id: 'prioritisation', track: 'nclex', name: 'Prioritisation and delegation', icon: 'target',
    blurb: 'Who to see first, what to delegate, what to escalate. The highest-yield habit on the exam.',
    match: (i) => has(`${i.topic} ${(i.tags || []).join(' ')}`.toLowerCase(), ['priorit', 'delegat', 'assignment', 'leadership', 'triage']),
  },
  {
    id: 'fluids', track: 'nclex', name: 'Fluids and electrolytes', icon: 'droplet',
    blurb: 'Tonicity, potassium and sodium, acid-base, transfusion reactions.',
    match: (i) => has(`${i.topic} ${(i.tags || []).join(' ')}`.toLowerCase(), ['fluid', 'electrolyte', 'acid', 'potassium', 'sodium', 'transfusion']),
  },
  {
    id: 'maternal_focus', track: 'nclex', name: 'Maternal and newborn', icon: 'baby',
    blurb: 'Antenatal, intrapartum, postpartum, newborn transition.',
    match: (i) => has(`${i.section} ${i.topic} ${(i.tags || []).join(' ')}`.toLowerCase(), ['maternal', 'obstetric', 'newborn', 'labour', 'labor', 'postpartum', 'pregnan']),
  },
  {
    id: 'case_studies', track: 'nclex', name: 'Clinical judgment case studies', icon: 'layers', cases: true,
    blurb: 'Six linked items per case, one per clinical-judgment step.',
    match: (i) => i.itemType === 'case_study',
  },
  /* The Gulf sets are practice, not simulation: the SNLE paper carries no case sets, so they are
     reached from Study rather than offered on the Mock page. */
  {
    id: 'case_studies_gulf', track: 'gulf', name: 'Case study practice', icon: 'layers', cases: true,
    blurb: 'Linked screens that walk a clinical-judgment sequence. Practice only: the SNLE paper is four-option single-best-answer items.',
    match: (i) => i.itemType === 'case_study',
  },
];

export const trackSections = (track: TrackId) => SECTIONS.filter((s) => s.track === track);
export const trackCollections = (track: TrackId) => COLLECTIONS.filter((c) => c.track === track);

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

/** Section metadata for any id that turns up in a batch, including ones we have never seen. */
export function sectionMeta(track: TrackId, rawId: string): SectionMeta {
  const id = norm(rawId || 'unfiled');
  const pool = SECTIONS.filter((s) => s.track === track);
  const hit = pool.find((s) => s.id === id || norm(s.name) === id || (s.aliases || []).some((a) => norm(a) === id));
  if (hit) return hit;
  // token-subset match, so safety_infection_control finds Safety and Infection Prevention and Control
  const toks = id.split('_').filter(Boolean);
  const fuzzy = pool.find((s) => {
    const cand = [s.id, ...(s.aliases || [])].map(norm);
    return cand.some((c) => {
      const ct = c.split('_').filter(Boolean);
      return ct.length > 0 && ct.every((t) => toks.includes(t));
    });
  });
  if (fuzzy) return fuzzy;
  const label = (rawId || 'unfiled').replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return { id, track, name: label, short: label, weight: 0, icon: 'book', blurb: '' };
}
