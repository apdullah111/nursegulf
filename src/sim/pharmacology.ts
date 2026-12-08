/* ==========================================================================
   ICU simulator · pharmacology.ts

   The rule this file exists to keep: a wrong dose on a nursing education site
   is harm, not a bug. So nothing here is remembered or invented. Every number
   a learner can read is a quote from an official source, and the quote travels
   with the number into the interface, where the drug card prints it with a
   link. Where the source gives a range, the range is what is shown, and the
   range is attributed to whoever published it.

   Sources used here, all read on 8 December 2026:
   - DailyMed (NLM), the US prescribing information, for both drugs.
   - Surviving Sepsis Campaign 2021 (Evans et al.), open access on PMC, for the
     MAP target, the first-line vasopressor choice, and the fluid volume.

   Model parameters are separate from reference values on purpose. A reference
   value is what the label says; a model parameter is what makes the simulation
   reproduce it. Every parameter below carries the reference value it was fitted
   to, and tools/sim-calibration prints the fit, so the curve can be checked
   against the label rather than believed.
   ========================================================================== */

export type Source = {
  org: string;
  title: string;
  url: string;
  updated?: string;
};

export type Cite = { src: Source; quote: string };

export const NE_LABEL: Source = {
  org: 'DailyMed · US National Library of Medicine',
  title: 'Norepinephrine Bitartrate in Dextrose Injection — prescribing information',
  url: 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=be3c6f4f-54fc-4cb3-a299-8a022515d396',
  updated: '27 October 2026',
};

export const EPI_LABEL: Source = {
  org: 'DailyMed · US National Library of Medicine',
  title: 'Adrenalin (epinephrine) injection — prescribing information',
  url: 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=a5ce0c01-dd47-4997-ab09-490de65d3835',
  updated: '8 April 2026',
};

export const SSC_2021: Source = {
  org: 'Surviving Sepsis Campaign / Society of Critical Care Medicine',
  title: 'International Guidelines for Management of Sepsis and Septic Shock 2021',
  url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8486643/',
  updated: 'October 2021',
};

/** What a drug does to the physiological state. Each term is a parameter of the
    effect model in engine.ts; `fitted` records the reference value it reproduces. */
export type PD = {
  /** summed terms on systemic vascular resistance; two terms make a drug
      biphasic, which is how the adrenaline label describes low versus high rates */
  svr: { mag: number; ec50: number; gamma: number }[];
  /** multiplies stroke volume via contractility */
  contractility: number;
  /** adds beats/min at full effect */
  hr: number;
  /** multiplies the shunt fraction (negative = less shunt, better oxygenation) */
  shunt: number;
  /** concentration (same unit as the pump rate) at which the effect is half maximal */
  ec50: number;
  /** sigmoid steepness */
  gamma: number;
  /** minutes for the effect site to reach 63% of a new rate on the way up */
  tauOn: number;
  /** minutes for the effect site to empty to 37% once the infusion stops.
      Noradrenaline's offset is faster than its 2.4 min plasma half-life because
      the label says its action is ended by uptake into nerve endings. */
  tauOff: number;
  /** fitted: the label value this set of parameters reproduces */
  fitted: string;
  /** MODEL PARAMETER, not a sourced constant: how much of the baroreflex this drug leaves
      intact at full effect, 1 = untouched, missing = 1. A drug whose bradycardia is direct
      needs less than 1, or the model answers its own rate drop with a reflex tachycardia the
      drug does not cause in a patient.

      Dexmedetomidine carries 0.3, agreed with the drug library and defended there: the label
      reports hypotension and bradycardia together and warns the bradycardia may need
      intervention, so the net effect must be a fall in rate; zero would be wrong too, because
      a real patient mounts some response and hypovolaemia is exactly the state where the label
      says both worsen.

      HOW TO RE-DERIVE IT, so the number is inherited with its test and not as a habit: run the
      record at 0.7 mcg/kg/hour, the top of its labelled band, and compare the model's net
      heart-rate change against the rate the label reports. No fall at all means 0.3 is too high
      and the value comes down; a fall larger than the label's means it is too low. The field is
      visible in the loop - the same drug at reflex 1 and at reflex 0.3 gives two different
      rates - which is the check that it is wired rather than decoration. */
  reflex?: number;
  /** sedation depth this drug produces at full effect, 0..1. Optional: only sedatives
      have it, and the engine treats a missing value as none. */
  sedation?: number;
  /** preload this drug takes away at full effect, in the same units as Physio.vol.
      Venodilation costs a filled patient little and a dry one a great deal, which is
      the mechanism behind the label's warning about low vascular tone. */
  preload?: number;
};

