/* ==========================================================================
   ICU simulator · inventory.ts

   The shelf is a full cabinet and it is the same cabinet in every scenario.
   That is deliberate: if the shelf only held what is relevant, choosing between
   two options would answer the case for the learner. The skill being taught is
   recognising what is wrong and then finding the right thing among everything.

   So this file is the cabinet, not the case. A scenario never touches it.

   Colour is clinical data, not styling. Classes and colours come from the
   user-applied labelling standard ISO 26825:2008, read through the Australian
   Commission on Safety and Quality in Health Care's joint statement of January
   2017, which reproduces its colour table. That standard governs labels a nurse
   applies to a syringe or an infusion line; it does not govern the manufacturer's
   carton, and hospital practice differs between countries, so the interface says
   which system it is following rather than presenting one as universal.

   The standard's own caution is repeated in the interface: colour is a second
   check. The written name is the primary identifier.
   ========================================================================== */

import { Cite, NE_LABEL, EPI_LABEL, SSC_2021, NORADRENALINE, ADRENALINE, CRYSTALLOID, PROPOFOL } from './pharmacology';

export const LABEL_STANDARD = {
  org: 'Australian Commission on Safety and Quality in Health Care',
  title: 'Joint statement supporting user-applied labelling standardisation for all injectable medicines and fluids (January 2017), reproducing ISO 26825:2008 Table 1',
  url: 'https://www.safetyandquality.gov.au/sites/default/files/resources/attachments/Joint-statement-supporting-user-applied-labelling-standardisation-for-all-injectable-medicines-and-fluids-January-2017.pdf',
};

export type ClassCode = {
  id: string;
  name: string;
  colourName: string;
  /** the fill a nurse would see on a user-applied label */
  fill: string;
  ink: string;
  /** white diagonal stripes, as the standard specifies for antagonists and reversals */
  stripes?: boolean;
  /** a solid black bar with the name reversed out of it */
  reversedBar?: boolean;
  cite: Cite;
};

const cls = (id: string, name: string, colourName: string, fill: string, ink: string, quote: string, extra?: Partial<ClassCode>): ClassCode => ({
  id, name, colourName, fill, ink, cite: { src: LABEL_STANDARD, quote }, ...extra,
});

export const CLASSES: ClassCode[] = [
  cls('vasopressor', 'Vasopressor', 'Violet', '#7b4bc4', '#ffffff',
    'Vasopressors — Violet. Exception: adrenaline (violet name reversed out of a black bar on the upper half of the label).'),
  cls('induction', 'Induction agent', 'Yellow', '#f2c744', '#1a1200',
    'Induction agents — Yellow. Propofol, ketamine.'),
  cls('benzo', 'Benzodiazepine', 'Orange', '#e8862f', '#1a0d00',
    'Benzodiazepines — Orange. Diazepam, midazolam.'),
  cls('opioid', 'Opioid', 'Blue', '#2f6fd0', '#ffffff',
    'Opioids — Blue. Morphine, fentanyl, pethidine.'),
  cls('opioid-antagonist', 'Opioid antagonist', 'Blue with white diagonal stripes', '#2f6fd0', '#ffffff',
    'Opioid antagonists — Blue with white diagonal stripes. Naloxone.', { stripes: true }),
  cls('relaxant', 'Muscle relaxant', 'Fluorescent red', '#f03b30', '#ffffff',
    'Muscle relaxants — Fluorescent red or warm red. Suxamethonium, pancuronium, vecuronium.'),
  cls('anticholinergic', 'Anticholinergic', 'Green', '#2f9e5b', '#ffffff',
    'Anticholinergic agents — Green. Atropine, glycopyrrolate.'),
  cls('antiemetic', 'Antiemetic', 'Salmon', '#e88b7a', '#2a0f0a',
    'Antiemetics — Salmon. Droperidol, metoclopramide.'),
  cls('anticoagulant', 'Anticoagulant', 'Teal green', '#128f86', '#ffffff',
    'Anticoagulant/antiplatelet agents — Teal green.'),
  cls('misc', 'Miscellaneous', 'Black on white', '#f4f2ec', '#141210',
    'Miscellaneous medicines — Black text on white background. Oxytocin.'),
  cls('high-risk', 'High-risk', 'Red text on white', '#f4f2ec', '#c0201a',
    'High-risk miscellaneous medicines — Red text on white background. Potassium chloride, insulin.'),
  cls('fluid', 'Fluid', 'No class colour', '#8fb8c8', '#0b1a1f',
    'Fluids are covered by the separate national labelling standard for injectable medicines, fluids and lines, not by the syringe label colours above.'),
  cls('device', 'Device', 'No class colour', '#9aa8ac', '#0b1a1f',
    'Devices carry no class colour under this standard.'),
  /* Two classes this site adds. Neither has a colour in the standard we can read, so neither
     claims one: the note says so, and the ink is white on both fills for contrast at chip size
     (5.9:1 and 5.8:1 against white). Magenta and brown are the two hue families the thirteen
     above leave unused, which is what keeps these apart from vasopressor's violet and the
     benzodiazepine orange at a glance. */
  cls('inotrope', 'Inotrope', 'Magenta', '#b0326f', '#ffffff',
    'Inotropes — Magenta. This class has no colour in the standard this palette is built from, so none is claimed: the palette is this site\'s own.'),
  cls('alpha2', 'Alpha-2 sedative', 'Brown', '#8a5a3b', '#ffffff',
    'Alpha-2 sedatives — Brown. This class has no colour in the standard this palette is built from, so none is claimed: the palette is this site\'s own.'),
];