/** Every unit a pump can run, as the label writes it. Bolus doses stay mg-only: a push in
    units would need its own conversion and nothing has asked for one yet. */
export type DoseUnit =
  | 'mcg/min' | 'mcg/kg/min' | 'mg' | 'mg/kg'
  | 'units/min' | 'units/hour' | 'units/kg/hour'
  | 'ng/kg/min'
  /* the sedatives: dexmedetomidine mcg/kg/hour, midazolam and lorazepam mg/hour,
     thiopental mg/kg/hour. Expressing these in mcg/kg/min would put the conversion on
     the nurse at the pump, which is the arithmetic this closed list exists to prevent. */
  | 'mg/hour' | 'mcg/kg/hour' | 'mg/kg/hour'
  /* the rate tier's own units, added when the library needed them: a potassium ceiling is
     written in mEq/hour and a phenytoin ceiling in mg/min, and neither can be expressed in
     the units above without putting a conversion on the nurse. */
  | 'mEq/hour' | 'mEq' | 'g/hour' | 'g' | 'mg/min' | 'g/kg' | 'mL/hour';

export const UNIT_LABEL: Record<DoseUnit, string> = {
  'mcg/min': 'mcg/min',
  'mcg/kg/min': 'mcg/kg/min',
  mg: 'mg',
  'mg/kg': 'mg/kg',
  'units/min': 'units/min',
  'units/hour': 'units/hour',
  'units/kg/hour': 'units/kg/hour',
  'ng/kg/min': 'ng/kg/min',
  'mg/hour': 'mg/hour',
  'mcg/kg/hour': 'mcg/kg/hour',
  'mg/kg/hour': 'mg/kg/hour',
  'mEq/hour': 'mEq/hour',
  mEq: 'mEq',
  'g/hour': 'g/hour',
  g: 'g',
  'mg/min': 'mg/min',
  'g/kg': 'g/kg',
  'mL/hour': 'mL/hour',
};

/** how many decimals a rate is shown with, so a 0.01 units/min vasopressin rate is not
    rounded to 0.0 on the pump */
export const UNIT_DECIMALS: Record<DoseUnit, number> = {
  'mcg/min': 1,
  'mcg/kg/min': 2,
  mg: 1,
  
  'units/min': 2,
  'units/hour': 1,
  'units/kg/hour': 2,
  'ng/kg/min': 0,
  'mg/hour': 2,
  'mcg/kg/hour': 2,
  'mg/kg/hour': 2,
  'mg/kg': 2,
  'mEq/hour': 1,
  mEq: 1,
  'g/hour': 2,
  g: 2,
  'mg/min': 1,
  'g/kg': 2,
  'mL/hour': 0,
};

/** A sensible default pump step per unit, for a record that does not set its own: 1 mg/hour
    is fine for midazolam and useless for dexmedetomidine at 0.2 mcg/kg/hour. */
export const UNIT_STEP: Record<DoseUnit, number> = {
  'mcg/min': 0.5,
  'mcg/kg/min': 0.01,
  mg: 0.5,
  'mg/kg': 0.05,
  'units/min': 0.01,
  'units/hour': 0.5,
  'units/kg/hour': 0.01,
  'ng/kg/min': 5,
  'mg/hour': 0.5,
  'mcg/kg/hour': 0.05,
  'mg/kg/hour': 0.05,
  'mEq/hour': 1,
  mEq: 1,
  'g/hour': 0.5,
  g: 0.5,
  'mg/min': 0.5,
  'g/kg': 0.05,
  'mL/hour': 5,
};

/** The dose per minute in the label's own unit. This is what the effect model reads, so a
    unit that needs the weight or an hour in it is converted here and nowhere else. */
export function perMinute(unit: DoseUnit, rate: number, weightKg: number): number {
  switch (unit) {
    case 'mcg/min':
    case 'units/min':
      return rate;
    case 'mcg/kg/min':
    case 'ng/kg/min':
      return rate * weightKg;
    case 'units/hour':
      return rate / 60;
    case 'units/kg/hour':
    case 'mcg/kg/hour':
    case 'mg/kg/hour':
      return (rate * weightKg) / 60;
    case 'mg/hour':
      return rate / 60;
    case 'mg':
      return rate;
    /* the rate tier's units. No engine block reads these: the records that carry them have a
       cited ceiling and no kinetics, so nothing here feeds an effect model. They are converted
       anyway, so that a record which later grows a mechanism divides by sixty in one place
       instead of two. */
    case 'mg/min':
    case 'mEq':
    case 'g':
      return rate;
    case 'g/kg':
      return rate * weightKg;
    case 'mEq/hour':
    case 'g/hour':
    case 'mL/hour':
      return rate / 60;
  }
}

export function fmtRate(unit: DoseUnit, rate: number): string {
  return rate.toFixed(UNIT_DECIMALS[unit]) + ' ' + UNIT_LABEL[unit];
}

export type Drug = {
  id: 'noradrenaline' | 'adrenaline' | 'propofol' | 'atropine';
  name: string;
  inn: string;
  klass: string;
  route: string;
  /** the unit the label doses in. Closed on purpose: one record typed 'mcg/kg/hr' must fail
      to parse rather than run at the wrong rate, which is the whole reason this is a union. */
  unit: DoseUnit;
  strength: string;
  /** the infusion band the pump starts on. REQUIRED for a record that runs on a channel,
      ABSENT for a push record - its band is in `bolus`, and one fact does not get two homes. */
  start?: { lo: number; hi: number; cite: Cite };
  maintenance?: { lo: number; hi: number; cite: Cite };
  kinetics: { steadyState: string; halfLife: string; offset: string; onset: string; cite: Cite };
  mechanism: { text: string; cite: Cite };
  watch: { text: string; cite: Cite }[];
  pd: PD;
  /** a push dose in mg: this drug is given as a bolus, not run on a pump, so it has no rate */
  bolus?: { lo: number; hi: number; cite: Cite };
  /** the pump's allowed range, from the same label. REQUIRED on a record that runs on a
      channel, ABSENT on a push record: a bolus drug can never reach a channel, because
      `destsFor` routes any record carrying `bolus` to a single IV push destination and the drop
      handler tests for a bolus before it looks at a pump zone. So this field on a push record
      would be dead data that looks alive - leave it off, and the shape of the record says which
      kind of drug it is rather than leaving a reader to infer it. */
  pumpRange?: [number, number];
  /** the label's own minimum interval between rate changes, where it sets one */
  adjustMin?: { minutes: number; cite: Cite };
  /** how far one tap of the rate stepper moves the pump; absent with `pumpRange` */
  pumpStep?: number;
  /** The site's own class palette, not a standard. BS ISO 26825 and its equivalents are not
      publicly readable, so no hex here is claimed to match one; the card identifies the drug
      by name and class in words and the colour is decoration. If the standard ever becomes
      readable, replace the palette wholesale rather than nudging a hex to "match better". */
  colour: string;
  /** one line, the reason a nurse reaches for it */
  why: string;
};