export const classById = (id: string) => CLASSES.find((c) => c.id === id)!;

export type Form = 'ampoule' | 'vial' | 'prefilled syringe' | 'IV bag' | 'giving set' | 'cannula' | '';

export type ShelfItem = {
  id: string;
  kind: 'drug' | 'fluid' | 'device';
  /** the name as it is written on the label */
  name: string;
  generic?: string;
  strength?: string;
  form: Form;
  classId: string;
  /** what it is for, one line, shown in the cabinet */
  use: string;
  /** set for the two drugs the engine can simulate today */
  drugId?: string;
};

export const ITEMS: ShelfItem[] = [
  {
    id: 'noradrenaline', kind: 'drug', name: 'Noradrenaline', generic: 'norepinephrine',
    strength: '4 mg in 250 mL (16 mcg/mL)', form: 'IV bag', classId: 'vasopressor',
    use: 'Vasopressor · first line in septic shock', drugId: 'noradrenaline',
  },
  {
    id: 'adrenaline', kind: 'drug', name: 'Adrenaline', generic: 'epinephrine',
    strength: '1 mg in 1 mL, diluted for infusion', form: 'ampoule', classId: 'vasopressor',
    use: 'Vasopressor · second line, or added to noradrenaline', drugId: 'adrenaline',
  },
  {
    id: 'propofol', kind: 'drug', name: 'Propofol', generic: 'propofol',
    strength: '10 mg/mL (1% emulsion)', form: 'ampoule', classId: 'induction',
    use: 'Sedation · for a ventilated patient who is fighting the tube', drugId: 'propofol',
  },
  {
    id: 'atropine', kind: 'drug', name: 'Atropine', generic: 'atropine sulfate',
    strength: '1 mg in 10 mL (0.1 mg/mL)', form: 'ampoule', classId: 'anticholinergic',
    use: 'Anticholinergic · a slow heart with a falling pressure', drugId: 'atropine',
  },
  {
    id: 'crystalloid', kind: 'fluid', name: 'Balanced crystalloid', generic: 'sodium chloride 0.9% or balanced',
    strength: '500 mL', form: 'IV bag', classId: 'fluid',
    use: 'Volume · at least 30 mL/kg in septic shock', drugId: 'crystalloid',
  },
  {
    id: 'givingset', kind: 'device', name: 'Giving set', strength: 'with anti-free-flow clamp',
    form: 'giving set', classId: 'device', use: 'Line · connects a bag to the cannula',
  },
  {
    id: 'cannula', kind: 'device', name: 'Peripheral cannula', strength: '20 G',
    form: 'cannula', classId: 'device', use: 'Access · a 20 G cannula, sited in the back of the hand',
  },
];

export type Category = {
  id: string;
  /** what this shelf will hold once it is stocked: named, so an empty shelf is a fact and not a gap */
  planned?: string[];
  name: string;
  hint: string;
  classIds: string[];
  /** how many bays the shelf has for this category, filled or not */
  bays: number;
};

/* The cabinet's shape is fixed. Bays that have no referenced item yet are drawn
   empty rather than filled with a plausible-looking name: nothing appears on this
   shelf before its reference is in hand. */
export const CATEGORIES: Category[] = [
  { id: 'pressors', planned: ['an adrenaline infusion'], name: 'Vasopressors', hint: 'Pressure and perfusion', classIds: ['vasopressor'], bays: 8 },
  { id: 'fluids', planned: ['albumin 5%', 'packed red cells'], name: 'Fluids', hint: 'Volume and electrolytes', classIds: ['fluid'], bays: 6 },
  { id: 'sedation', planned: ['morphine', 'midazolam', 'fentanyl', 'ketamine'], name: 'Sedation and analgesia', hint: 'Comfort, and the airway cost of it', classIds: ['induction', 'benzo', 'opioid'], bays: 10 },
  { id: 'reversal', planned: ['naloxone', 'flumazenil'], name: 'Reversal and antidotes', hint: 'Undoing what was given', classIds: ['opioid-antagonist'], bays: 6 },
  { id: 'relaxants', planned: ['suxamethonium', 'rocuronium'], name: 'Muscle relaxants', hint: 'Airway and ventilation', classIds: ['relaxant'], bays: 6 },
  { id: 'cardiac', planned: ['calcium chloride', 'amiodarone infusion'], name: 'Cardiac and anticholinergic', hint: 'Rate, rhythm, secretions', classIds: ['anticholinergic'], bays: 8 },
  { id: 'other', planned: ['heparin'], name: 'Anticoagulants, antiemetics, high-risk', hint: 'Everything else in the cupboard', classIds: ['anticoagulant', 'antiemetic', 'high-risk', 'misc'], bays: 12 },
  { id: 'devices', name: 'Lines and access', hint: 'The things that carry the drug', classIds: ['device'], bays: 8 },
];

export const itemsIn = (cat: Category) => ITEMS.filter((i) => cat.classIds.includes(i.classId));

export const sources = { NE_LABEL, EPI_LABEL, SSC_2021, CRYSTALLOID, NORADRENALINE, ADRENALINE, PROPOFOL, LABEL_STANDARD };