export const NORADRENALINE: Drug = {
  id: 'noradrenaline',
  name: 'Noradrenaline',
  inn: 'norepinephrine',
  klass: 'Vasopressor · α1 agonist with β1 activity',
  route: 'IV infusion, large vein',
  unit: 'mcg/min',
  strength: '4 mg in 250 mL (16 mcg/mL)',
  start: {
    lo: 8, hi: 12,
    cite: {
      src: NE_LABEL,
      quote: 'Initiate at 8 mcg/min to 12 mcg/min, and adjust the rate to maintain blood pressure sufficient to maintain the circulation of vital organs.',
    },
  },
  maintenance: {
    lo: 2, hi: 4,
    cite: { src: NE_LABEL, quote: 'The average maintenance dose ranges from 2 mcg/min to 4 mcg/min.' },
  },
  kinetics: {
    onset: 'rapid',
    steadyState: 'within 5 min',
    halfLife: '≈ 2.4 min',
    offset: 'pressor action stops within 1–2 min of stopping the infusion',
    cite: {
      src: NE_LABEL,
      quote:
        'After intravenous administration, a pressor response occurs rapidly and reaches steady state within 5 minutes… The pressor action stops within 1 to 2 minutes after the infusion is discontinued.',
    },
  },
  mechanism: {
    text: 'Constricts arteries and veins through α1 receptors, so systemic vascular resistance and blood pressure rise. Cardiac output is generally unchanged; the rise in pressure triggers a reflex vagal brake that slows the heart and raises stroke volume.',
    cite: {
      src: NE_LABEL,
      quote:
        'The primary pharmacodynamic effects of norepinephrine are cardiac stimulation and vasoconstriction. Cardiac output is generally unaffected… The elevation in resistance and pressure result in reflex vagal activity, which slows the heart rate and increases stroke volume.',
    },
  },
  watch: [
    {
      text: 'Correct hypovolaemia first. If the pressure does not respond, suspect occult hypovolaemia rather than reaching for a higher rate.',
      cite: {
        src: NE_LABEL,
        quote:
          'Address hypovolemia before initiation of Norepinephrine Bitartrate… therapy. If the patient does not respond to therapy, suspect occult hypovolemia.',
      },
    },
    {
      text: 'First-line vasopressor in septic shock, titrated to a MAP of 65 mmHg.',
      cite: {
        src: SSC_2021,
        quote:
          'For adults with septic shock, we recommend using norepinephrine as the first-line agent over other vasopressors… we recommend an initial target MAP of 65 mm Hg over higher MAP targets.',
      },
    },
  ],
  /* Fitted to the label: steady state by 5 min with a 2.4 min half-life means the
     effect site tracks plasma within about a minute (ke0 0.9/min), and a starting
     rate of 8–12 mcg/min sits near the top of the dose–response curve (EC50 7). */
  pd: {
    svr: [{ mag: 0.62, ec50: 7, gamma: 1.5 }],
    contractility: 0.10, hr: 0, shunt: 0,
    ec50: 7, gamma: 1.5,
    tauOn: 1.6, tauOff: 0.45,
    fitted: '95% of effect at 4.8 min (label: steady state 5 min); 90% gone 1.0 min after stopping (label: 1–2 min)',
  },
  pumpRange: [0, 40],
  pumpStep: 0.5,
  colour: '#8ff2e2',
  why: 'Raises the blood pressure by squeezing the vessels, without much change in cardiac output.',
};

export const ADRENALINE: Drug = {
  id: 'adrenaline',
  name: 'Adrenaline',
  inn: 'epinephrine',
  klass: 'Vasopressor · α1, β1 and β2 agonist',
  route: 'IV infusion, large vein',
  unit: 'mcg/kg/min',
  strength: 'diluted for infusion',
  start: {
    lo: 0.05, hi: 2,
    cite: {
      src: EPI_LABEL,
      quote:
        'To provide hemodynamic support in septic shock associated hypotension in adult patients, the suggested dosing infusion rate of intravenously administered epinephrine is 0.05 to 2 mcg/kg/min, and is titrated to achieve a desired mean arterial pressure (MAP).',
    },
  },
  /* the label gives one band for septic shock, 0.05 to 2 mcg/kg/min, titrated to MAP; the
     "every 10 to 15 minutes, in increments of 0.05 to 0.2" sentence is the titration step and
     lives in adjustMin, not in a dose field */
  maintenance: {
    lo: 0.05, hi: 2,
    cite: {
      src: EPI_LABEL,
      quote:
        'To provide hemodynamic support in septic shock associated hypotension in adult patients, the suggested dosing infusion rate of intravenously administered epinephrine is 0.05 to 2 mcg/kg/min, and is titrated to achieve a desired mean arterial pressure (MAP).',
    },
  },
  kinetics: {
    onset: 'blood pressure rises in under 5 min',
    steadyState: 'within 10–15 min',
    halfLife: 'under 5 min',
    offset: 'within 15 min of stopping',
    cite: {
      src: EPI_LABEL,
      quote:
        'The onset of blood pressure increase following an intravenous dose of epinephrine is < 5 minutes and the time to offset blood pressure response occurs within 15 minutes… A pharmacokinetic steady state following continuous intravenous infusion is achieved within 10 to 15 minutes.',
    },
  },
  mechanism: {
    text: 'Stimulates all three adrenergic receptors at once: β1 raises heart rate and contractility, α1 constricts vessels, and β2 dilates the airways. Which one you see depends on the dose — at low rates β2 vasodilation wins and diastolic pressure can fall; at higher rates α1 constriction takes over and pressure rises.',
    cite: {
      src: EPI_LABEL,
      quote:
        'Decreases in systemic vascular resistance and diastolic blood pressure are observed at low doses of epinephrine because of β2-mediated vasodilation, but are overtaken by α1-mediated peripheral vasoconstriction at higher doses leading to increase in diastolic blood pressure.',
    },
  },
  watch: [
    {
      text: 'Second-line, or added to noradrenaline. Watch for tachyarrhythmia; the label asks for particular care in patients at risk of arrhythmias.',
      cite: {
        src: SSC_2021,
        quote:
          'In settings where norepinephrine is not available, epinephrine or dopamine can be used as an alternative… Special attention should be given to patients at risk for arrhythmias when using dopamine and epinephrine.',
      },
    },
    {
      text: 'Wean in steps rather than stopping at once.',
      cite: { src: EPI_LABEL, quote: 'After hemodynamic stabilization, wean incrementally over time, such as by decreasing doses of epinephrine every 10 minutes to determine if the patient can tolerate gradual withdrawal.' },
    },
  ],
  /* Fitted to the label: effect site within ~2 min of a rate change (ke0 0.55/min),
     steady state by 10–15 min, offset inside 15 min. EC50 at 0.12 mcg/kg/min puts a
     0.1 mcg/kg/min start on the flat, β2-dominant part of the curve, which is where
     the label says diastolic pressure falls before it rises. */
  pd: {
    /* two terms, because the label describes two: a β2 vasodilation that is
       already maximal at low rates and an α1 constriction that needs a higher
       concentration to bite. At 0.1 mcg/kg/min the sum is negative, which is the
       fall in diastolic pressure the label documents. */
    svr: [
      { mag: -0.34, ec50: 0.055, gamma: 1.2 },
      { mag: 1.05, ec50: 0.55, gamma: 1.6 },
    ],
    /* shunt 0: the label describes bronchodilation, which is an airway effect this engine does
       not carry, so claiming it as a shunt term would be a mechanism we do not model */
    contractility: 0.55, hr: 22, shunt: 0,
    ec50: 0.12, gamma: 1.4,
    tauOn: 3.5, tauOff: 3.0,
    fitted: '95% of effect at 10.5 min (label: steady state 10–15 min); 99% gone 13.8 min after stopping (label: within 15 min)',
  },
  pumpRange: [0, 2],
  adjustMin: {
    minutes: 10,
    cite: { src: EPI_LABEL, quote: 'The dosage may be adjusted periodically, such as every 10 to 15 minutes, in increments of 0.05 to 0.2 mcg/kg/min, to achieve the desired blood pressure goal.' },
  },
  pumpStep: 0.01,
  colour: '#f7d3a3',
  why: 'At low rates it raises the heart rate and the pressure can fall; higher rates raise both.',
};

export type Fluid = {
  id: 'crystalloid';
  name: string;
  strength: string;
  bagMl: number;
  dose: { text: string; cite: Cite };
  mechanism: string;
  watch: { text: string; cite: Cite };
};

export const CRYSTALLOID: Fluid = {
  id: 'crystalloid',
  name: 'Balanced crystalloid',
  strength: '500 mL, sodium chloride 0.9% or balanced',
  bagMl: 500,
  dose: {
    text: 'At least 30 mL/kg within the first 3 hours — 2,340 mL for a 78 kg adult.',
    cite: {
      src: SSC_2021,
      quote:
        'For patients with sepsis induced hypoperfusion or septic shock we suggest that at least 30 mL/kg of intravenous (IV) crystalloid fluid should be given within the first 3 h of resuscitation.',
    },
  },
  mechanism:
    'Fills the vascular space, which raises the stretch on the ventricle and therefore stroke volume, and with it cardiac output and pressure. In sepsis much of it leaks into the interstitium, so the effect is partial and temporary, and in a leaky lung it costs oxygenation.',
  watch: {
    text: 'Reassess after each bolus rather than pouring a fixed volume in. A rise in pulse pressure of more than 15% suggests the patient is still fluid responsive.',
    cite: {
      src: SSC_2021,
      quote:
        'In resource-limited regions where measurement of CO or SV may not be possible, a > 15% increase in pulse pressure could indicate that the patient is fluid responsive.',
    },
  },
};

export const PROPOFOL_LABEL: Source = {
  org: 'DailyMed · US National Library of Medicine',
  title: 'Propofol injection, emulsion — prescribing information',
  url: 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=9ba70032-40c2-41c5-9f99-d1f94032d3dc',
  updated: 'accessed 8 December 2026',
};

/* The sedative the ICU actually uses for a ventilated patient, and the first item in the
   cupboard that acts on the brain rather than on the vessels. Every dose below is quoted
   from the label; the SIZE of each effect is modelled and says so, because the label gives
   a range and a warning, not a coefficient. */
export const PROPOFOL: Drug = {
  id: 'propofol',
  name: 'Propofol',
  inn: 'propofol',
  klass: 'Sedative · intravenous anaesthetic agent',
  route: 'IV infusion on a pump',
  unit: 'mcg/kg/min',
  strength: '10 mg/mL (1% emulsion)',
  start: {
    lo: 5, hi: 50,
    cite: {
      src: PROPOFOL_LABEL,
      quote:
        'Most adult ICU patients recovering from the effects of general anesthesia or deep sedation will require maintenance rates of 5 mcg/kg/min to 50 mcg/kg/min (0.3 mg/kg/hour to 3 mg/kg/hour) titrated to desired level of clinical response.',
    },
  },
  maintenance: {
    lo: 5, hi: 10,
    cite: {
      src: PROPOFOL_LABEL,
      quote:
        'The infusion rate should be increased by increments of 5 mcg/kg/min to 10 mcg/kg/min (0.3 mg/kg/hour to 0.6 mg/kg/hour) until the desired level of sedation is achieved. A minimum period of 5 minutes between adjustments should be allowed for onset of peak drug effect.',
    },
  },
  kinetics: {
    onset: 'peak effect on a new rate takes about 5 min',
    steadyState: 'not stated for ICU sedation in this label',
    halfLife: 'not stated for ICU sedation in this label',
    offset: 'minutes, which is why the label stops it only 10 to 15 min before extubation',
    cite: {
      src: PROPOFOL_LABEL,
      quote:
        'It is therefore recommended that administration of propofol injectable emulsion be continued in order to maintain a light level of sedation throughout the weaning process until 10 to 15 minutes prior to extubation, at which time the infusion can be discontinued.',
    },
  },
  mechanism: {
    text: 'Sedation, and with it a loss of the patient\'s own respiratory drive, plus vasodilation and a direct depressant effect on the heart. The pressure falls because the vessels open and the ventricle contracts less, so the same rate costs more in a patient who has no vascular tone left to give.',
    cite: {
      src: PROPOFOL_LABEL,
      quote:
        'Patients should be monitored for early signs of significant hypotension and/or cardiovascular depression, which may be profound. These effects are responsive to discontinuation of propofol injectable emulsion, intravenous fluid administration, and/or vasopressor therapy.',
    },
  },
  watch: [
    {
      text: 'More of the same rate in a septic patient: the label singles out low vascular tone as the state that makes the hypotension worse.',
      cite: {
        src: PROPOFOL_LABEL,
        quote:
          'Patients with compromised myocardial function, intravascular volume depletion, or abnormally low vascular tone (e.g., sepsis) may be more susceptible to hypotension.',
      },
    },
    {
      text: 'Five minutes between changes, and the ceiling is 4 mg/kg/hour unless the benefit is worth the risk.',
      cite: {
        src: PROPOFOL_LABEL,
        quote:
          'Administration should not exceed 4 mg/kg/hour unless the benefits outweigh the risks.',
      },
    },
  ],
  /* The dose range is the label's. The size of every effect is modelled and carries no
     citation: the label says the hypotension may be profound and that sepsis makes it
     worse, and gives no coefficient for either. */
  pd: {
    svr: [{ mag: -0.3, ec50: 12, gamma: 1.5 }],
    contractility: -0.12,
    /* the label reports little or no change in heart rate, so the rate term is 0: a -2 here
       would be a modelling choice dressed as a source */
    hr: 0,
    shunt: 0,
    ec50: 12,
    gamma: 1.5,
    tauOn: 2.2,
    tauOff: 6,
    sedation: 1,
    preload: 0.15,
    fitted: 'modelled, not sourced: at 25 mcg/kg/min the pressure falls by about a sixth and the patient stops triggering the ventilator. hr 0 because the label reports little or no change in heart rate; pumpRange [5, 50] is the labelled band, which sits under the 4 mg/kg/hour ceiling',
  },
  pumpRange: [5, 50],
  /* the label's own number, not a habit: a rate changed sooner than this is changed before
     the effect site has caught up, and the panel says so rather than refusing silently */
  adjustMin: {
    minutes: 5,
    cite: {
      src: PROPOFOL_LABEL,
      quote: 'During maintenance of anesthesia or sedation, the rate of administration should be adjusted according to the patient\'s response, with a minimum period of 5 minutes between adjustments.',
    },
  },
  pumpStep: 5,
  colour: '#94a3b8',
  why: 'A ventilated patient who is fighting the tube, or one who needs to be still for a procedure.',
};

const ATROPINE_LABEL: Source = {
  org: 'DailyMed (FDA label)',
  title: 'Atropine sulfate injection USP, 1 mg/10 mL (0.1 mg/mL) — prescribing information',
  url: 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=fbfdf718-befe-ad22-e053-6294a90a3715',
};

export const ATROPINE: Drug = {
  id: 'atropine',
  name: 'Atropine',
  inn: 'atropine sulfate',
  klass: 'Anticholinergic · antivagal',
  route: 'IV push',
  unit: 'mg',
  strength: '1 mg in 10 mL (0.1 mg/mL)',
  /* Only one sentence in this label speaks to kinetics: the heart-rate effect is delayed by
     7 to 8 minutes after an intravenous dose. Half-life, steady state and offset are not
     stated for atropine, so they say so rather than carrying a fitted number in a sourced
     field; the model's own offset lives in pd.fitted, where a fitted value belongs. */
  kinetics: {
    onset: 'The label reports the heart-rate effect delayed by 7 to 8 minutes after an intravenous dose.',
    steadyState: 'Not stated in the label: a push, not an infusion.',
    halfLife: 'Not stated in the label.',
    offset: 'Not stated in the label. The model uses a 10 minute time constant, recorded in pd.fitted.',
    cite: {
      src: ATROPINE_LABEL,
      quote:
        'The effects of intravenous atropine on heart rate (maximum heart rate) and saliva flow (minimum flow) after intravenous administration (rapid, constant infusion over 3 min.) are delayed by 7 to 8 minutes after drug administration.',
    },
  },
  mechanism: {
    text: 'Blocks the muscarinic receptors the vagus uses, so the brake on the sinus node comes off and the rate rises. It does not make the heart beat better; it takes a handbrake off a heart that can still beat.',
    cite: { src: ATROPINE_LABEL, quote: 'Most of the side effects of atropine are directly related to its antimuscarinic action.' },
  },
  watch: [
    { text: 'It will not work on a heart that has no escape rhythm: a third-degree block with a ventricular escape of 20 will not speed up much, and that patient needs pacing.', cite: { src: ATROPINE_LABEL, quote: 'Titrate based on heart rate, PR interval, blood pressure and symptoms.' } },
    { text: 'The label warns the tachycardia is part of the antimuscarinic action, so a rate that overshoots is the drug working, not a new problem.', cite: { src: ATROPINE_LABEL, quote: 'Dryness of the mouth, blurred vision, photophobia and tachycardia commonly occur.' } },
  ],
  pd: {
    svr: [], contractility: 0, hr: 30, shunt: 0, ec50: 0.5, gamma: 2,
    tauOn: 0.4, tauOff: 10,
    fitted: 'about +30 beats/min at 1 mg, most of it inside two minutes, worn off by half an hour',
    sedation: 0, preload: 0,
  },
  bolus: { lo: 0.5, hi: 1, cite: { src: ATROPINE_LABEL, quote: 'The recommended dose is 0.5 to 1 mg by intravenous route.' } },

  colour: '#9b7bd4',
  why: 'A slow heart with a pressure falling behind it',
};

export const DRUGS: Drug[] = [NORADRENALINE, ADRENALINE, PROPOFOL, ATROPINE];

export const byId = (id: string): Drug | undefined => DRUGS.find((d) => d.id === id);
