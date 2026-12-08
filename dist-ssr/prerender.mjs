import { jsxs, jsx, Fragment } from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { IconChevronRight, IconArrowRight, IconMapPin, IconArrowLeft, IconCheck, IconClock, IconAlertTriangle, IconBriefcase, IconSchool, IconUser, IconListCheck, IconChartBar, IconNotes, IconBook, IconLayersLinked, IconTarget, IconDroplet, IconLeaf, IconBrain, IconShieldCheck, IconActivity, IconPill, IconUsers, IconHeart, IconBabyCarriage, IconStethoscope, IconSearch, IconX, IconRefresh, IconDownload } from "@tabler/icons-react";
import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import "react-dom";
const DESTINATIONS = [
  {
    code: "SA",
    name: "Saudi Arabia",
    route: "SCFHS classification, then the SNLE",
    documented: true,
    note: "Scored against the SCFHS classification file as this site documents it, and against what the postings we can read actually ask for."
  },
  {
    code: "AE",
    name: "United Arab Emirates",
    route: "DHA or DOH licensing",
    documented: false,
    note: "DHA and DOH licensing is not documented on this site yet, so the licensing checks do not run. Everything else is scored against what the UAE postings we can read actually ask for."
  },
  {
    code: "QA",
    name: "Qatar",
    route: "QCHP registration",
    documented: false,
    note: "QCHP licensing is not documented on this site yet, so the licensing checks do not run."
  },
  {
    code: "GB",
    name: "United Kingdom",
    route: "NMC registration",
    documented: false,
    note: "No pathway page yet. Scored against what the UK postings in the feed actually ask for."
  },
  {
    code: "SG",
    name: "Singapore",
    route: "Singapore Nursing Board registration",
    documented: false,
    note: "No pathway page yet. Scored against what the Singapore postings in the feed actually ask for."
  }
];
const SA_REQUIREMENTS = [
  {
    id: "sa_qualification_line",
    label: "The nursing qualification, with graduation date and specialisation",
    severity: "blocker",
    test: (p) => p.education.hasDegree && p.education.hasGraduationDate && p.education.hasSpecialisation,
    missing: (p) => {
      const parts = [];
      if (!p.education.hasDegree) parts.push("the degree itself, with the awarding university");
      if (!p.education.hasGraduationDate) parts.push("the graduation date");
      if (!p.education.hasSpecialisation) parts.push("the title and specialisation of the degree");
      return parts;
    },
    where: "Education",
    citation: "SCFHS classification file: the official qualification with date of issue, graduation date, title and specialisation.",
    why: "This is the line DataFlow verifies first. If the date or the exact degree title is missing, the verification stops before it starts."
  },
  {
    id: "sa_academic_record",
    label: "Clinical training detail from the nursing programme",
    severity: "gap",
    test: (p) => p.education.hasClinicalTraining,
    missing: () => ["a line on the clinical placements or supervised practice hours in the programme"],
    where: "Education",
    citation: "SCFHS classification file: the academic record, including a programme description with clinical training detail.",
    why: "Classification cannot run on the certificate alone. The clinical training detail is what makes the academic record complete."
  },
  {
    id: "sa_home_licence",
    label: "Home-country practice licence, with its number",
    severity: "blocker",
    test: (p) => p.certificates.some((c) => c.id === "reg_moh_eg") || /\blicen[cs]e\s*(no|number|#)/i.test(p.text),
    missing: () => ["the Egyptian practice licence: issuing body, licence number, issue and expiry dates"],
    where: "Licences",
    citation: "SCFHS classification file: the home-country licence with a verification letter. DataFlow verifies the licence inside the nursing package.",
    why: "Without it the file runs as the fresh-graduate, degree-only DataFlow package, which costs more and proves less. If you hold no licence yet, say that in one line instead of leaving the section out."
  },
  {
    id: "sa_experience_year",
    label: "At least one year of professional experience, shown with dates",
    severity: "blocker",
    test: (p) => p.experience.months >= 12,
    missing: (p) => [p.experience.months > 0 ? `the rest of the year: the CV dates about ${p.experience.months} months, and classification for non-Saudis needs twelve` : "a dated experience section: employer, job title, and month and year for start and end"],
    where: "Experience",
    citation: "SCFHS professional classification: at least one year of professional experience for non-Saudis, evidenced by an experience letter.",
    why: "This is the one hard gate on experience in the Saudi route. The SNLE can be sat before it; classification cannot."
  },
  {
    id: "sa_employer_dates",
    label: "Every employer with month-level dates and a job title",
    severity: "gap",
    test: (p) => p.experience.employers.length > 0 && p.experience.employers.every((e) => e.hasMonthDates && e.hasTitle),
    missing: (p) => {
      if (!p.experience.employers.length) return ["one entry per employer, each with a job title and month and year dates"];
      const bad = p.experience.employers.filter((e) => !e.hasMonthDates || !e.hasTitle);
      return bad.slice(0, 4).map((e) => `month-level dates and a job title for "${e.heading.slice(0, 60)}"`);
    },
    where: "Experience",
    citation: "SCFHS asks for an experience letter and an employment identification letter issued within three months; both are drawn from the CV record.",
    why: "Year-only dates force the employer to guess, and the letter has to match the CV exactly."
  },
  {
    id: "sa_specialty_shown",
    label: "A named clinical area that matches the role you want",
    severity: "gap",
    test: (p) => p.experience.clusters.length > 0,
    missing: () => ['the clinical area in the job title or the first line of each role, for example "Staff Nurse, Medical ICU"'],
    where: "Experience",
    citation: "SCFHS classifies into a category and a specialty, and the employment letter has to name the specialty.",
    why: 'Four years of "Staff Nurse" with no area gives the classifier nothing to place.'
  },
  {
    id: "sa_name_consistency",
    label: "Name written once, in full, the way the passport writes it",
    severity: "minor",
    test: (p) => Boolean(p.identity.name) && p.identity.nameConsistent,
    missing: () => ["the full name at the top of the CV in the same form as the passport, with no shortened version"],
    where: "Header",
    citation: "Prometric admits a candidate only when the scheduling permit and the passport match exactly; DataFlow treats a name mismatch as a discrepancy.",
    why: "A name mismatch is a documented DataFlow discrepancy, and at the test centre it means no admission."
  },
  {
    id: "sa_contact",
    label: "Email and a phone number in international form",
    severity: "gap",
    test: (p) => Boolean(p.identity.email) && p.identity.phoneInternational,
    missing: (p) => {
      const out = [];
      if (!p.identity.email) out.push("a professional email address");
      if (!p.identity.phoneInternational) out.push("the phone number in international form, +20 for an Egyptian number");
      return out;
    },
    where: "Header",
    citation: "Practical requirement: a licensing body and an employer outside the country both have to reach the candidate.",
    why: "A number written 01xxxxxxxxx cannot be dialled from Riyadh."
  }
];
const SA_NOTES = [
  "SCFHS does not list IELTS, TOEFL, OET or STEP as a condition of classification, registration, eligibility or the SNLE. Do not add an English certificate for SCFHS. If an employer asks for one, that is the employer asking.",
  "DataFlow does not require attested or apostilled documents for primary source verification. Embassy legalisation belongs to the visa stage, not to the SCFHS file.",
  "The verification report has to be in the file before classification. It cannot be promised for later.",
  "Registration, the licence itself, needs lawful residence in the Kingdom. It comes after the job offer, not before."
];
const NE_LABEL = {
  org: "DailyMed · US National Library of Medicine",
  title: "Norepinephrine Bitartrate in Dextrose Injection — prescribing information",
  url: "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=be3c6f4f-54fc-4cb3-a299-8a022515d396",
  updated: "27 October 2026"
};
const EPI_LABEL = {
  org: "DailyMed · US National Library of Medicine",
  title: "Adrenalin (epinephrine) injection — prescribing information",
  url: "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=a5ce0c01-dd47-4997-ab09-490de65d3835",
  updated: "8 April 2026"
};
const SSC_2021 = {
  org: "Surviving Sepsis Campaign / Society of Critical Care Medicine",
  title: "International Guidelines for Management of Sepsis and Septic Shock 2021",
  url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8486643/",
  updated: "October 2021"
};
const NORADRENALINE = {
  id: "noradrenaline",
  name: "Noradrenaline",
  inn: "norepinephrine",
  klass: "Vasopressor · α1 agonist with β1 activity",
  route: "IV infusion, large vein",
  unit: "mcg/min",
  strength: "4 mg in 250 mL (16 mcg/mL)",
  start: {
    lo: 8,
    hi: 12,
    cite: {
      src: NE_LABEL,
      quote: "Initiate at 8 mcg/min to 12 mcg/min, and adjust the rate to maintain blood pressure sufficient to maintain the circulation of vital organs."
    }
  },
  maintenance: {
    lo: 2,
    hi: 4,
    cite: { src: NE_LABEL, quote: "The average maintenance dose ranges from 2 mcg/min to 4 mcg/min." }
  },
  kinetics: {
    onset: "rapid",
    steadyState: "within 5 min",
    halfLife: "≈ 2.4 min",
    offset: "pressor action stops within 1–2 min of stopping the infusion",
    cite: {
      src: NE_LABEL,
      quote: "After intravenous administration, a pressor response occurs rapidly and reaches steady state within 5 minutes… The pressor action stops within 1 to 2 minutes after the infusion is discontinued."
    }
  },
  mechanism: {
    text: "Constricts arteries and veins through α1 receptors, so systemic vascular resistance and blood pressure rise. Cardiac output is generally unchanged; the rise in pressure triggers a reflex vagal brake that slows the heart and raises stroke volume.",
    cite: {
      src: NE_LABEL,
      quote: "The primary pharmacodynamic effects of norepinephrine are cardiac stimulation and vasoconstriction. Cardiac output is generally unaffected… The elevation in resistance and pressure result in reflex vagal activity, which slows the heart rate and increases stroke volume."
    }
  },
  watch: [
    {
      text: "Correct hypovolaemia first. If the pressure does not respond, suspect occult hypovolaemia rather than reaching for a higher rate.",
      cite: {
        src: NE_LABEL,
        quote: "Address hypovolemia before initiation of Norepinephrine Bitartrate… therapy. If the patient does not respond to therapy, suspect occult hypovolemia."
      }
    },
    {
      text: "First-line vasopressor in septic shock, titrated to a MAP of 65 mmHg.",
      cite: {
        src: SSC_2021,
        quote: "For adults with septic shock, we recommend using norepinephrine as the first-line agent over other vasopressors… we recommend an initial target MAP of 65 mm Hg over higher MAP targets."
      }
    }
  ],
  /* Fitted to the label: steady state by 5 min with a 2.4 min half-life means the
     effect site tracks plasma within about a minute (ke0 0.9/min), and a starting
     rate of 8–12 mcg/min sits near the top of the dose–response curve (EC50 7). */
  pd: {
    svr: [{ mag: 0.62, ec50: 7, gamma: 1.5 }],
    contractility: 0.1,
    hr: 0,
    shunt: 0,
    ec50: 7,
    gamma: 1.5,
    tauOn: 1.6,
    tauOff: 0.45,
    fitted: "95% of effect at 4.8 min (label: steady state 5 min); 90% gone 1.0 min after stopping (label: 1–2 min)"
  },
  pumpRange: [0, 40],
  pumpStep: 0.5,
  colour: "#8ff2e2",
  why: "Raises the blood pressure by squeezing the vessels, without much change in cardiac output."
};
const ADRENALINE = {
  id: "adrenaline",
  name: "Adrenaline",
  inn: "epinephrine",
  klass: "Vasopressor · α1, β1 and β2 agonist",
  route: "IV infusion, large vein",
  unit: "mcg/kg/min",
  strength: "diluted for infusion",
  start: {
    lo: 0.05,
    hi: 2,
    cite: {
      src: EPI_LABEL,
      quote: "To provide hemodynamic support in septic shock associated hypotension in adult patients, the suggested dosing infusion rate of intravenously administered epinephrine is 0.05 to 2 mcg/kg/min, and is titrated to achieve a desired mean arterial pressure (MAP)."
    }
  },
  /* the label gives one band for septic shock, 0.05 to 2 mcg/kg/min, titrated to MAP; the
     "every 10 to 15 minutes, in increments of 0.05 to 0.2" sentence is the titration step and
     lives in adjustMin, not in a dose field */
  maintenance: {
    lo: 0.05,
    hi: 2,
    cite: {
      src: EPI_LABEL,
      quote: "To provide hemodynamic support in septic shock associated hypotension in adult patients, the suggested dosing infusion rate of intravenously administered epinephrine is 0.05 to 2 mcg/kg/min, and is titrated to achieve a desired mean arterial pressure (MAP)."
    }
  },
  kinetics: {
    onset: "blood pressure rises in under 5 min",
    steadyState: "within 10–15 min",
    halfLife: "under 5 min",
    offset: "within 15 min of stopping",
    cite: {
      src: EPI_LABEL,
      quote: "The onset of blood pressure increase following an intravenous dose of epinephrine is < 5 minutes and the time to offset blood pressure response occurs within 15 minutes… A pharmacokinetic steady state following continuous intravenous infusion is achieved within 10 to 15 minutes."
    }
  },
  mechanism: {
    text: "Stimulates all three adrenergic receptors at once: β1 raises heart rate and contractility, α1 constricts vessels, and β2 dilates the airways. Which one you see depends on the dose — at low rates β2 vasodilation wins and diastolic pressure can fall; at higher rates α1 constriction takes over and pressure rises.",
    cite: {
      src: EPI_LABEL,
      quote: "Decreases in systemic vascular resistance and diastolic blood pressure are observed at low doses of epinephrine because of β2-mediated vasodilation, but are overtaken by α1-mediated peripheral vasoconstriction at higher doses leading to increase in diastolic blood pressure."
    }
  },
  watch: [
    {
      text: "Second-line, or added to noradrenaline. Watch for tachyarrhythmia; the label asks for particular care in patients at risk of arrhythmias.",
      cite: {
        src: SSC_2021,
        quote: "In settings where norepinephrine is not available, epinephrine or dopamine can be used as an alternative… Special attention should be given to patients at risk for arrhythmias when using dopamine and epinephrine."
      }
    },
    {
      text: "Wean in steps rather than stopping at once.",
      cite: { src: EPI_LABEL, quote: "After hemodynamic stabilization, wean incrementally over time, such as by decreasing doses of epinephrine every 10 minutes to determine if the patient can tolerate gradual withdrawal." }
    }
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
      { mag: 1.05, ec50: 0.55, gamma: 1.6 }
    ],
    /* shunt 0: the label describes bronchodilation, which is an airway effect this engine does
       not carry, so claiming it as a shunt term would be a mechanism we do not model */
    contractility: 0.55,
    hr: 22,
    shunt: 0,
    ec50: 0.12,
    gamma: 1.4,
    tauOn: 3.5,
    tauOff: 3,
    fitted: "95% of effect at 10.5 min (label: steady state 10–15 min); 99% gone 13.8 min after stopping (label: within 15 min)"
  },
  pumpRange: [0, 2],
  adjustMin: {
    minutes: 10,
    cite: { src: EPI_LABEL, quote: "The dosage may be adjusted periodically, such as every 10 to 15 minutes, in increments of 0.05 to 0.2 mcg/kg/min, to achieve the desired blood pressure goal." }
  },
  pumpStep: 0.01,
  colour: "#f7d3a3",
  why: "At low rates it raises the heart rate and the pressure can fall; higher rates raise both."
};
const PROPOFOL_LABEL = {
  org: "DailyMed · US National Library of Medicine",
  title: "Propofol injection, emulsion — prescribing information",
  url: "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=9ba70032-40c2-41c5-9f99-d1f94032d3dc",
  updated: "accessed 8 December 2026"
};
const PROPOFOL = {
  id: "propofol",
  name: "Propofol",
  inn: "propofol",
  klass: "Sedative · intravenous anaesthetic agent",
  route: "IV infusion on a pump",
  unit: "mcg/kg/min",
  strength: "10 mg/mL (1% emulsion)",
  start: {
    lo: 5,
    hi: 50,
    cite: {
      src: PROPOFOL_LABEL,
      quote: "Most adult ICU patients recovering from the effects of general anesthesia or deep sedation will require maintenance rates of 5 mcg/kg/min to 50 mcg/kg/min (0.3 mg/kg/hour to 3 mg/kg/hour) titrated to desired level of clinical response."
    }
  },
  maintenance: {
    lo: 5,
    hi: 10,
    cite: {
      src: PROPOFOL_LABEL,
      quote: "The infusion rate should be increased by increments of 5 mcg/kg/min to 10 mcg/kg/min (0.3 mg/kg/hour to 0.6 mg/kg/hour) until the desired level of sedation is achieved. A minimum period of 5 minutes between adjustments should be allowed for onset of peak drug effect."
    }
  },
  kinetics: {
    onset: "peak effect on a new rate takes about 5 min",
    steadyState: "not stated for ICU sedation in this label",
    halfLife: "not stated for ICU sedation in this label",
    offset: "minutes, which is why the label stops it only 10 to 15 min before extubation",
    cite: {
      src: PROPOFOL_LABEL,
      quote: "It is therefore recommended that administration of propofol injectable emulsion be continued in order to maintain a light level of sedation throughout the weaning process until 10 to 15 minutes prior to extubation, at which time the infusion can be discontinued."
    }
  },
  mechanism: {
    text: "Sedation, and with it a loss of the patient's own respiratory drive, plus vasodilation and a direct depressant effect on the heart. The pressure falls because the vessels open and the ventricle contracts less, so the same rate costs more in a patient who has no vascular tone left to give.",
    cite: {
      src: PROPOFOL_LABEL,
      quote: "Patients should be monitored for early signs of significant hypotension and/or cardiovascular depression, which may be profound. These effects are responsive to discontinuation of propofol injectable emulsion, intravenous fluid administration, and/or vasopressor therapy."
    }
  },
  watch: [
    {
      text: "More of the same rate in a septic patient: the label singles out low vascular tone as the state that makes the hypotension worse.",
      cite: {
        src: PROPOFOL_LABEL,
        quote: "Patients with compromised myocardial function, intravascular volume depletion, or abnormally low vascular tone (e.g., sepsis) may be more susceptible to hypotension."
      }
    },
    {
      text: "Five minutes between changes, and the ceiling is 4 mg/kg/hour unless the benefit is worth the risk.",
      cite: {
        src: PROPOFOL_LABEL,
        quote: "Administration should not exceed 4 mg/kg/hour unless the benefits outweigh the risks."
      }
    }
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
    fitted: "modelled, not sourced: at 25 mcg/kg/min the pressure falls by about a sixth and the patient stops triggering the ventilator. hr 0 because the label reports little or no change in heart rate; pumpRange [5, 50] is the labelled band, which sits under the 4 mg/kg/hour ceiling"
  },
  pumpRange: [5, 50],
  /* the label's own number, not a habit: a rate changed sooner than this is changed before
     the effect site has caught up, and the panel says so rather than refusing silently */
  adjustMin: {
    minutes: 5,
    cite: {
      src: PROPOFOL_LABEL,
      quote: "During maintenance of anesthesia or sedation, the rate of administration should be adjusted according to the patient's response, with a minimum period of 5 minutes between adjustments."
    }
  },
  pumpStep: 5,
  colour: "#94a3b8",
  why: "A ventilated patient who is fighting the tube, or one who needs to be still for a procedure."
};
const ATROPINE_LABEL = {
  org: "DailyMed (FDA label)",
  title: "Atropine sulfate injection USP, 1 mg/10 mL (0.1 mg/mL) — prescribing information",
  url: "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=fbfdf718-befe-ad22-e053-6294a90a3715"
};
const ATROPINE = {
  id: "atropine",
  name: "Atropine",
  inn: "atropine sulfate",
  klass: "Anticholinergic · antivagal",
  route: "IV push",
  unit: "mg",
  strength: "1 mg in 10 mL (0.1 mg/mL)",
  /* Only one sentence in this label speaks to kinetics: the heart-rate effect is delayed by
     7 to 8 minutes after an intravenous dose. Half-life, steady state and offset are not
     stated for atropine, so they say so rather than carrying a fitted number in a sourced
     field; the model's own offset lives in pd.fitted, where a fitted value belongs. */
  kinetics: {
    onset: "The label reports the heart-rate effect delayed by 7 to 8 minutes after an intravenous dose.",
    steadyState: "Not stated in the label: a push, not an infusion.",
    halfLife: "Not stated in the label.",
    offset: "Not stated in the label. The model uses a 10 minute time constant, recorded in pd.fitted.",
    cite: {
      src: ATROPINE_LABEL,
      quote: "The effects of intravenous atropine on heart rate (maximum heart rate) and saliva flow (minimum flow) after intravenous administration (rapid, constant infusion over 3 min.) are delayed by 7 to 8 minutes after drug administration."
    }
  },
  mechanism: {
    text: "Blocks the muscarinic receptors the vagus uses, so the brake on the sinus node comes off and the rate rises. It does not make the heart beat better; it takes a handbrake off a heart that can still beat.",
    cite: { src: ATROPINE_LABEL, quote: "Most of the side effects of atropine are directly related to its antimuscarinic action." }
  },
  watch: [
    { text: "It will not work on a heart that has no escape rhythm: a third-degree block with a ventricular escape of 20 will not speed up much, and that patient needs pacing.", cite: { src: ATROPINE_LABEL, quote: "Titrate based on heart rate, PR interval, blood pressure and symptoms." } },
    { text: "The label warns the tachycardia is part of the antimuscarinic action, so a rate that overshoots is the drug working, not a new problem.", cite: { src: ATROPINE_LABEL, quote: "Dryness of the mouth, blurred vision, photophobia and tachycardia commonly occur." } }
  ],
  pd: {
    svr: [],
    contractility: 0,
    hr: 30,
    shunt: 0,
    ec50: 0.5,
    gamma: 2,
    tauOn: 0.4,
    tauOff: 10,
    fitted: "about +30 beats/min at 1 mg, most of it inside two minutes, worn off by half an hour",
    sedation: 0,
    preload: 0
  },
  bolus: { lo: 0.5, hi: 1, cite: { src: ATROPINE_LABEL, quote: "The recommended dose is 0.5 to 1 mg by intravenous route." } },
  colour: "#9b7bd4",
  why: "A slow heart with a pressure falling behind it"
};
const DRUGS = [NORADRENALINE, ADRENALINE, PROPOFOL, ATROPINE];
const LABEL_STANDARD = {
  org: "Australian Commission on Safety and Quality in Health Care",
  title: "Joint statement supporting user-applied labelling standardisation for all injectable medicines and fluids (January 2017), reproducing ISO 26825:2008 Table 1",
  url: "https://www.safetyandquality.gov.au/sites/default/files/resources/attachments/Joint-statement-supporting-user-applied-labelling-standardisation-for-all-injectable-medicines-and-fluids-January-2017.pdf"
};
const cls = (id, name, colourName, fill, ink, quote, extra) => ({
  id,
  name,
  colourName,
  fill,
  ink,
  cite: { src: LABEL_STANDARD, quote },
  ...extra
});
[
  cls(
    "vasopressor",
    "Vasopressor",
    "Violet",
    "#7b4bc4",
    "#ffffff",
    "Vasopressors — Violet. Exception: adrenaline (violet name reversed out of a black bar on the upper half of the label)."
  ),
  cls(
    "induction",
    "Induction agent",
    "Yellow",
    "#f2c744",
    "#1a1200",
    "Induction agents — Yellow. Propofol, ketamine."
  ),
  cls(
    "benzo",
    "Benzodiazepine",
    "Orange",
    "#e8862f",
    "#1a0d00",
    "Benzodiazepines — Orange. Diazepam, midazolam."
  ),
  cls(
    "opioid",
    "Opioid",
    "Blue",
    "#2f6fd0",
    "#ffffff",
    "Opioids — Blue. Morphine, fentanyl, pethidine."
  ),
  cls(
    "opioid-antagonist",
    "Opioid antagonist",
    "Blue with white diagonal stripes",
    "#2f6fd0",
    "#ffffff",
    "Opioid antagonists — Blue with white diagonal stripes. Naloxone.",
    { stripes: true }
  ),
  cls(
    "relaxant",
    "Muscle relaxant",
    "Fluorescent red",
    "#f03b30",
    "#ffffff",
    "Muscle relaxants — Fluorescent red or warm red. Suxamethonium, pancuronium, vecuronium."
  ),
  cls(
    "anticholinergic",
    "Anticholinergic",
    "Green",
    "#2f9e5b",
    "#ffffff",
    "Anticholinergic agents — Green. Atropine, glycopyrrolate."
  ),
  cls(
    "antiemetic",
    "Antiemetic",
    "Salmon",
    "#e88b7a",
    "#2a0f0a",
    "Antiemetics — Salmon. Droperidol, metoclopramide."
  ),
  cls(
    "anticoagulant",
    "Anticoagulant",
    "Teal green",
    "#128f86",
    "#ffffff",
    "Anticoagulant/antiplatelet agents — Teal green."
  ),
  cls(
    "misc",
    "Miscellaneous",
    "Black on white",
    "#f4f2ec",
    "#141210",
    "Miscellaneous medicines — Black text on white background. Oxytocin."
  ),
  cls(
    "high-risk",
    "High-risk",
    "Red text on white",
    "#f4f2ec",
    "#c0201a",
    "High-risk miscellaneous medicines — Red text on white background. Potassium chloride, insulin."
  ),
  cls(
    "fluid",
    "Fluid",
    "No class colour",
    "#8fb8c8",
    "#0b1a1f",
    "Fluids are covered by the separate national labelling standard for injectable medicines, fluids and lines, not by the syringe label colours above."
  ),
  cls(
    "device",
    "Device",
    "No class colour",
    "#9aa8ac",
    "#0b1a1f",
    "Devices carry no class colour under this standard."
  ),
  /* Two classes this site adds. Neither has a colour in the standard we can read, so neither
     claims one: the note says so, and the ink is white on both fills for contrast at chip size
     (5.9:1 and 5.8:1 against white). Magenta and brown are the two hue families the thirteen
     above leave unused, which is what keeps these apart from vasopressor's violet and the
     benzodiazepine orange at a glance. */
  cls(
    "inotrope",
    "Inotrope",
    "Magenta",
    "#b0326f",
    "#ffffff",
    "Inotropes — Magenta. This class has no colour in the standard this palette is built from, so none is claimed: the palette is this site's own."
  ),
  cls(
    "alpha2",
    "Alpha-2 sedative",
    "Brown",
    "#8a5a3b",
    "#ffffff",
    "Alpha-2 sedatives — Brown. This class has no colour in the standard this palette is built from, so none is claimed: the palette is this site's own."
  )
];
const ITEMS = [
  {
    id: "noradrenaline",
    kind: "drug",
    name: "Noradrenaline",
    generic: "norepinephrine",
    strength: "4 mg in 250 mL (16 mcg/mL)",
    form: "IV bag",
    classId: "vasopressor",
    use: "Vasopressor · first line in septic shock",
    drugId: "noradrenaline"
  },
  {
    id: "adrenaline",
    kind: "drug",
    name: "Adrenaline",
    generic: "epinephrine",
    strength: "1 mg in 1 mL, diluted for infusion",
    form: "ampoule",
    classId: "vasopressor",
    use: "Vasopressor · second line, or added to noradrenaline",
    drugId: "adrenaline"
  },
  {
    id: "propofol",
    kind: "drug",
    name: "Propofol",
    generic: "propofol",
    strength: "10 mg/mL (1% emulsion)",
    form: "ampoule",
    classId: "induction",
    use: "Sedation · for a ventilated patient who is fighting the tube",
    drugId: "propofol"
  },
  {
    id: "atropine",
    kind: "drug",
    name: "Atropine",
    generic: "atropine sulfate",
    strength: "1 mg in 10 mL (0.1 mg/mL)",
    form: "ampoule",
    classId: "anticholinergic",
    use: "Anticholinergic · a slow heart with a falling pressure",
    drugId: "atropine"
  },
  {
    id: "crystalloid",
    kind: "fluid",
    name: "Balanced crystalloid",
    generic: "sodium chloride 0.9% or balanced",
    strength: "500 mL",
    form: "IV bag",
    classId: "fluid",
    use: "Volume · at least 30 mL/kg in septic shock",
    drugId: "crystalloid"
  },
  {
    id: "givingset",
    kind: "device",
    name: "Giving set",
    strength: "with anti-free-flow clamp",
    form: "giving set",
    classId: "device",
    use: "Line · connects a bag to the cannula"
  },
  {
    id: "cannula",
    kind: "device",
    name: "Peripheral cannula",
    strength: "20 G",
    form: "cannula",
    classId: "device",
    use: "Access · a 20 G cannula, sited in the back of the hand"
  }
];
const CATEGORIES = [
  { id: "pressors", planned: ["an adrenaline infusion"], name: "Vasopressors", hint: "Pressure and perfusion", classIds: ["vasopressor"], bays: 8 },
  { id: "fluids", planned: ["albumin 5%", "packed red cells"], name: "Fluids", hint: "Volume and electrolytes", classIds: ["fluid"], bays: 6 },
  { id: "sedation", planned: ["morphine", "midazolam", "fentanyl", "ketamine"], name: "Sedation and analgesia", hint: "Comfort, and the airway cost of it", classIds: ["induction", "benzo", "opioid"], bays: 10 },
  { id: "reversal", planned: ["naloxone", "flumazenil"], name: "Reversal and antidotes", hint: "Undoing what was given", classIds: ["opioid-antagonist"], bays: 6 },
  { id: "relaxants", planned: ["suxamethonium", "rocuronium"], name: "Muscle relaxants", hint: "Airway and ventilation", classIds: ["relaxant"], bays: 6 },
  { id: "cardiac", planned: ["calcium chloride", "amiodarone infusion"], name: "Cardiac and anticholinergic", hint: "Rate, rhythm, secretions", classIds: ["anticholinergic"], bays: 8 },
  { id: "other", planned: ["heparin"], name: "Anticoagulants, antiemetics, high-risk", hint: "Everything else in the cupboard", classIds: ["anticoagulant", "antiemetic", "high-risk", "misc"], bays: 12 },
  { id: "devices", name: "Lines and access", hint: "The things that carry the drug", classIds: ["device"], bays: 8 }
];
const base = {
  vol: 1,
  svr: 9,
  contractility: 1,
  hrSet: 75,
  block: 0,
  shunt: 0.05,
  secretions: 0.1,
  rhythm: "sinus",
  arrest: 0,
  fio2: 0.21,
  vco2: 200,
  temp: 37,
  lactate: 1,
  leak: 0,
  bleeding: 0
};
const SEPTIC = {
  id: "septic",
  decline: "sepsis",
  title: "Septic shock from pneumonia",
  short: "Septic shock",
  age: 64,
  sex: "M",
  weightKg: 78,
  heightCm: 175,
  history: "Day 2 of community-acquired pneumonia. Type 2 diabetes. No cardiac history.",
  presentation: "Hot, clammy, confused. Breathing fast and shallow, speaking in short phrases. Blood pressure has fallen over the last hour.",
  openingLine: "Handover: 64-year-old, pneumonia, pressure dropping and working hard to breathe.",
  chart: [
    { label: "Temp", value: "38.9 °C" },
    { label: "Lactate", value: "3.8 mmol/L" },
    { label: "Urine", value: "15 mL in 2 h" },
    { label: "O₂", value: "Nasal cannula 4 L/min" }
  ],
  targets: { map: 65, spo2: 92, hrHi: 130 },
  initial: {
    ...base,
    vol: 0.8,
    // vasodilated and under-filled: the septic circulation
    svr: 7.6,
    // low tone, which is why the pressure is low
    contractility: 0.95,
    // sepsis depresses the myocardium a little
    hrSet: 98,
    shunt: 0.33,
    // consolidation: over a quarter of the output crosses unventilated lung
    fio2: 0.28,
    // 4 L/min by nasal cannula
    vco2: 235,
    // fever raises CO2 production
    temp: 38.9,
    lactate: 3.8,
    leak: 15e-4
    // capillary leak, volume per minute (about 290 mL/h)
  },
  timeline: [
    {
      id: "leak",
      at: 75,
      text: "Capillary leak continues — the pressure is drifting down again.",
      apply: (s) => {
        s.leak = 8e-3;
      }
    },
    {
      id: "fatigue",
      at: 210,
      text: "Respiratory fatigue: tidal volume is falling and CO₂ is climbing.",
      apply: (s) => {
        s.contractility = Math.max(0.8, s.contractility - 0.05);
        s.shunt = Math.min(0.34, s.shunt + 0.04);
      }
    },
    /* The untreated course. A septic circulation that is never filled and never supported
       does not sit at 46 mmHg for ever: tone keeps falling, the leak keeps running, and the
       pressure eventually stops being able to carry the organs. These are the case's own
       numbers, not a cue, and the engine's existing arrest rule (MAP under 25 for 20 s) is
       what ends it. */
    { id: "fail1", at: 90, text: "The pressure is falling again, and this time it does not come back.", apply: (s) => {
      s.svr = 6.6;
      s.leak = 0.012;
    } },
    { id: "fail2", at: 160, text: "Cool and mottled to the knees. The circulation is losing.", apply: (s) => {
      s.contractility = 0.75;
      s.svr = 5.8;
    } },
    { id: "fail3", at: 230, text: "The trace is narrowing. This is the end of the compensation.", apply: (s) => {
      s.svr = 4.6;
      s.leak = 0.02;
    } },
    { id: "fail4", at: 290, text: "The pressure no longer holds between beats.", apply: (s) => {
      s.contractility = 0.62;
      s.svr = 4;
    } }
  ],
  guide: [
    { step: "Look at the whole picture, not one number", why: "Pressure, oxygen, lactate and urine together say whether tissue is being perfused. A normal pressure with a rising lactate is not a rescued patient." },
    { step: "Give oxygen to keep SpO₂ at target", why: "This patient is at 89% on 4 L. Oxygen is the fastest thing on the shelf and it costs nothing.", source: "Target saturation for most acutely ill adults is 94–98%." },
    { step: "Give crystalloid — at least 30 mL/kg in the first 3 hours", why: "The septic circulation is vasodilated and under-filled. Volume first, then tone.", source: "Surviving Sepsis Campaign 2021, PMC8486643" },
    { step: "Start noradrenaline and titrate to MAP ≥ 65", why: "Noradrenaline is first-line in septic shock. Titrate to the target rather than to a fixed rate.", source: "Surviving Sepsis Campaign 2021; norepinephrine label" },
    { step: "Reassess: pressure, oxygen, lactate, urine", why: "The point is perfusion. If the pressure is up but the lactate is still climbing, the fix was cosmetic." },
    { step: "Expect the CO₂ to rise, and treat it with the rate before the volume", why: "Low-tidal-volume ventilation of a patient who was hyperventilating brings the PaCO₂ up while the oxygen improves. That is permissive hypercapnia, and the protocol sets the order: below a pH of 7.30 the rate goes up first, and only below 7.15 does volume start coming back. The volume is the part that damages the lung.", source: "ARDSNet ventilation protocol: pH goal 7.30-7.45, acidosis ladder" },
    { step: "Adrenaline buys heart rate before it buys pressure", why: "At low rates it raises the heart rate and the pressure can fall; higher rates raise both. That is why noradrenaline is first-line in septic shock, and why a pressure that sits still on adrenaline is the drug doing what its label says, not the simulator failing. The model grades the mechanism, not the name.", source: "Adrenaline label; Surviving Sepsis Campaign 2021" }
  ]
};
const BLEED = {
  id: "bleed",
  title: "Post-operative haemorrhage",
  short: "Bleeding",
  age: 52,
  sex: "M",
  weightKg: 82,
  heightCm: 172,
  history: "Day 1 after an open laparotomy. No cardiac history. Drains in place.",
  presentation: "Pale, cold, clammy. Drain has filled 600 mL in the last hour. Pulse is fast and thready, pressure is falling, breathing is fast but the chest is clear.",
  openingLine: "Handover: 52-year-old, day 1 laparotomy, drain filling, pressure falling and he looks cold.",
  chart: [
    { label: "Temp", value: "36.2 °C" },
    { label: "Lactate", value: "4.2 mmol/L" },
    { label: "Drain", value: "600 mL / h" },
    { label: "O₂", value: "Nasal cannula 2 L/min" }
  ],
  targets: { map: 65, spo2: 92, hrHi: 130 },
  initial: {
    ...base,
    vol: 0.52,
    // blood loss: the tank is empty, the pipes are tight
    svr: 13.5,
    // vasoconstricted to defend the pressure
    contractility: 1.05,
    hrSet: 108,
    shunt: 0.05,
    fio2: 0.24,
    vco2: 205,
    temp: 36.2,
    lactate: 4.2,
    bleeding: 0.011
  },
  timeline: [
    {
      id: "bleed2",
      at: 90,
      text: "The drain is filling faster — ongoing blood loss.",
      apply: (s) => {
        s.bleeding = 0.016;
      }
    },
    {
      id: "cold",
      at: 200,
      text: "Cold and acidotic: the circulation is shutting down peripherally.",
      apply: (s) => {
        s.contractility = Math.max(0.78, s.contractility - 0.06);
        s.svr = Math.min(17, s.svr + 1.2);
      }
    }
  ],
  guide: [
    { step: "This is a volume problem, not a tone problem", why: "The vessels are already clamped down. Squeezing them harder raises the number on the monitor and lowers the flow to the organs." },
    { step: "Give crystalloid while blood is organised", why: "Crystalloid buys time; it does not replace red cells. In real practice this patient needs blood and a surgeon.", source: "Surviving Sepsis Campaign 2021 (30 mL/kg) applies to sepsis; haemorrhage needs blood products." },
    { step: "Watch what a vasopressor does here", why: "Noradrenaline will move the MAP, and the lactate will keep climbing. That is the model telling you the mechanism was wrong for the case." },
    { step: "Reassess: pressure, lactate, and whether the drain is still filling", why: "If the bleeding has not stopped, no amount of fluid will hold the pressure." }
  ]
};
const BRADY = {
  id: "brady",
  title: "Complete heart block after an inferior infarct",
  short: "Heart block",
  age: 71,
  sex: "F",
  weightKg: 66,
  heightCm: 160,
  history: "Inferior myocardial infarction two days ago. No pacemaker. On the ward, not in a coronary care unit.",
  presentation: "Grey and clammy, drowsy but rousable. Pulse is slow and regular at about 40, pressure is low, and the monitor shows a rate that is drifting down.",
  openingLine: "Handover: 71-year-old, inferior infarct, rate in the forties and drifting, pressure soft.",
  chart: [
    { label: "Temp", value: "36.4 °C" },
    { label: "Lactate", value: "1.8 mmol/L" },
    { label: "Rhythm", value: "Complete heart block" },
    { label: "O₂", value: "Nasal cannula 2 L/min" }
  ],
  targets: { map: 65, spo2: 92, hrHi: 130 },
  initial: {
    ...base,
    vol: 0.95,
    svr: 11.5,
    contractility: 1,
    hrSet: 44,
    block: 1,
    shunt: 0.05,
    fio2: 0.24,
    vco2: 190,
    temp: 36.4,
    lactate: 1.8
  },
  timeline: [
    {
      id: "slow1",
      at: 60,
      text: "The rate is drifting down: 38 and still regular.",
      apply: (s) => {
        s.hrSet = 38;
      }
    },
    {
      id: "slow2",
      at: 110,
      text: "Thirty-two, and the pressure is following it down.",
      apply: (s) => {
        s.hrSet = 32;
        s.contractility = Math.max(0.92, s.contractility - 0.05);
      }
    },
    {
      id: "slow3",
      at: 165,
      text: "Twenty-six. This patient is running out of time.",
      apply: (s) => {
        s.hrSet = 27;
      }
    }
  ],
  guide: [
    { step: "A slow heart with a falling pressure is a perfusion problem now, not later", why: "Cardiac output is rate times stroke volume, and the stroke volume cannot rise enough to cover a rate of 26." },
    { step: "Atropine first, 0.5 mg, and titrate against the rate", why: "It takes the vagal brake off a heart that can still beat. The label says titrate to heart rate, PR interval, blood pressure and symptoms.", source: "Atropine sulfate injection label, DailyMed." },
    { step: "Past 3 mg the answer is pacing, not more atropine", why: "Atropine will not rescue a block with no escape rhythm. If the rate does not come up, this patient needs transcutaneous pacing." },
    { step: "Watch the pressure, not only the rate", why: "A rate that comes up without a pressure is a number, not a resuscitation." }
  ]
};
const SCENARIOS = [SEPTIC, BLEED, BRADY];
const ENTRIES = [
  {
    what: "3D anatomy models",
    who: "BodyParts3D, The Database Center for Life Science",
    licence: "CC Attribution 4.0 International",
    href: "https://dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html",
    linkText: "dbarchive.biosciencedbc.jp/bodyparts3d",
    line: "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International",
    note: "The heart on the landing page, and the kidney, lung and vessel pieces in the study sections, are built from these meshes. The geometry is as published; the colour, material and lighting were made here."
  },
  {
    what: "Typefaces",
    who: "Inter and Plus Jakarta Sans",
    licence: "SIL Open Font License 1.1",
    href: "https://fontsource.org/",
    linkText: "fontsource.org",
    note: "Both are self-hosted with the site, so no request leaves for a font service."
  },
  {
    what: "Interface icons",
    who: "Tabler Icons",
    licence: "MIT",
    href: "https://tabler.io/icons",
    linkText: "tabler.io/icons"
  }
];
const S = {
  ncsbnList: { label: "NCSBN, international test centres (January 2026 list)", url: "https://www.ncsbn.org/files/January_2026_Quarterly_International_Test_Centers_Information.pdf" },
  nclexDay: { label: "NCLEX, exam day rules", url: "https://www.nclex.com/exam-day/" },
  ncsbnId: { label: "NCSBN, accepted identification", url: "https://ncsbn.zendesk.com/hc/en-us/articles/5177747499415-What-forms-of-identification-are-accepted-at-the-test-center" },
  visa: { label: "Embassy of India, Cairo, visa services", url: "https://www.eoicairo.gov.in/page/visa-services-for-egyptians-and-foreign-nationals/" },
  visaFees: { label: "Embassy of India, Cairo, visa fees", url: "https://www.eoicairo.gov.in/page/visa-fees-le/" },
  arrival: { label: "Bureau of Immigration, e-Arrival card", url: "https://www.boi.gov.in/boi/public/content/c4b6cab6-41b1-4c37-853f-81b819f81aad" },
  egyptair: { label: "EgyptAir, check-in and boarding times", url: "https://www.egyptair.com/en/fly/check-in/Pages/CHECK-IN-TIMESx.aspx" },
  dial: { label: "DIAL, Airport Express first and last trains", url: "https://dial2020r2.newdelhiairport.in/to-and-from-airport-details" },
  dmrcFare: { label: "DMRC, Airport Express fares", url: "https://delhimetrorail.com/fare-for-airport-express-line" },
  dmrcCard: { label: "DMRC, Smart Card", url: "https://delhimetrorail.com/smart-card" },
  dmrcAccess: { label: "DMRC, accessible entry and lift reference", url: "https://delhimetrorail.com/otherdocuments/Divyangjan%20Website-6-03-21.pdf" },
  dpolice: { label: "Delhi Traffic Police, prepaid booths", url: "https://traffic.delhipolice.gov.in/prepaid-booths" },
  mumbaiAirport: { label: "Mumbai Airport, taxis and prepaid counters", url: "https://www.mumbai-airport.com/taxi.html" },
  flightsDel: { label: "FlightsFrom, Cairo to Delhi route and operator", url: "https://www.flightsfrom.com/CAI-DEL" },
  flightsBom: { label: "FlightsFrom, Cairo to Mumbai route and operator", url: "https://www.flightsfrom.com/CAI-BOM" },
  aeroroutesDel: { label: "AeroRoutes, EgyptAir Delhi frequency change, 1 July 2026", url: "https://www.aeroroutes.com/eng/260114-msns26del" },
  aeroroutesCut: { label: "AeroRoutes, EgyptAir India reductions, spring 2026", url: "https://www.aeroroutes.com/eng/260225-ms2q26in" },
  codeshare: { label: "FlightMapper, Air India AI7695 as an EgyptAir-operated codeshare", url: "https://info.flightmapper.net/flight/Air_India_AI_7695" },
  moovit: { label: "Moovit, stops near Ashoka Estate (third party)", url: "https://moovitapp.com/index/en/public_transit-Ashoka_Estate-Delhi-site_185485843-3801" },
  jll: { label: "JLL, S.B. Towers, Sector 16A Noida", url: "https://property.jll.co.in/listings/sb-towers-film-city" },
  bookingDel: { label: "Booking.com, Paharganj and Barakhamba Road, live search", url: "https://www.booking.com/searchresults.html?ss=Barakhamba+Road+Metro+Station%2C+New+Delhi&checkin=2027-01-15&checkout=2027-01-18&group_adults=1" },
  bookingBom: { label: "Booking.com, Chakala and Andheri East, live search", url: "https://www.booking.com/searchresults.html?ss=Chakala+Metro+Station%2C+Mumbai&checkin=2027-01-15&checkout=2027-01-18&group_adults=1" },
  // --- Egypt: the licence, the record, the two verifications
  ehcLaw: { label: "Egyptian Health Council, announcements (Law 12 of 2022, article 3)", url: "https://ims.ehc.gov.eg/ar/announcements" },
  ehcNursing: { label: "Egyptian Health Council, profession practice exam for nursing and midwifery", url: "https://www.ehc.gov.eg/ar/profession-practise-exam-for-nursing-and-midwifery-professions" },
  ehcFaq: { label: "Egyptian Health Council, FAQ", url: "https://ims.ehc.gov.eg/ar/faqs" },
  sohagExamFee: { label: "Faculty of Nursing, Sohag University, exam fee notice", url: "https://nur.sohag-univ.edu.eg/main/" },
  tantaNotice: { label: "Faculty of Nursing, Tanta University, September 2026 round notice", url: "https://tanta.edu.eg/News_Details.aspx?id=105651" },
  kfsNotice: { label: "Faculty of Nursing, Kafrelsheikh University, internship coordinator notice", url: "http://kfs.edu.eg/nur/displaytopic.aspx?topic=116884" },
  mohpBooking: { label: "Ministry of Health, licence appointment booking", url: "https://rlicense.mohp.gov.eg/" },
  mohpList: { label: "Ministry of Health announcement of the licence appointment system and document list (press report, 19 July 2026)", url: "https://www.egypttelegraph.com/article/262815/" },
  mohpCapital: { label: "Ministry headquarters in the New Administrative Capital (press report, May 2026)", url: "https://www.vetogate.com/5648179" },
  mfaAuth: { label: "Ministry of Foreign Affairs, authentication procedure and fees", url: "https://www.mfa.gov.eg/ar/RatificationOffices/AuthenticationProcedure" },
  trumeritDocs: { label: "TruMerit, how to submit documents", url: "https://www.trumerit.org/faq/how-to-submit-documents/" },
  trumeritLicence: { label: "TruMerit, licence requirements", url: "https://www.trumerit.org/topics/license-requirements/" },
  trumeritCes: { label: "TruMerit, CES Professional report", url: "https://www.trumerit.org/services/credentials-evaluation/credentials-evaluation-service-professional-report/" },
  trumeritCtp: { label: "TruMerit, Credential Transfer Portal", url: "https://www.trumerit.org/credential-transfer-portal/" },
  sohagGrad: { label: "Faculty of Nursing, Sohag University, Graduate Affairs", url: "https://nur.sohag-univ.edu.eg/main/" },
  bueFees: { label: "British University in Egypt, document fees", url: "https://ucrs.bu.edu.eg/ar" },
  o6uFees: { label: "October 6 University, paid services", url: "https://o6u.edu.eg/paidservices.aspx" },
  zagazigGuide: { label: "Faculty of Nursing, Zagazig University, graduate guide (2017)", url: "http://www.fadmin.zu.edu.eg/UpFiles/Articles/1790_85_154_AR_20171224192333_480.pdf" },
  bueCgfns: { label: "British University in Egypt, Faculty of Nursing registered with CGFNS through TruMerit (May 2025)", url: "https://www.bue.edu.eg/events/faculty-of-nursing-at-the-british-university-in-egypt-joins-cgfns-international-details" },
  dmuDocs: { label: "Damanhour University, university document service", url: "https://sharepoint.dmu.edu.eg/ar/services/Document-request" },
  cuNursing: { label: "Cairo University, Faculty of Nursing, document requests", url: "https://nursing.cu.edu.eg/ar/archives/8299" },
  // --- Saudi SNLE
  scfhsGuide: { label: "SCFHS, SNLE applicant guide (2025-09)", url: "https://scfhs.org.sa/sites/default/files/2025-09/SNLE%20Applicant%20Guide%20.pdf" },
  scfhsMumaris: { label: "SCFHS, Mumaris FAQ", url: "https://scfhs.org.sa/en/mumaris-faq" },
  scfhsRegGuide: { label: "SCFHS, professional registration service guide", url: "https://scfhs.org.sa/en/node/1985" },
  scfhsClassReq: { label: "SCFHS, professional classification requirements", url: "https://scfhs.org.sa/en/professional-classification-requirements" },
  scfhsClassReqAr: { label: "SCFHS, professional classification requirements (Arabic page)", url: "https://scfhs.org.sa/ar/%D9%85%D8%AA%D8%B7%D9%84%D8%A8%D8%A7%D8%AA-%D8%A7%D9%84%D8%AA%D8%B5%D9%86%D9%8A%D9%81-%D8%A7%D9%84%D9%85%D9%87%D9%86%D9%8A" },
  scfhsRegReq: { label: "SCFHS, professional registration requirements", url: "https://scfhs.org.sa/en/professional-registration-requirements" },
  scfhsReRegReq: { label: "SCFHS, professional re-registration requirements (CME rule)", url: "https://scfhs.org.sa/en/professional-re-registration-requirements" },
  scfhsFees: { label: "SCFHS, fee schedule (classification and registration), 2022 file still published", url: "https://scfhs.org.sa/sites/default/files/2022-02/alrswm_0.pdf" },
  scfhsEligibility: { label: "SCFHS, exam eligibility service guide (SAR 120, 5 business days)", url: "https://scfhs.org.sa/en/node/1991" },
  scfhsDates: { label: "SCFHS, licensure exam dates and integrity rules", url: "https://scfhs.org.sa/en/Mumares/SPLE/DATES" },
  scfhsScope: { label: "SCFHS, scope of nursing and midwifery practice in Saudi Arabia", url: "https://scfhs.org.sa/sites/default/files/2024-08/The%20Scope%20of%20Nursing%20and%20Midwifery%20Practice%20in%20Saudi%20Arabia%20%20%282%29_0.pdf" },
  scfhsAttempt: { label: "SCFHS, another exam attempt", url: "https://scfhs.org.sa/ar/Another/attempt" },
  dataflowKit: { label: "DataFlow, customer reference kit for SCFHS (fees, scope, timeline)", url: "https://dataflowgroup.com/wp-content/uploads/2024/09/Customer-Reference-Kit-for-SCFHS-EN-Current-Contract-2.pdf" },
  dataflowFaq: { label: "DataFlow, FAQ (attestation not required, refunds, timing)", url: "https://dataflowgroup.com/faqs/" },
  dataflowAppeal: { label: "DataFlow, appeal process (discrepancy, unable to verify)", url: "https://dataflowgroup.com/dataflow-appeal-process/" },
  dataflowPortal: { label: "DataFlow, application portal", url: "https://app.dataflowgroup.com/en/onboarding/signin" },
  dataflowCheck: { label: "DataFlow, check a report (Qryptal QR code)", url: "https://dataflowgroup.com/check-a-report/" },
  prometricFaq: { label: "Prometric, SCFHS FAQ (eligibility, reschedule bands, ID rules)", url: "https://www.prometric.com/files/2022-02/SCFHS_FAQ.pdf" },
  prometricSchs: { label: "Prometric, SCFHS exam page (notices, holidays)", url: "https://www.prometric.com/exams/schs/" },
  prometricPolicy: { label: "Prometric, test centre policies", url: "https://www.prometric.com/test-center-policies/" },
  prometricMinQual: { label: "Prometric, SCFHS minimum qualifications list", url: "https://www.prometric.com/files/SCHSMinimumQualifications.pdf" },
  saudiMofa: { label: "Saudi Ministry of Foreign Affairs, ratification services on documents", url: "https://www.mofa.gov.sa/en/eservices/Pages/svc31.aspx" },
  saudiEmbassyCairo: { label: "Saudi embassy in Cairo, services (no attestation page published)", url: "https://eg.saudiembassy.sa/ar/eServices/Pages/default.aspx" },
  egyptMfaConsular: { label: "Egyptian Ministry of Foreign Affairs, document attestation", url: "https://www.mfa.gov.eg/ar/ConsularServicesAndTransactions/Details/77" },
  qvp: { label: "Qiwa, Qualification Verification Program (QVP)", url: "https://qvp.qiwa.sa/" },
  mumaris: { label: "Mumaris+ portal", url: "https://portal.scfhs.org.sa" },
  ncsbnIenManual: { label: "NCSBN, Licensure of Internationally Educated Nurses manual", url: "https://www.ncsbn.org/public-files/23_IEN_manual.pdf" },
  usEmbassyNotarials: { label: "U.S. Embassy in Cairo, notarial services", url: "https://eg.usembassy.gov/services/notarials/" },
  scfhsProcedural: { label: "SCFHS, procedural guide for classification and registration applications", url: "https://scfhs.org.sa/sites/default/files/2025-08/__%D8%A7%D9%84%D8%AF%D9%84%D9%8A%D9%84%20%D8%A7%D9%84%D8%A5%D8%AC%D8%B1%D8%A7%D8%A6%D9%8A%20%D9%84%D8%AA%D9%82%D8%AF%D9%8A%D9%85%20%D8%B7%D9%84%D8%A8%D8%A7%D8%AA%20%D8%A7%D9%84%D8%AA%D8%B5%D9%86%D9%8A%D9%81%20%D9%88%D8%A7%D9%84%D8%AA%D8%B3%D8%AC%D9%8A%D9%84.pdf" },
  // --- US NCLEX-RN
  nysedFaq: { label: "NYSED, registered professional nursing FAQ (SSN, renewal)", url: "https://www.op.nysed.gov/professions/registered-professional-nursing/frequently-asked-questions" },
  nysedPath5: { label: "NYSED, licence requirements, foreign graduate pathway", url: "https://www.op.nysed.gov/professions/registered-professional-nursing/license-requirements/pathway-5" },
  nysedForms: { label: "NYSED, application forms (2F, 3F)", url: "https://www.op.nysed.gov/professions/registered-professional-nursing/application-forms" },
  flEdu: { label: "Florida Board of Nursing, applicants educated outside the US", url: "https://floridasnursing.gov/forms/licensure-info-edu-outside-us.pdf" },
  flApp: { label: "Florida Board of Nursing, nursing examination application", url: "https://floridasnursing.gov/applications/nursing-examination-app.pdf" },
  flRenew: { label: "Florida Board of Nursing, RN renewal", url: "https://floridasnursing.gov/registered-nurse-renewal/" },
  ncbon: { label: "North Carolina Board of Nursing, submission and fee information", url: "https://www.ncbon.com/submission-and-fee-information" },
  miGuide: { label: "Michigan LARA, nursing licensing guide and FAQs", url: "https://www.michigan.gov/lara/bureau-list/bpl/health/hp-lic-health-prof/nursing/nursing-licensing-guide-and-faqs" },
  gaGuide: { label: "Georgia Secretary of State, registered nurse guide", url: "https://sos.ga.gov/how-to-guide/how-guide-registered-nurse" },
  ilAffidavit: { label: "Illinois, Social Security Number Affidavit", url: "https://idfpr.illinois.gov/content/dam/soi/en/web/idfpr/forms/online/SSNAffidavit.pdf" },
  ilRnEx: { label: "Illinois, RN examination instruction sheet", url: "https://idfpr.illinois.gov/content/dam/soi/en/web/idfpr/renewals/apply/forms/RN-EX.pdf" },
  ohSample: { label: "Ohio Board of Nursing, RN exam sample application (2021)", url: "https://dam.assets.ohio.gov/image/upload/nursing.ohio.gov/uploads/2021/04/RN-Exam-Sample-APP.pdf" },
  vaIntl: { label: "Virginia Board of Nursing, international applicants", url: "https://www.dhp.virginia.gov/Boards/Nursing/ApplicantResources/InternationalApplicants/" },
  caInstructions: { label: "California BRN, online RN initial exam application instructions", url: "https://www.rn.ca.gov/pdfs/applicants/exam-app-instructions.pdf" },
  caFees: { label: "California BRN, examination application fees", url: "https://www.rn.ca.gov/pdfs/applicants/exam-app.pdf" },
  arIntl: { label: "Arkansas State Board of Nursing, internationally educated RN", url: "https://healthy.arkansas.gov/boards-commissions/boards/nursing-arkansas-state-board/examination/rn-internationally-educated/" },
  ndIntl: { label: "North Dakota Board of Nursing, exam, international", url: "https://ndbon.org/licensing/exam/exam-international/" },
  mdIntl: { label: "Maryland Board of Nursing, international application instructions", url: "https://health.maryland.gov/mbon/pages/licensure-international-application-instructions.aspx" },
  mdEnglish: { label: "Maryland Board of Nursing, foreign licence process (page last updated 2018)", url: "https://health.maryland.gov/mbon/Pages/licensure-foreign-lic-process.aspx" },
  trumeritFee: { label: "TruMerit, fee schedule", url: "https://www.trumerit.org/support/fee-schedule/" },
  trumeritRequired: { label: "TruMerit, required documents by service", url: "https://www.trumerit.org/required-documents/" },
  trumeritVisa: { label: "TruMerit, VisaScreen", url: "https://www.trumerit.org/services/certification/visascreen-visa-credentials-assessment/" },
  trumeritRns: { label: "TruMerit, additional VisaScreen requirements for registered nurses", url: "https://www.trumerit.org/help/additional-visascreen-requirements-for-registered-nurses/" },
  trumeritState: { label: "TruMerit, select your service by state", url: "https://www.trumerit.org/select-your-service-by-state/" },
  hrsa: { label: "HRSA, foreign healthcare worker requirements and score table", url: "https://www.hrsa.gov/office-global-health/foreign-healthcare-worker-requirements" },
  nclexFees: { label: "NCLEX, fees and payment", url: "https://www.nclex.com/fees-payment/" },
  nclexFeeChange: { label: "NCSBN, is the NCLEX fee changing", url: "https://ncsbn.zendesk.com/hc/en-us/articles/42903863770903-Is-the-NCLEX-fee-changing" },
  nclexReg: { label: "NCLEX, registration", url: "https://www.nclex.com/registration.page" },
  nclexCodes: { label: "NCSBN, NCLEX education (program) codes, November 2026", url: "https://www.nclex.com/files/NCSBN%20NCLEX%20Education%20Codes_November%202026.pdf" },
  nclexBulletin: { label: "NCSBN, NCLEX examination candidate bulletin, April 2026", url: "https://ncsbn.org/public-files/NCLEX_Examination_Candidate_Bulletin_April_2026.pdf" },
  nclexLocations: { label: "NCLEX, testing locations (undated page, lists Jordan)", url: "https://www.nclex.com/testing-locations.page" },
  nclexId: { label: "NCLEX, acceptable identification", url: "https://www.nclex.com/acceptable-id.page" },
  ncsbnAnyCentre: { label: "NCSBN, can I take the NCLEX outside my jurisdiction of licensure", url: "https://ncsbn.zendesk.com/hc/en-us/articles/5177523939479-Can-I-take-the-NCLEX-at-a-test-center-outside-of-my-desired-jurisdiction-of-licensure-registration" },
  ncsbnScam: { label: "NCSBN, scam alert", url: "https://ncsbn.zendesk.com/hc/en-us/articles/6221365828887-Scam-Alert-Did-you-get-a-suspicious-call-or-email" },
  uscisHealth: { label: "USCIS, health care worker certification", url: "https://www.uscis.gov/working-in-the-united-states/temporary-workers/health-care-worker-certification" },
  uscisEb3: { label: "USCIS, employment-based immigration third preference (EB-3)", url: "https://www.uscis.gov/working-in-the-united-states/permanent-workers/employment-based-immigration-third-preference-eb-3" },
  uscisPolicyE: { label: "USCIS policy manual, Schedule A labor certification", url: "https://www.uscis.gov/policy-manual/volume-6-part-e-chapter-7" },
  uscisI140: { label: "USCIS, Form I-140", url: "https://www.uscis.gov/i-140" },
  uscisScams: { label: "USCIS, avoid scams", url: "https://www.uscis.gov/avoid-scams" },
  dolEta: { label: "DOL, Form ETA-9089", url: "https://www.dol.gov/sites/dolgov/files/ETA/oflc/pdfs/ETA-9089.pdf" },
  travelStateEb: { label: "US State Department, employment-based immigrant visas", url: "https://travel.state.gov/content/travel/en/us-visas/immigrate/employment-based-immigrant-visas.html" },
  visaBulletin: { label: "US State Department, Visa Bulletin", url: "https://travel.state.gov/content/travel/en/legal/visa-law0/visa-bulletin.html" },
  visaBulletinDec: { label: "US State Department, Visa Bulletin for December 2026 (employment-based charts)", url: "https://travel.state.gov/content/travel/en/legal/visa-law0/visa-bulletin/2027/visa-bulletin-for-december-2026.html" },
  dosFees: { label: "US State Department, fees for visa services", url: "https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/fees/fees-visa-services.html" },
  uscisG1055: { label: "USCIS, Form G-1055 fee schedule", url: "https://www.uscis.gov/sites/default/files/document/forms/g-1055.pdf" },
  ncsbnAtt: { label: "NCSBN, can I request an ATT extension", url: "https://ncsbn.zendesk.com/hc/en-us/articles/16488124150167-Can-I-request-an-ATT-extension" },
  txExam: { label: "Texas Board of Nursing, licensure examination information (international graduates)", url: "https://www.bon.texas.gov/licensure_examination.asp.html" },
  txNoSsn: { label: "Texas Board of Nursing, criminal background check for applicants without a social security number", url: "https://www.bon.texas.gov/pdfs/forms_pdfs/applications_pdfs/CBCFPNOSSN.pdf" },
  bcIelts: { label: "British Council Egypt, IELTS fees and booking", url: "https://www.britishcouncil.org.eg/en/exam/ielts/book-test" },
  egyptSyndicate: { label: "Egyptian Nursing Syndicate, registration and Ministry licence document lists", url: "https://egyptianursingsyndicate.org/" },
  mohpLicence: { label: "Ministry of Health, electronic booking system for practice licences (document list and booking)", url: "https://rlicense.mohp.gov.eg/" },
  ofac: { label: "US Treasury OFAC, sanctions programmes and country information", url: "https://ofac.treasury.gov/sanctions-programs-and-country-information" },
  ehc: { label: "Egyptian Health Council, profession practice exam for nursing and midwifery", url: "https://www.ehc.gov.eg/ar/profession-practise-exam-for-nursing-and-midwifery-professions" },
  indianEvisa: { label: "Indian visa portal, e-visa country list (Egypt not listed)", url: "https://indianvisaonline.gov.in/evisa/tvoa.html" },
  indianProcessing: { label: "Indian visa portal, visa processing time (minimum three working days)", url: "https://indianvisaonline.gov.in/visa/visa-processing.html" }
};
const DOCUMENTS_SNAPSHOT = { "probe_at": "2026-12-08T13:34:42+00:00", "counts": { "ok": 64, "link": 2 }, "documents": [{ "id": "snle-scope-of-nursing-and-midwifery-practice-in-799caf", "title": "Scope of Nursing and Midwifery Practice in Saudi Arabia", "country": "Saudi Arabia", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "Saudi Commission for Health Specialties (SCFHS)", "version": null, "filename": "SCFHS-scope-of-nursing-and-midwifery-practice-in-saudi-arabia.pdf", "status": "ok", "bytes": 505726, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/cbe6ef5ef8b077a4.pdf", "url": "https://scfhs.org.sa/sites/default/files/2024-08/The%20Scope%20of%20Nursing%20and%20Midwifery%20Practice%20in%20Saudi%20Arabia%20%20%282%29_0.pdf" }, { "id": "snle-doc-725c98", "title": "SCFHS classification and registration fees", "country": "Saudi Arabia", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "Saudi Commission for Health Specialties (SCFHS)", "version": null, "filename": "SCFHS-classification-fee-schedule-ar.pdf", "status": "ok", "bytes": 414495, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/298df824446af411.pdf", "url": "https://scfhs.org.sa/sites/default/files/2022-02/alrswm_0.pdf" }, { "id": "snle-doc-dd4c03", "title": "Classification roadmap: new applicant to licence", "country": "Saudi Arabia", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "Saudi Commission for Health Specialties (SCFHS)", "version": null, "filename": "SCFHS-service-guidance-map-ar.pdf", "status": "ok", "bytes": 154747, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/eeb1e71098daea4e.pdf", "url": "https://scfhs.org.sa/sites/default/files/2023-11/10344alkhrytt_alarshadyt.pdf" }, { "id": "snle-doc-ce2885", "title": "Classification roadmap: qualification already listed, no practice gap", "country": "Saudi Arabia", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "Saudi Commission for Health Specialties (SCFHS)", "version": null, "filename": "SCFHS-service-guidance-map-ar-2.pdf", "status": "ok", "bytes": 320411, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/625c95d6cd272792.pdf", "url": "https://scfhs.org.sa/sites/default/files/2023-02/8208.pdf" }, { "id": "snle-doc-45b8ba", "title": "Procedural guide to submitting classification and registration applications", "country": "Saudi Arabia", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "Saudi Commission for Health Specialties (SCFHS)", "version": null, "filename": "SCFHS-classification-registration-procedure-ar.pdf", "status": "ok", "bytes": 445635, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/42425ae676dd767c.pdf", "url": "https://scfhs.org.sa/sites/default/files/2025-08/__%D8%A7%D9%84%D8%AF%D9%84%D9%8A%D9%84%20%D8%A7%D9%84%D8%A5%D8%AC%D8%B1%D8%A7%D8%A6%D9%8A%20%D9%84%D8%AA%D9%82%D8%AF%D9%8A%D9%85%20%D8%B7%D9%84%D8%A8%D8%A7%D8%AA%20%D8%A7%D9%84%D8%AA%D8%B5%D9%86%D9%8A%D9%81%20%D9%88%D8%A7%D9%84%D8%AA%D8%B3%D8%AC%D9%8A%D9%84.pdf" }, { "id": "snle-doc-f59ff2", "title": "Executive rules of the general regulation for professional classification and registration", "country": "Saudi Arabia", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "Saudi Commission for Health Specialties (SCFHS)", "version": null, "filename": "SCFHS-classification-registration-rules-ar.pdf", "status": "ok", "bytes": 1328309, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/aa87a24edff42bc2.pdf", "url": "https://scfhs.org.sa/sites/default/files/2022-06/executive%20roles%20of%20general%20classification%20%26%20regestration%20(1).pdf" }, { "id": "snle-customer-reference-kit-for-scfhs-en-curren-8ab173", "title": "Customer Reference Kit for SCFHS - EN (Current Contract)", "country": "Saudi Arabia", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "DataFlow Group, SCFHS verification", "version": null, "filename": "DataFlow-customer-reference-kit-for-scfhs-en-current-contract.pdf", "status": "ok", "bytes": 365992, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/7e389fd3d3d89954.pdf", "url": "https://dataflowgroup.com/wp-content/uploads/2024/09/Customer-Reference-Kit-for-SCFHS-EN-Current-Contract-2.pdf" }, { "id": "snle-frequently-asked-questions-faqs-for-scfhs-bbc16d", "title": "Frequently Asked Questions (FAQs) (For SCFHS applications)", "country": "Saudi Arabia", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "DataFlow Group, SCFHS verification", "version": null, "filename": "DataFlow-frequently-asked-questions-faqs-for-scfhs-applications.pdf", "status": "ok", "bytes": 158024, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/a7a9d919d51d6709.pdf", "url": "https://dataflowgroup.com/wp-content/uploads/2026/12/FAQ_SCFHS.pdf" }, { "id": "snle-letter-of-authorization-8bcdb2", "title": "Letter of Authorization", "country": "Saudi Arabia", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "DataFlow Group, SCFHS verification", "version": null, "filename": "DataFlow-letter-of-authorization.pdf", "status": "ok", "bytes": 122131, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/7d5b4f933ca20f62.pdf", "url": "https://dataflowgroup.com/wp-content/uploads/2024/09/SCHS-LOA-7.pdf" }, { "id": "snle-international-test-scheduling-form-bf0a2e", "title": "INTERNATIONAL TEST SCHEDULING FORM", "country": "Saudi Arabia", "purpose": "exam", "section": "forms", "link_only": false, "authority": "Prometric, SCFHS examinations", "version": null, "filename": "Prometric-international-test-scheduling-form.pdf", "status": "ok", "bytes": 399378, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/6e7eca977033ce4d.pdf", "url": "https://www.prometric.com/files/SCFHS_Application_Form.pdf" }, { "id": "snle-important-test-day-checklist-ea3dbd", "title": "Important Test Day Checklist", "country": "Saudi Arabia", "purpose": "exam", "section": "forms", "link_only": false, "authority": "Prometric, SCFHS examinations", "version": null, "filename": "Prometric-important-test-day-checklist.pdf", "status": "ok", "bytes": 144288, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/8a7d54b106f909ff.pdf", "url": "https://www.prometric.com/files/ImportantTestDayChecklist.pdf" }, { "id": "snle-saudi-commission-for-health-specialties-sc-936acd", "title": "Saudi Commission for Health Specialties (SCFHS) – Frequently Asked Questions", "country": "Saudi Arabia", "purpose": "exam", "section": "forms", "link_only": false, "authority": "Prometric, SCFHS examinations", "version": null, "filename": "Prometric-saudi-commission-for-health-specialties-scfhs-frequently-ask.pdf", "status": "ok", "bytes": 139343, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/fd016fe3dfc30a8b.pdf", "url": "https://www.prometric.com/files/2022-02/SCFHS_FAQ.pdf" }, { "id": "snle-saudi-commission-for-health-specialties-ex-c19159", "title": "Saudi Commission for Health Specialties Exams — Minimum Qualifications Required", "country": "Saudi Arabia", "purpose": "exam", "section": "forms", "link_only": false, "authority": "Prometric, SCFHS examinations", "version": null, "filename": "Prometric-saudi-commission-for-health-specialties-exams-minimum-qualif.pdf", "status": "ok", "bytes": 78885, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/e1b727577e608891.pdf", "url": "https://www.prometric.com/files/SCHSMinimumQualifications.pdf" }, { "id": "snle-saudi-nursing-licensure-examination-snle-e-68d3f3", "title": "Saudi Nursing Licensure Examination (SNLE) — Examination Content Guideline", "country": "Saudi Arabia", "purpose": "exam", "section": "forms", "link_only": false, "authority": "Saudi Commission for Health Specialties (SCFHS)", "version": null, "filename": "SCFHS-saudi-nursing-licensure-examination-snle-examination-content.pdf", "status": "ok", "bytes": 320804, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/3468cd8dfd22340d.pdf", "url": "https://scfhs.org.sa/sites/default/files/2025-09/SNLE%20Applicant%20Guide%20.pdf" }, { "id": "snle-saudi-nursing-licensure-examination-snle-e-ada256", "title": "Saudi Nursing Licensure Examination (SNLE) — Examination Content Guideline", "country": "Saudi Arabia", "purpose": "exam", "section": "forms", "link_only": false, "authority": "Saudi Commission for Health Specialties (SCFHS)", "version": "2024 edition", "filename": "SCFHS-saudi-nursing-licensure-examination-snle-examination-content-2.pdf", "status": "ok", "bytes": 282099, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/0713d684ad8bdba5.pdf", "url": "https://scfhs.org.sa/sites/default/files/2024-10/SNLE%20Applicant%20Guide%202024.pdf" }, { "id": "snle-clinical-or-practical-experience-form-for-c6878c", "title": "Clinical or Practical Experience Form for the Matching System 2026", "country": "Saudi Arabia", "purpose": "academic", "section": "forms", "link_only": false, "authority": "Saudi Commission for Health Specialties (SCFHS)", "version": null, "filename": "SCFHS-clinical-or-practical-experience-form-for-the-matching-syste.pdf", "status": "ok", "bytes": 1501677, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/3f27b55f7998ab39.pdf", "url": "https://scfhs.org.sa/sites/default/files/2026-01/ClinicalExperince.pdf" }, { "id": "nclex-breakdown-of-international-nursing-educati-20b912", "title": "Breakdown of International Nursing Educational Program", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "California Board of Registered Nursing", "version": null, "filename": "CA-BRN-breakdown-of-international-nursing-educational-program.pdf", "status": "ok", "bytes": 333331, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/99d8d22e6db83787.pdf", "url": "https://www.rn.ca.gov/pdfs/applicants/breakdown.pdf" }, { "id": "nclex-ca-rn-licensure-qualifications-for-graduat-cdce5b", "title": "CA RN Licensure Qualifications for Graduates of International Nursing Program", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "California Board of Registered Nursing", "version": null, "filename": "CA-BRN-ca-rn-licensure-qualifications-for-graduates-of-internationa.pdf", "status": "ok", "bytes": 388574, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/6be04eb90dcfc52d.pdf", "url": "https://www.rn.ca.gov/pdfs/education/edp-i-35.pdf" }, { "id": "nclex-certification-of-exemption-identification-e69739", "title": "Certification of Exemption — Identification and Reporting Child Abuse and Maltreatment Training", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "New York State Education Department", "version": null, "filename": "NY-SED-certification-of-exemption-identification-and-reporting-chil.pdf", "status": "ok", "bytes": 747335, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/dcf8285e3c20a363.pdf", "url": "https://www.op.nysed.gov/sites/op/files/documents/form1ce.pdf" }, { "id": "nclex-continental-testing-services-cts-online-ap-f2f854", "title": "Continental Testing Services (CTS) Online Application Instructions (Illinois Registered Professional Nurse – 041)", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "Illinois Department of Financial and Professional Regulation", "version": null, "filename": "Illinois-IDFPR-continental-testing-services-cts-online-application-instruct.pdf", "status": "ok", "bytes": 194279, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/a5e70c5bdda03562.pdf", "url": "https://idfpr.illinois.gov/content/dam/soi/en/web/idfpr/forms/dpr/2026-11-25-nurse-online-application-instructions.pdf" }, { "id": "nclex-examination-application-fees-and-instructi-e05bb5", "title": "Examination Application Fees and Instructions", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "California Board of Registered Nursing", "version": null, "filename": "CA-BRN-examination-application-fees-and-instructions.pdf", "status": "ok", "bytes": 1258067, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/cbc89240906f991a.pdf", "url": "https://www.rn.ca.gov/pdfs/applicants/exam-app.pdf" }, { "id": "nclex-general-nursing-program-overview-questionn-b762a1", "title": "General Nursing Program Overview Questionnaire and Components", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "California Board of Registered Nursing", "version": null, "filename": "CA-BRN-general-nursing-program-overview-questionnaire-and-component.pdf", "status": "ok", "bytes": 493194, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/970e2ea90a1685cb.pdf", "url": "https://www.rn.ca.gov/pdfs/applicants/programquestions.pdf" }, { "id": "nclex-instruction-sheet-registered-nurse-examina-9d4e4b", "title": "Instruction Sheet, Registered Nurse — Examination, Endorsement, Restoration", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "Illinois Department of Financial and Professional Regulation", "version": null, "filename": "Illinois-IDFPR-instruction-sheet-registered-nurse-examination-endorsement-r.pdf", "status": "ok", "bytes": 569937, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/2d1be884489d899f.pdf", "url": "https://idfpr.illinois.gov/content/dam/soi/en/web/idfpr/renewals/apply/forms/RN-EX.pdf" }, { "id": "nclex-international-diploma-verification-form-dd6291", "title": "International Diploma Verification Form", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "California Board of Registered Nursing", "version": null, "filename": "CA-BRN-international-diploma-verification-form.pdf", "status": "ok", "bytes": 88968, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/560d2e03426eee95.pdf", "url": "https://www.rn.ca.gov/pdfs/applicants/intldipverif.pdf" }, { "id": "nclex-international-license-verification-form-299d36", "title": "International License Verification Form", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "California Board of Registered Nursing", "version": null, "filename": "CA-BRN-international-license-verification-form.pdf", "status": "ok", "bytes": 88960, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/c092a34e24eabf4d.pdf", "url": "https://www.rn.ca.gov/pdfs/applicants/intllicverif.pdf" }, { "id": "nclex-licensure-information-for-applicants-educa-e1bdf8", "title": "Licensure Information for Applicants Educated Outside the US", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "Florida Board of Nursing", "version": null, "filename": "Florida-BON-licensure-information-for-applicants-educated-outside-the-us.pdf", "status": "ok", "bytes": 195353, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/05a8126e85c588ea.pdf", "url": "https://floridasnursing.gov/forms/licensure-info-edu-outside-us.pdf" }, { "id": "nclex-nurse-form-2-certification-of-professional-929792", "title": "Nurse Form 2 Certification of Professional Education", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "New York State Education Department", "version": null, "filename": "NY-SED-nurse-form-2-certification-of-professional-education.pdf", "status": "ok", "bytes": 760924, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/980ecc3f5f76d691.pdf", "url": "https://www.op.nysed.gov/sites/op/files/2023-02/nurse2.pdf" }, { "id": "nclex-nurse-form-2f-certification-of-foreign-edu-df9678", "title": "Nurse Form 2F Certification of Foreign Education", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "New York State Education Department", "version": null, "filename": "NY-SED-nurse-form-2f-certification-of-foreign-education.pdf", "status": "ok", "bytes": 674713, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/5c58fec5cdd84da6.pdf", "url": "https://www.op.nysed.gov/sites/op/files/2023-03/nurse2f.pdf" }, { "id": "nclex-nurse-form-3-verification-of-other-profess-6b596b", "title": "Nurse Form 3 — Verification of Other Professional Licensure/Certification", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "New York State Education Department", "version": null, "filename": "NY-SED-nurse-form-3-verification-of-other-professional-licensure-ce.pdf", "status": "ok", "bytes": 757860, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/10e99a1466113da2.pdf", "url": "https://www.op.nysed.gov/sites/op/files/2023-02/nurse3.pdf" }, { "id": "nclex-nurse-form-3f-verification-of-foreign-prof-1ca6b4", "title": "Nurse Form 3F Verification of Foreign Professional Licensure/Certification", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "New York State Education Department", "version": null, "filename": "NY-SED-nurse-form-3f-verification-of-foreign-professional-licensure.pdf", "status": "ok", "bytes": 681328, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/248f9f774d97fe25.pdf", "url": "https://www.op.nysed.gov/sites/op/files/2023-02/nurse3f.pdf" }, { "id": "nclex-nurse-form-5cs-certification-of-supervisio-719498", "title": "Nurse Form 5CS Certification of Supervision for Limited Permit", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "New York State Education Department", "version": null, "filename": "NY-SED-nurse-form-5cs-certification-of-supervision-for-limited-perm.pdf", "status": "ok", "bytes": 730744, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/b6f04903a63cb574.pdf", "url": "https://www.op.nysed.gov/sites/op/files/2022-03/nurse5cs.pdf" }, { "id": "nclex-nursing-examination-application-f586c6", "title": "Nursing Examination Application", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "Florida Board of Nursing", "version": null, "filename": "Florida-BON-nursing-examination-application.pdf", "status": "ok", "bytes": 3755083, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/af4a1d67d305bb86.pdf", "url": "https://floridasnursing.gov/applications/nursing-examination-app.pdf" }, { "id": "nclex-online-rn-initial-exam-application-instruc-c724a2", "title": "Online RN Initial Exam Application Instructions", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "California Board of Registered Nursing", "version": null, "filename": "CA-BRN-online-rn-initial-exam-application-instructions.pdf", "status": "ok", "bytes": 1328728, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/b7390270b2e2c99c.pdf", "url": "https://www.rn.ca.gov/pdfs/applicants/exam-app-instructions.pdf" }, { "id": "nclex-rn-applicant-checklist-b90674", "title": "RN Applicant Checklist", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "New York State Education Department", "version": null, "filename": "NY-SED-rn-applicant-checklist.pdf", "status": "ok", "bytes": 109601, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/3004e3bf308d9c5e.pdf", "url": "https://www.op.nysed.gov/sites/op/files/2023-10/RNChecklist.pdf" }, { "id": "nclex-rn-exam-sample-app-be38fb", "title": "RN Exam Sample APP", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "Ohio Board of Nursing", "version": null, "filename": "Ohio-BON-rn-exam-sample-app.pdf", "status": "ok", "bytes": 1515613, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/430f234ae3685594.pdf", "url": "https://dam.assets.ohio.gov/image/upload/nursing.ohio.gov/uploads/2021/04/RN-Exam-Sample-APP.pdf" }, { "id": "nclex-social-security-number-affidavit-9c1c2a", "title": "Social Security Number Affidavit", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "Illinois Department of Financial and Professional Regulation", "version": null, "filename": "Illinois-IDFPR-social-security-number-affidavit.pdf", "status": "ok", "bytes": 183718, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/82c49a74335339cc.pdf", "url": "https://idfpr.illinois.gov/content/dam/soi/en/web/idfpr/forms/online/SSNAffidavit.pdf" }, { "id": "nclex-2026-nclex-examination-candidate-bulletin-ee50f3", "title": "2026 NCLEX Examination Candidate Bulletin", "country": "United States", "purpose": "exam", "section": "forms", "link_only": false, "authority": "NCSBN", "version": null, "filename": "NCSBN-2026-nclex-examination-candidate-bulletin.pdf", "status": "ok", "bytes": 5405033, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/d48dbff8835acd99.pdf", "url": "https://www.nclex.com/files/2026_NCLEX_Candidate_Bulletin_English.pdf" }, { "id": "nclex-2026-nclex-rn-test-plan-17c487", "title": "2026 NCLEX-RN Test Plan", "country": "United States", "purpose": "exam", "section": "forms", "link_only": false, "authority": "NCSBN", "version": null, "filename": "NCSBN-2026-nclex-rn-test-plan.pdf", "status": "ok", "bytes": 1248303, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/c5764258a05be3bc.pdf", "url": "https://www.nclex.com/files/2026_rn_test-plan.pdf" }, { "id": "nclex-international-pearson-professional-center-d81b92", "title": "International Pearson Professional Center Sites and Addresses", "country": "United States", "purpose": "exam", "section": "forms", "link_only": false, "authority": "NCSBN", "version": "October 2026", "filename": "NCSBN-international-pearson-professional-center-sites-and-addresse.pdf", "status": "ok", "bytes": 144679, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/6e6bae96330ab299.pdf", "url": "https://www.nclex.com/files/October_2026_Quarterly_International_Test_Centers_Information.pdf" }, { "id": "nclex-international-pearson-professional-center-e8a92a", "title": "International Pearson Professional Center Sites and Addresses", "country": "United States", "purpose": "exam", "section": "forms", "link_only": false, "authority": "NCSBN", "version": "January 2026", "filename": "NCSBN-international-pearson-professional-center-sites-and-addresse-2.pdf", "status": "ok", "bytes": 141849, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/4bb79b08868606bf.pdf", "url": "https://www.ncsbn.org/files/January_2026_Quarterly_International_Test_Centers_Information.pdf" }, { "id": "nclex-international-pearson-professional-center-0ae26d", "title": "International Pearson Professional Center Sites and Addresses", "country": "United States", "purpose": "exam", "section": "forms", "link_only": false, "authority": "NCSBN", "version": "October 2025", "filename": "NCSBN-international-pearson-professional-center-sites-and-addresse-3.pdf", "status": "ok", "bytes": 140695, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/8b5b801446e5cb17.pdf", "url": "https://www.nclex.com/files/October_2025_Quarterly_International_Test_Centers_Information.pdf" }, { "id": "nclex-international-pearson-professional-center-3f3f8c", "title": "International Pearson Professional Center Sites and Addresses", "country": "United States", "purpose": "exam", "section": "forms", "link_only": false, "authority": "NCSBN", "version": "February 2025", "filename": "NCSBN-international-pearson-professional-center-sites-and-addresse-4.pdf", "status": "ok", "bytes": 141575, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/71d5671840c6e60e.pdf", "url": "https://www.nclex.com/files/February_2025_Quarterly_International_Test_Centers_Information.pdf" }, { "id": "nclex-nclex-rn-test-plan-19456c", "title": "NCLEX-RN Test Plan", "country": "United States", "purpose": "exam", "section": "forms", "link_only": false, "authority": "NCSBN", "version": "2023 edition", "filename": "NCSBN-nclex-rn-test-plan.pdf", "status": "ok", "bytes": 577080, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/b555b210ba025727.pdf", "url": "https://ncsbn.org/public-files/2023_RN_Test%20Plan_English_FINAL.pdf" }, { "id": "nclex-national-council-licensure-exam-nclex-educ-9eb737", "title": "National Council Licensure Exam (NCLEX) Education Codes", "country": "United States", "purpose": "exam", "section": "forms", "link_only": false, "authority": "NCSBN", "version": "November 2026", "filename": "NCSBN-national-council-licensure-exam-nclex-education-codes.pdf", "status": "ok", "bytes": 2083897, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/c39e28774b8e39a4.pdf", "url": "https://www.nclex.com/files/NCSBN%20NCLEX%20Education%20Codes_November%202026.pdf" }, { "id": "nclex-the-pathway-to-practice-585579", "title": "The Pathway to Practice", "country": "United States", "purpose": "exam", "section": "forms", "link_only": false, "authority": "NCSBN", "version": null, "filename": "NCSBN-the-pathway-to-practice.pdf", "status": "ok", "bytes": 284771, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/6a8db8d51b90156c.pdf", "url": "https://www.nclex.com/files/2026_nclex_info_flyer.pdf" }, { "id": "nclex-application-for-permanent-employment-certi-cc6068", "title": "Application for Permanent Employment Certification (Form ETA-9089)", "country": "United States", "purpose": "immigration", "section": "forms", "link_only": false, "authority": "US Department of Labor", "version": null, "filename": "US-DOL-application-for-permanent-employment-certification-form-eta.pdf", "status": "ok", "bytes": 563395, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/5ced97733fb99072.pdf", "url": "https://www.dol.gov/sites/dolgov/files/ETA/oflc/pdfs/ETA-9089.pdf" }, { "id": "sa-scfhs-trainee-leave", "title": "Trainee Leave Application Form", "country": "Saudi Arabia", "purpose": "leave", "section": "forms", "link_only": false, "authority": "Saudi Commission for Health Specialties (SCFHS)", "version": "No version code printed; the file was last revised in 2017", "filename": "SCFHS-trainee-leave-application-form.pdf", "status": "ok", "bytes": 498492, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/398b09a89847267e.pdf", "url": "https://scfhs.org.sa/sites/default/files/2022-01/nmwdhj_ajazt_mtdrb.pdf" }, { "id": "sa-scfhs-defer-withdraw", "title": "Deferral, interruption or withdrawal request", "country": "Saudi Arabia", "purpose": "academic", "section": "forms", "link_only": false, "authority": "Saudi Commission for Health Specialties (SCFHS)", "version": "October 2023 edition", "filename": "SCFHS-defer-interrupt-withdraw-form.pdf", "status": "ok", "bytes": 235464, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/343dde6032c9e377.pdf", "url": "https://portal.scfhs.org.sa/assets/files/%D9%86%D9%85%D9%88%D8%B0%D8%AC%20%D8%A7%D9%86%D9%82%D8%B7%D8%A7%D8%B9%20-%20%D8%AA%D8%A3%D8%AC%D9%8A%D9%84%20-%20%D8%A7%D9%86%D8%B3%D8%AD%D8%A7%D8%A8%20%20%D8%A7%D9%83%D8%AA%D9%88%D8%A8%D8%B1%202023.pdf" }, { "id": "sa-scfhs-classification-change", "title": "Change of professional classification request", "country": "Saudi Arabia", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "Saudi Commission for Health Specialties (SCFHS)", "version": "No version code printed; the file was last revised in 2019", "filename": "SCFHS-classification-change-form.pdf", "status": "ok", "bytes": 312129, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/1a5ec2ea7caff510.pdf", "url": "https://scfhs.org.sa/sites/default/files/2022-06/nmwdhj_tghyyr_tsnyf.pdf" }, { "id": "sa-scfhs-exam-arrangements", "title": "Special arrangements for sitting an SCFHS examination", "country": "Saudi Arabia", "purpose": "exam", "section": "forms", "link_only": false, "authority": "Saudi Commission for Health Specialties (SCFHS)", "version": "FRM.EAA.611.6.2022.V2.0", "filename": "SCFHS-exam-special-arrangements-form.pdf", "status": "ok", "bytes": 158903, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/a6cd8a509b221c27.pdf", "url": "https://scfhs.org.sa/sites/default/files/2023-12/nmwdhj_thyyt_ada_alakhtbar.pdf" }, { "id": "sa-scfhs-training-centre-transfer", "title": "Request to move to another training centre", "country": "Saudi Arabia", "purpose": "academic", "section": "forms", "link_only": false, "authority": "Saudi Commission for Health Specialties (SCFHS)", "version": "Form 1, revised March 2021", "filename": "SCFHS-training-centre-transfer-form.pdf", "status": "ok", "bytes": 1315096, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/b4d89934eb4c6079.pdf", "url": "https://scfhs.org.sa/sites/default/files/2022-01/nmwdhj_tghyyr_almrkz_altdryby_aw_almjmw_t_altdrybyt.pdf" }, { "id": "eg-nosi-form-1", "title": "Form 1 - request to insure one person", "country": "Egypt", "purpose": "employment", "section": "forms", "link_only": false, "authority": "National Authority for Social Insurance (NOSI)", "version": "No version code printed", "filename": "NOSI-form-1-insure-one-person.pdf", "status": "ok", "bytes": 755518, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/cacd8f9b25815750.pdf", "url": "https://www.nosi.gov.eg/ar/Services/SiteAssets/Pages/Info/ANewEmployerFile/%D9%86%D9%85%D9%88%D8%B0%D8%AC%20%D8%B1%D9%82%D9%85%201%20%D8%B7%D9%84%D8%A8%20%D8%A7%D8%B4%D8%AA%D8%B1%D8%A7%D9%83%20%D9%85%D8%A4%D9%85%D9%86%20%D8%B9%D9%84%D9%8A%D9%87.pdf" }, { "id": "eg-nosi-form-2", "title": "Form 2 - establishment subscription or change of insured data", "country": "Egypt", "purpose": "employment", "section": "forms", "link_only": false, "authority": "National Authority for Social Insurance (NOSI)", "version": "No version code printed", "filename": "NOSI-form-2-establishment-subscription.pdf", "status": "ok", "bytes": 343378, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/531649b1b5398756.pdf", "url": "https://www.nosi.gov.eg/ar/Services/SiteAssets/Pages/Info/ANewEmployerFile/%D9%86%D9%85%D9%88%D8%B0%D8%AC%20%D8%B1%D9%82%D9%85%202%20%D8%B7%D9%84%D8%A8%20%D8%A7%D8%B4%D8%AA%D8%B1%D8%A7%D9%83%20%D9%85%D9%86%D8%B4%D8%A3%D8%A9%20%D8%A3%D9%88%20%D8%A5%D8%AE%D8%B7%D8%A7%D8%B1%20%D8%AA%D8%B9%D8%AF%D9%8A%D9%84%20%D8%A8%D9%8A%D8%A7%D9%86%D8%A7%D8%AA%20%D8%A7%D9%84%D9%85%D8%A4%D9%85%D9%86%20%D8%B9%D9%84%D9%8A%D9%87%D9%85%20%D9%88%D8%A3%D8%AC%D9%88%D8%B1%D9%87%D9%85.pdf" }, { "id": "eg-nosi-form-6", "title": "Form 6 - notice that an insured person has left", "country": "Egypt", "purpose": "employment", "section": "forms", "link_only": false, "authority": "National Authority for Social Insurance (NOSI)", "version": "No version code printed", "filename": "NOSI-form-6-end-of-insurance.pdf", "status": "ok", "bytes": 555428, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/9900354061839733.pdf", "url": "https://www.nosi.gov.eg/ar/Services/SiteAssets/Pages/Info/NotifyTermSecuredSubsEmp/%D9%86%D9%85%D9%88%D8%B0%D8%AC%206%20%D8%A5%D8%AE%D8%B7%D8%A7%D8%B1%20%D8%A8%D8%A5%D9%86%D8%AA%D9%87%D8%A7%D8%A1%20%D9%85%D8%A4%D9%85%D9%86%20%D8%B9%D9%84%D9%8A%D9%87.pdf" }, { "id": "eg-nosi-form-44-leave", "title": "Form 44 - buying back a period of leave", "country": "Egypt", "purpose": "leave", "section": "forms", "link_only": false, "authority": "National Authority for Social Insurance (NOSI)", "version": "Ministerial decision 554 of 2007", "filename": "NOSI-form-44-buy-back-leave.pdf", "status": "ok", "bytes": 92705, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/83519d749cbb766b.pdf", "url": "https://www.nosi.gov.eg/ar/Services/SiteAssets/Pages/Info/PurchaseDurationLeave79/07%20-%2044%20-%20%D9%86%D9%85%D9%88%D8%B0%D8%AC.pdf" }, { "id": "eg-nosi-abroad-income", "title": "Request to change the contribution band of an Egyptian working abroad", "country": "Egypt", "purpose": "employment", "section": "forms", "link_only": false, "authority": "National Authority for Social Insurance (NOSI)", "version": "No version code printed", "filename": "NOSI-change-contribution-band-working-abroad.pdf", "status": "ok", "bytes": 68069, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/591e913003e16212.pdf", "url": "https://www.nosi.gov.eg/ar/Services/SiteAssets/Pages/Info/WorkingAbroad/%D8%B7%D9%84%D8%A8%20%D8%AA%D8%B9%D8%AF%D9%8A%D9%84%20%D9%81%D8%A6%D8%A9%20%D8%AF%D8%AE%D9%84%20%D8%A7%D9%84%D8%A7%D8%B4%D8%AA%D8%B1%D8%A7%D9%83%20%D9%84%D9%85%D8%B5%D8%B1%D9%8A%20%D9%8A%D8%B9%D9%85%D9%84%20%D9%81%D9%89%20%D8%A7%D9%84%D8%AE%D8%A7%D8%B1%D8%AC.pdf" }, { "id": "us-irs-w4", "title": "Form W-4, Employee withholding certificate (2026)", "country": "United States", "purpose": "employment", "section": "forms", "link_only": false, "authority": "Internal Revenue Service", "version": "2026 edition", "filename": "IRS-form-W-4-2026.pdf", "status": "ok", "bytes": 208845, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/92444d8856ce55d9.pdf", "url": "https://www.irs.gov/pub/irs-pdf/fw4.pdf" }, { "id": "ae-dha-licensing-manual", "title": "Manual for Licensing Healthcare Professionals (DHA)", "country": "United Arab Emirates", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "Dubai Health Authority (DHA)", "version": "Version 1.4, effective 30 September 2026", "filename": "DHA-manual-for-licensing-healthcare-professionals-v1.4.pdf", "status": "ok", "bytes": 1089148, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/4f0cffe13bbad935.pdf", "url": "https://www.dha.gov.ae/attachments/regulatoryDocuments/1790949482460-374216735.pdf" }, { "id": "ae-dha-sheryan-guide", "title": "Sheryan: professional registration and licence activation (user guide)", "country": "United Arab Emirates", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "Dubai Health Authority (DHA)", "version": "User guide, last updated December 2020", "filename": "DHA-Sheryan-professional-registration-guide.pdf", "status": "ok", "bytes": 2280784, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/eb13ae13fec643ce.pdf", "url": "https://www.dha.gov.ae/uploads/022022/NRG%20APL%202020202221941.pdf" }, { "id": "ae-mohap-pqr", "title": "Unified healthcare professional qualification requirements (MOHAP)", "country": "United Arab Emirates", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "Ministry of Health and Prevention (MOHAP)", "version": "Version 2.0", "filename": "MOHAP-unified-professional-qualification-requirements-v2.pdf", "status": "ok", "bytes": 1709108, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/5049523b607141d5.pdf", "url": "https://mohap.gov.ae/documents/20117/1212145/PQR+V02_-+1670KB.pdf/1584a424-1dba-2e3a-f7d6-33077293b61a?t=1739120277030" }, { "id": "ae-mohap-nursing-renewal", "title": "Renewal of licences for nursing and medical professionals (MOHAP)", "country": "United Arab Emirates", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "Ministry of Health and Prevention (MOHAP)", "version": "Published April 2025", "filename": "MOHAP-renewal-of-nursing-licences.pdf", "status": "ok", "bytes": 356178, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/b1d259e6a8668c7f.pdf", "url": "https://mohap.gov.ae/documents/20117/0/Renewal+of+Licenses+for+Nursing+and+Medical+Professionals+_+Ministry+of+Health+and+Prevention+-+UAE.pdf/f89dcbf8-ed8d-57f1-9667-0fb144de7124?t=1745908989408" }, { "id": "us-ien-resource-manual-fffcb0", "title": "Licensure of Internationally Educated Nurses: A Resource Manual", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": false, "authority": "NCSBN", "version": "Copyright 2015, 2023", "filename": "NCSBN-ien-resource-manual.pdf", "status": "ok", "bytes": 1269778, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/12ce10203ac1ea54.pdf", "url": "https://www.ncsbn.org/public-files/23_IEN_manual.pdf" }, { "id": "eg-zu-nursing-graduate-guide", "title": "Faculty of Nursing graduate guide 2017", "country": "Egypt", "purpose": "academic", "section": "guides", "link_only": false, "authority": "Zagazig University, Faculty of Nursing", "version": "2017", "filename": "Zagazig-nursing-graduate-guide-2017.pdf", "status": "ok", "bytes": 801934, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/2d7adc66c85be3d4.pdf", "url": "http://www.fadmin.zu.edu.eg/UpFiles/Articles/1790_85_154_AR_20171224192333_480.pdf" }, { "id": "in-delhi-metro-step-free-access", "title": "Delhi Metro step-free access: lifts and gates station by station", "country": "India", "purpose": "travel", "section": "guides", "link_only": false, "authority": "Delhi Metro Rail Corporation", "version": "6 March 2021", "filename": "Delhi-Metro-step-free-access-2021.pdf", "status": "ok", "bytes": 296526, "content_type": "application/pdf", "last_verified": "2026-12-08T13:34:42+00:00", "download": "files/60aca5e560f3eede.pdf", "url": "https://delhimetrorail.com/otherdocuments/Divyangjan%20Website-6-03-21.pdf" }, { "id": "us-tx-bon-cbc-fp", "title": "Criminal background check and fingerprint form (no SSN)", "country": "United States", "purpose": "licensure", "section": "forms", "link_only": true, "authority": "Texas Board of Nursing", "version": "Not read: the publisher refuses automated checks", "filename": null, "status": "link", "bytes": null, "content_type": null, "last_verified": "2026-12-08", "download": null, "url": "https://www.bon.texas.gov/pdfs/forms_pdfs/applications_pdfs/CBCFPNOSSN.pdf" }, { "id": "us-uscis-g-1055", "title": "USCIS fee schedule (Form G-1055)", "country": "United States", "purpose": "immigration", "section": "forms", "link_only": true, "authority": "US Citizenship and Immigration Services", "version": "Not read: the publisher refuses automated checks", "filename": null, "status": "link", "bytes": null, "content_type": null, "last_verified": "2026-12-08", "download": null, "url": "https://www.uscis.gov/sites/default/files/document/forms/g-1055.pdf" }] };
const DOC_LINKS = { "https://scfhs.org.sa/sites/default/files/2024-08/The%20Scope%20of%20Nursing%20and%20Midwifery%20Practice%20in%20Saudi%20Arabia%20%20%282%29_0.pdf": "snle-scope-of-nursing-and-midwifery-practice-in-799caf", "https://scfhs.org.sa/sites/default/files/2022-02/alrswm_0.pdf": "snle-doc-725c98", "https://scfhs.org.sa/sites/default/files/2023-11/10344alkhrytt_alarshadyt.pdf": "snle-doc-dd4c03", "https://scfhs.org.sa/sites/default/files/2023-02/8208.pdf": "snle-doc-ce2885", "https://scfhs.org.sa/sites/default/files/2025-08/__%D8%A7%D9%84%D8%AF%D9%84%D9%8A%D9%84%20%D8%A7%D9%84%D8%A5%D8%AC%D8%B1%D8%A7%D8%A6%D9%8A%20%D9%84%D8%AA%D9%82%D8%AF%D9%8A%D9%85%20%D8%B7%D9%84%D8%A8%D8%A7%D8%AA%20%D8%A7%D9%84%D8%AA%D8%B5%D9%86%D9%8A%D9%81%20%D9%88%D8%A7%D9%84%D8%AA%D8%B3%D8%AC%D9%8A%D9%84.pdf": "snle-doc-45b8ba", "https://scfhs.org.sa/sites/default/files/2022-06/executive%20roles%20of%20general%20classification%20%26%20regestration%20(1).pdf": "snle-doc-f59ff2", "https://dataflowgroup.com/wp-content/uploads/2024/09/Customer-Reference-Kit-for-SCFHS-EN-Current-Contract-2.pdf": "snle-customer-reference-kit-for-scfhs-en-curren-8ab173", "https://dataflowgroup.com/wp-content/uploads/2026/12/FAQ_SCFHS.pdf": "snle-frequently-asked-questions-faqs-for-scfhs-bbc16d", "https://dataflowgroup.com/wp-content/uploads/2024/09/SCHS-LOA-7.pdf": "snle-letter-of-authorization-8bcdb2", "https://www.prometric.com/files/SCFHS_Application_Form.pdf": "snle-international-test-scheduling-form-bf0a2e", "https://www.prometric.com/files/ImportantTestDayChecklist.pdf": "snle-important-test-day-checklist-ea3dbd", "https://www.prometric.com/files/2022-02/SCFHS_FAQ.pdf": "snle-saudi-commission-for-health-specialties-sc-936acd", "https://www.prometric.com/files/SCHSMinimumQualifications.pdf": "snle-saudi-commission-for-health-specialties-ex-c19159", "https://scfhs.org.sa/sites/default/files/2025-09/SNLE%20Applicant%20Guide%20.pdf": "snle-saudi-nursing-licensure-examination-snle-e-68d3f3", "https://scfhs.org.sa/sites/default/files/2024-10/SNLE%20Applicant%20Guide%202024.pdf": "snle-saudi-nursing-licensure-examination-snle-e-ada256", "https://scfhs.org.sa/sites/default/files/2026-01/ClinicalExperince.pdf": "snle-clinical-or-practical-experience-form-for-c6878c", "https://www.rn.ca.gov/pdfs/applicants/breakdown.pdf": "nclex-breakdown-of-international-nursing-educati-20b912", "https://www.rn.ca.gov/pdfs/education/edp-i-35.pdf": "nclex-ca-rn-licensure-qualifications-for-graduat-cdce5b", "https://www.op.nysed.gov/sites/op/files/documents/form1ce.pdf": "nclex-certification-of-exemption-identification-e69739", "https://idfpr.illinois.gov/content/dam/soi/en/web/idfpr/forms/dpr/2026-11-25-nurse-online-application-instructions.pdf": "nclex-continental-testing-services-cts-online-ap-f2f854", "https://www.rn.ca.gov/pdfs/applicants/exam-app.pdf": "nclex-examination-application-fees-and-instructi-e05bb5", "https://www.rn.ca.gov/pdfs/applicants/programquestions.pdf": "nclex-general-nursing-program-overview-questionn-b762a1", "https://idfpr.illinois.gov/content/dam/soi/en/web/idfpr/renewals/apply/forms/RN-EX.pdf": "nclex-instruction-sheet-registered-nurse-examina-9d4e4b", "https://www.rn.ca.gov/pdfs/applicants/intldipverif.pdf": "nclex-international-diploma-verification-form-dd6291", "https://www.rn.ca.gov/pdfs/applicants/intllicverif.pdf": "nclex-international-license-verification-form-299d36", "https://floridasnursing.gov/forms/licensure-info-edu-outside-us.pdf": "nclex-licensure-information-for-applicants-educa-e1bdf8", "https://www.op.nysed.gov/sites/op/files/2023-02/nurse2.pdf": "nclex-nurse-form-2-certification-of-professional-929792", "https://www.op.nysed.gov/sites/op/files/2023-03/nurse2f.pdf": "nclex-nurse-form-2f-certification-of-foreign-edu-df9678", "https://www.op.nysed.gov/sites/op/files/2023-02/nurse3.pdf": "nclex-nurse-form-3-verification-of-other-profess-6b596b", "https://www.op.nysed.gov/sites/op/files/2023-02/nurse3f.pdf": "nclex-nurse-form-3f-verification-of-foreign-prof-1ca6b4", "https://www.op.nysed.gov/sites/op/files/2022-03/nurse5cs.pdf": "nclex-nurse-form-5cs-certification-of-supervisio-719498", "https://floridasnursing.gov/applications/nursing-examination-app.pdf": "nclex-nursing-examination-application-f586c6", "https://www.rn.ca.gov/pdfs/applicants/exam-app-instructions.pdf": "nclex-online-rn-initial-exam-application-instruc-c724a2", "https://www.op.nysed.gov/sites/op/files/2023-10/RNChecklist.pdf": "nclex-rn-applicant-checklist-b90674", "https://dam.assets.ohio.gov/image/upload/nursing.ohio.gov/uploads/2021/04/RN-Exam-Sample-APP.pdf": "nclex-rn-exam-sample-app-be38fb", "https://idfpr.illinois.gov/content/dam/soi/en/web/idfpr/forms/online/SSNAffidavit.pdf": "nclex-social-security-number-affidavit-9c1c2a", "https://www.nclex.com/files/2026_NCLEX_Candidate_Bulletin_English.pdf": "nclex-2026-nclex-examination-candidate-bulletin-ee50f3", "https://ncsbn.org/public-files/NCLEX_Examination_Candidate_Bulletin_April_2026.pdf": "nclex-2026-nclex-examination-candidate-bulletin-ee50f3", "https://www.nclex.com/files/2026_rn_test-plan.pdf": "nclex-2026-nclex-rn-test-plan-17c487", "https://www.nclex.com/files/October_2026_Quarterly_International_Test_Centers_Information.pdf": "nclex-international-pearson-professional-center-d81b92", "https://www.ncsbn.org/files/January_2026_Quarterly_International_Test_Centers_Information.pdf": "nclex-international-pearson-professional-center-e8a92a", "https://www.nclex.com/files/October_2025_Quarterly_International_Test_Centers_Information.pdf": "nclex-international-pearson-professional-center-0ae26d", "https://www.nclex.com/files/February_2025_Quarterly_International_Test_Centers_Information.pdf": "nclex-international-pearson-professional-center-3f3f8c", "https://ncsbn.org/public-files/2023_RN_Test%20Plan_English_FINAL.pdf": "nclex-nclex-rn-test-plan-19456c", "https://www.nclex.com/files/NCSBN%20NCLEX%20Education%20Codes_November%202026.pdf": "nclex-national-council-licensure-exam-nclex-educ-9eb737", "https://www.nclex.com/files/2026_nclex_info_flyer.pdf": "nclex-the-pathway-to-practice-585579", "https://www.dol.gov/sites/dolgov/files/ETA/oflc/pdfs/ETA-9089.pdf": "nclex-application-for-permanent-employment-certi-cc6068", "https://scfhs.org.sa/sites/default/files/2022-01/nmwdhj_ajazt_mtdrb.pdf": "sa-scfhs-trainee-leave", "https://portal.scfhs.org.sa/assets/files/%D9%86%D9%85%D9%88%D8%B0%D8%AC%20%D8%A7%D9%86%D9%82%D8%B7%D8%A7%D8%B9%20-%20%D8%AA%D8%A3%D8%AC%D9%8A%D9%84%20-%20%D8%A7%D9%86%D8%B3%D8%AD%D8%A7%D8%A8%20%20%D8%A7%D9%83%D8%AA%D9%88%D8%A8%D8%B1%202023.pdf": "sa-scfhs-defer-withdraw", "https://scfhs.org.sa/sites/default/files/2022-06/nmwdhj_tghyyr_tsnyf.pdf": "sa-scfhs-classification-change", "https://scfhs.org.sa/sites/default/files/2023-12/nmwdhj_thyyt_ada_alakhtbar.pdf": "sa-scfhs-exam-arrangements", "https://scfhs.org.sa/sites/default/files/2022-01/nmwdhj_tghyyr_almrkz_altdryby_aw_almjmw_t_altdrybyt.pdf": "sa-scfhs-training-centre-transfer", "https://www.nosi.gov.eg/ar/Services/SiteAssets/Pages/Info/ANewEmployerFile/%D9%86%D9%85%D9%88%D8%B0%D8%AC%20%D8%B1%D9%82%D9%85%201%20%D8%B7%D9%84%D8%A8%20%D8%A7%D8%B4%D8%AA%D8%B1%D8%A7%D9%83%20%D9%85%D8%A4%D9%85%D9%86%20%D8%B9%D9%84%D9%8A%D9%87.pdf": "eg-nosi-form-1", "https://www.nosi.gov.eg/ar/Services/SiteAssets/Pages/Info/ANewEmployerFile/%D9%86%D9%85%D9%88%D8%B0%D8%AC%20%D8%B1%D9%82%D9%85%202%20%D8%B7%D9%84%D8%A8%20%D8%A7%D8%B4%D8%AA%D8%B1%D8%A7%D9%83%20%D9%85%D9%86%D8%B4%D8%A3%D8%A9%20%D8%A3%D9%88%20%D8%A5%D8%AE%D8%B7%D8%A7%D8%B1%20%D8%AA%D8%B9%D8%AF%D9%8A%D9%84%20%D8%A8%D9%8A%D8%A7%D9%86%D8%A7%D8%AA%20%D8%A7%D9%84%D9%85%D8%A4%D9%85%D9%86%20%D8%B9%D9%84%D9%8A%D9%87%D9%85%20%D9%88%D8%A3%D8%AC%D9%88%D8%B1%D9%87%D9%85.pdf": "eg-nosi-form-2", "https://www.nosi.gov.eg/ar/Services/SiteAssets/Pages/Info/NotifyTermSecuredSubsEmp/%D9%86%D9%85%D9%88%D8%B0%D8%AC%206%20%D8%A5%D8%AE%D8%B7%D8%A7%D8%B1%20%D8%A8%D8%A5%D9%86%D8%AA%D9%87%D8%A7%D8%A1%20%D9%85%D8%A4%D9%85%D9%86%20%D8%B9%D9%84%D9%8A%D9%87.pdf": "eg-nosi-form-6", "https://www.nosi.gov.eg/ar/Services/SiteAssets/Pages/Info/PurchaseDurationLeave79/07%20-%2044%20-%20%D9%86%D9%85%D9%88%D8%B0%D8%AC.pdf": "eg-nosi-form-44-leave", "https://www.nosi.gov.eg/ar/Services/SiteAssets/Pages/Info/WorkingAbroad/%D8%B7%D9%84%D8%A8%20%D8%AA%D8%B9%D8%AF%D9%8A%D9%84%20%D9%81%D8%A6%D8%A9%20%D8%AF%D8%AE%D9%84%20%D8%A7%D9%84%D8%A7%D8%B4%D8%AA%D8%B1%D8%A7%D9%83%20%D9%84%D9%85%D8%B5%D8%B1%D9%8A%20%D9%8A%D8%B9%D9%85%D9%84%20%D9%81%D9%89%20%D8%A7%D9%84%D8%AE%D8%A7%D8%B1%D8%AC.pdf": "eg-nosi-abroad-income", "https://www.irs.gov/pub/irs-pdf/fw4.pdf": "us-irs-w4", "https://www.dha.gov.ae/attachments/regulatoryDocuments/1790949482460-374216735.pdf": "ae-dha-licensing-manual", "https://www.dha.gov.ae/uploads/022022/NRG%20APL%202020202221941.pdf": "ae-dha-sheryan-guide", "https://mohap.gov.ae/documents/20117/1212145/PQR+V02_-+1670KB.pdf/1584a424-1dba-2e3a-f7d6-33077293b61a?t=1739120277030": "ae-mohap-pqr", "https://mohap.gov.ae/documents/20117/0/Renewal+of+Licenses+for+Nursing+and+Medical+Professionals+_+Ministry+of+Health+and+Prevention+-+UAE.pdf/f89dcbf8-ed8d-57f1-9667-0fb144de7124?t=1745908989408": "ae-mohap-nursing-renewal", "https://www.ncsbn.org/public-files/23_IEN_manual.pdf": "us-ien-resource-manual-fffcb0", "http://www.fadmin.zu.edu.eg/UpFiles/Articles/1790_85_154_AR_20171224192333_480.pdf": "eg-zu-nursing-graduate-guide", "https://delhimetrorail.com/otherdocuments/Divyangjan%20Website-6-03-21.pdf": "in-delhi-metro-step-free-access", "https://www.bon.texas.gov/pdfs/forms_pdfs/applications_pdfs/CBCFPNOSSN.pdf": "us-tx-bon-cbc-fp", "https://www.uscis.gov/sites/default/files/document/forms/g-1055.pdf": "us-uscis-g-1055" };
const egyptPage = {
  id: "egypt",
  kicker: "Egypt · before either route",
  title: "The Egyptian paperwork: the licence, the record, and the two verifications",
  lede: "Since Law 12 of 2022 the Health Council exam is a precondition of the licence itself, not an optional test. This is the order the Egyptian offices actually run it in, what each one needs in your hand, and which office sends which verification abroad.",
  checked: "7 December 2026",
  sections: [
    {
      id: "sequence",
      title: "The sequence",
      intro: "Seven steps, in the order the bodies run them. Two timing traps sit inside the table, and both cost a term when they are missed.",
      steps: [
        {
          n: "1",
          title: "Who does what, in order",
          table: {
            head: ["Step", "Who", "Where", "What you come out with"],
            rows: [
              ["1", "You, with the faculty internship coordinator", "Faculty, mandatory training unit", "Your data file sent to the Health Council"],
              ["2", "You", "Any Aman, Amwal, Talqa, Smart Pay, Basata or Geidea outlet, or their apps", "Payment receipt"],
              ["3", "You", "Remote, on your own laptop with a camera", "Mock, simulation, then the real exam"],
              ["4", "Health Council", "Portal", "Exam result"],
              ["5", "You", "Nursing Syndicate branch", "Syndicate registration receipt and membership card"],
              ["6", "You, by appointment", "Ministry of Health, General Administration for Medical Licensing", "The practice licence itself"],
              ["7", "You, only for use abroad", "Faculty, then university, then Foreign Ministry, then the destination embassy", "An authenticated paper set"]
            ]
          }
        },
        {
          n: "2",
          title: "The two traps",
          list: [
            { t: "The exam can be sat after six months of the internship, but the licence needs the completed internship certificate", d: "So passing the exam is not the end of the internship paperwork." },
            { t: "The Ministry will not issue the licence without the syndicate fee receipt", d: "The card is a prerequisite document, not something to sort out afterwards." }
          ],
          facts: [
            { k: "Why the exam comes first", v: "Law 12 of 2022, article 3: the licence requires passing the Health Council exam, and the licence runs five years, renewable for a similar period", checked: "7 December 2026", src: [S.ehcLaw] }
          ]
        }
      ]
    },
    {
      id: "exam",
      title: "The qualification exam for practice",
      steps: [
        {
          n: "3",
          title: "You do not register yourself; the faculty does",
          body: [
            "Registration is filed by the faculty coordinator or the faculty's mandatory training unit, with the data approved by the dean, before the deadline for that round. It is sent once, and you and the training unit are supposed to check it before it goes. If something is wrong, the data is excluded from the current round and resubmitted in the next one."
          ],
          facts: [{ k: "Who files", v: "Faculty coordinator or mandatory training unit, approved by the dean", checked: "7 December 2026", src: [S.ehcNursing] }],
          say: "I am from the batch of [year]. I want to confirm that my details were sent to the Health Council for the next round.",
          gap: "The person named at faculty level varies. Kafrelsheikh's faculty told graduates to contact the academic internship coordinator by a date, for a specific round; yours may use a different title. Ask the faculty which office holds your file."
        },
        {
          n: "4",
          title: "The eleven fields the file needs, and the two you cannot supply late",
          list: [
            { t: "Full four-part name, in Arabic", d: "Written exactly as on the national ID card." },
            { t: "Full four-part name, in English", d: "The same name written in Latin letters." },
            { t: "National ID number", d: "The 14-digit number." },
            { t: "University" },
            { t: "Total score" },
            { t: "Email", d: "The Council prefers a personal address over the university one." },
            { t: "Mobile number" },
            { t: "Payment code" },
            { t: "Status code" },
            { t: "Internship start date" },
            { t: "Nationality" }
          ],
          facts: [{ k: "Where this list comes from", v: "The Council's own submission rules", checked: "7 December 2026", src: [S.ehcNursing] }],
          body: [
            "The payment code and the status code both have to be in the file before the faculty sends it. That means paying before the coordinator's deadline, not after it."
          ]
        },
        {
          n: "5",
          title: "Who is eligible",
          body: [
            "A bachelor's degree from an Egyptian government, private or national university, or an international university branch in Egypt accredited by the Supreme Council of Universities, or an equivalent foreign degree that the Supreme Council has equated. And at least six months of the mandatory internship completed successfully.",
            "The Supreme Council of Universities therefore enters the file only for private-university, foreign or non-Egyptian degrees, through an equivalency certificate."
          ],
          facts: [{ k: "Eligibility", v: "Bachelor's degree as described, plus six months of internship", checked: "7 December 2026", src: [S.ehcNursing] }]
        },
        {
          n: "6",
          title: "It is sat remotely, on your own laptop, proctored",
          list: [
            { t: "Device", d: "A laptop, or a desktop with a USB camera." },
            { t: "Photo first", d: "Upload a suitable personal photo on a white background before any exam." },
            { t: "Room", d: "Sit alone, in proper dress, somewhere away from other people." },
            { t: "Timing", d: "Log in at least 20 minutes before the appointment." },
            { t: "Nothing else open", d: "No other browser, site or device, and no external headphones. A violation cancels the exam." }
          ],
          facts: [{ k: "Entry rules", v: "The Council's nursing page", checked: "7 December 2026", src: [S.ehcNursing] }],
          gap: `The Council's general FAQ still describes national exams as held at "venues equipped for examination", which reads as a physical venue. The nursing page, which is newer and specific, describes remote entry from a personal laptop. Treat the nursing page as controlling for nursing and confirm with your coordinator before the day.`
        },
        {
          n: "7",
          title: "Format, attempts and the rule that catches people out",
          body: [
            "One hundred multiple-choice questions, a maximum of three hours, in three forms: a mock that is open all day and repeatable, a simulation that is timed and follows the real proctoring rules, and the real exam.",
            "The Council's page describes three real attempts in a round and says the last score is the one counted, with pass or fail and no mark. Sitting again after passing therefore risks the pass."
          ],
          facts: [
            { k: "Format", v: "100 MCQs, maximum three hours, pass or fail", checked: "7 December 2026", src: [S.ehcNursing] },
            { k: "Attempts and duration are round-specific", v: "Tanta's notice for the September 2026 round gave two real attempts and two hours, with the real exams on 14 and 16 September", checked: "7 December 2026", src: [S.tantaNotice] }
          ],
          gap: "Attempt count and duration disagree between the Council's page and a faculty notice for a specific round. Read your own round's notice, and do not sit a second attempt on the assumption that the last score replaces the first."
        },
        {
          n: "8",
          title: "What it costs, and how long the result takes",
          facts: [
            { k: "Fee", v: "200 EGP for Egyptians, paid per round, through Aman, Amwal, Talqa, Smart Pay, Basata or Geidea: choose government services and payments, then Egyptian Health Council, then enter the national ID as the payment code", checked: "Documented for 2024 rounds", src: [S.sohagExamFee] },
            { k: "Result turnaround", v: "Not published anywhere official", src: [S.ehcNursing] }
          ],
          gap: "The Council publishes no fee. 200 EGP is documented at faculty level and in the press for the first rounds in 2024; the only 2026 repetition of that figure is a commercial prep site, which is not a source. Ask your coordinator for the round's figure rather than budgeting from 2024.",
          body: [
            `What is documented is only that the Ministry's licensing office wants "the exam result according to the Health Council's decision" inside the licence file, which implies a printable result you carry. Whether that is a formal certificate or a portal printout, and how many days it takes, is in the open gaps below.`
          ]
        }
      ]
    },
    {
      id: "licence",
      title: "The licence and the syndicate card are two different things",
      steps: [
        {
          n: "9",
          title: "One is the legal right to practise, the other is a membership card",
          list: [
            { t: "The practice licence", d: "Issued by the Ministry of Health and Population through its licensing directorate. It is the legal right to practise, valid five years and renewable." },
            { t: "The syndicate membership card", d: "Membership of the General Nursing Syndicate: the card that records the nurse in the syndicate's register and serves as a professional identity document." }
          ],
          facts: [
            { k: "Licence validity", v: "Five years, renewable for a similar period", checked: "7 December 2026", src: [S.ehcLaw] }
          ],
          body: [
            "The practical order is card first, licence second. The Ministry's document list for the licence includes the syndicate fee payment receipt, and a copy of the syndicate card appears in its second-copy list. The card is a prerequisite document, never an alternative to the licence.",
            "One provenance note on that list: the Ministry publishes no page of its own for it, and what is on this page reached me through a press report of the Ministry's July 2026 announcement. It is the best account available, and it is not the Ministry speaking in its own voice, so use it as a checklist to confirm at the counter rather than as a quotation."
          ],
          gap: "The syndicate's own requirements and fees are published by the syndicate. It publishes no requirements page we could verify, so nothing on this page is quoted from it. Ask at your branch for the current document list and the current fee."
        },
        {
          n: "10",
          title: "Booking the licence appointment, and what to bring",
          body: [
            "The Ministry opened an electronic appointment system: enter national ID, phone, name, specialisation and graduation year, pick an open day, confirm. Repeat bookings for the same national ID on the same day are refused. Then attend in person between 9am and 3pm with the originals."
          ],
          facts: [
            { k: "Booking", v: "Announced July 2026 at rlicense.mohp.gov.eg", checked: "7 December 2026", src: [S.mohpBooking, S.mohpList], note: "The booking site did not respond to a check on 7 December 2026, so its current form is unverified." },
            { k: "Issuing office", v: "Ministry of Health and Population, General Administration for Medical Licensing", checked: "7 December 2026", src: [S.mohpList], note: "The Ministry has no page of its own for this: the document list and the issuing office reached me through a press report of its July 2026 announcement, so confirm both at the counter." }
          ],
          list: [
            { t: "Three recent photographs", d: "For nursing, in nursing uniform." },
            { t: "Valid national ID copy", d: "" },
            { t: "Original graduation certificate", d: "Plus private-university equivalency where it applies." },
            { t: "Original internship certificate", d: "The completed internship, not the six-month mark." },
            { t: "Police record", d: "The criminal record certificate, addressed to the Ministry of Health." },
            { t: "Conscription status, for men", d: "Original plus copy." },
            { t: "The Health Council exam result", d: "According to the Council's decision." },
            { t: "Syndicate fee receipt", d: "" },
            { t: "Birth certificate", d: "" }
          ],
          say: "I am applying for a nursing practice licence and I have the online booking. Can I collect it today?",
          gap: "The office address. Faculty guides still print pre-move addresses, and the Ministry itself has referred to its headquarters in the New Administrative Capital. Use the address printed on your appointment confirmation, not a guide or a blog."
        },
        {
          n: "11",
          title: "Fees on this leg, and the one nobody publishes",
          facts: [
            { k: "Foreign Ministry attestation, ordinary", v: "115 EGP per document; commercial 410 EGP", checked: "7 December 2026", src: [S.mfaAuth] },
            { k: "Ministry licence fee", v: "No official figure published", src: [S.mohpList] }
          ],
          gap: "The licence fee has no official published figure. The only number in circulation comes from a blog and is not usable. The Ministry takes card payment at the counter, so take a card and expect to pay on the day. The syndicate registration fee is published by the syndicate, and its site was not reachable when I checked, so no figure for it is printed here."
        }
      ]
    },
    {
      id: "academic",
      title: "The academic record",
      steps: [
        {
          n: "12",
          title: "Which office issues which document",
          table: {
            head: ["Document", "Issuing office", "Notes"],
            rows: [
              ["Graduation certificate", "Faculty Graduate Affairs, signed by the dean after the university council's grant decision", "The faculty issues it; the university administration authenticates it"],
              ["Provisional certificate", "Same office, usually quicker", "Accepted by the Ministry in place of the final certificate in some lists"],
              ["Transcript, or grades statement", "Graduate Affairs or Student Affairs, per university", "The English version is a separate paid document, not a translation you arrange"],
              ["Internship completion certificate", "Graduate Affairs, from the training hospital's monthly evaluations", "Must be completed before it is issued"],
              ["Equivalency certificate", "Supreme Council of Universities", "Only for private-university, foreign or non-Egyptian degrees"]
            ]
          },
          facts: [{ k: "Issuing practice", v: "Graduate Affairs issues graduation, grade and internship certificates after the internship, checked against the hospital's monthly evaluations", checked: "7 December 2026", src: [S.sohagGrad] }]
        },
        {
          n: "13",
          title: "English versions are priced by each university, not nationally",
          body: [
            "There is no national tariff, which is why no guide can give you one number. Published examples, all from official university pages:"
          ],
          table: {
            head: ["University", "Document", "Fee"],
            rows: [
              ["British University in Egypt", "Statement of success, in English", "125 EGP"],
              ["British University in Egypt", "Enrolment certificate, in English", "115 EGP"],
              ["British University in Egypt", "Status statement, in English", "125 EGP"],
              ["October 6 University", "Grades statement (transcript)", "200 EGP"],
              ["October 6 University", "Grades statement, English", "500 EGP"],
              ["Zagazig, Faculty of Nursing guide", "Internship, provisional and grade certificates", "14, 14 and 30.5 EGP plus stamps"]
            ]
          },
          facts: [
            { k: "British University in Egypt fees", v: "As above", checked: "7 December 2026", src: [S.bueFees] },
            { k: "October 6 University fees", v: "As above", checked: "7 December 2026", src: [S.o6uFees] },
            { k: "Zagazig figures", v: "Nine years old, shown only to give the shape of the charge: a small fee plus stamps", checked: "2017 guide", src: [S.zagazigGuide] }
          ],
          gap: 'Processing time is published by no university. Cairo and Damanhour route requests and payment online without stating a turnaround, so the honest answer is "ask your own Graduate Affairs office"; anything else is a guess.'
        },
        {
          n: "14",
          title: "The attestation chain, and when you do not need it",
          body: [
            "Government university certificate: faculty stamp, then the university secretary-general, then the Foreign Ministry's attestation office, then the destination embassy. Private university: the Ministry of Higher Education takes the place of the university secretary-general. Equivalency certificate: the Supreme Council of Universities.",
            "Translation is attested after the original, by the same office that attested the original, with a joint stamp.",
            "A document issued outside Egypt has to be certified first, either by the nearest Egyptian mission or by that country's embassy in Egypt, before a Foreign Ministry office will attest it."
          ],
          facts: [
            { k: "Chain and fees", v: "115 EGP ordinary per document, 410 EGP commercial", checked: "7 December 2026", src: [S.mfaAuth] },
            { k: "What the published procedure covers", v: "University certificates, school certificates, civil documents, labour contracts, and health-ministry birth and death certificates", checked: "7 December 2026", src: [S.mfaAuth] }
          ],
          gap: "The Foreign Ministry publishes no step for a nursing licence: its health-ministry section covers birth and death certificates only. How a nursing licence is legalised is therefore not published, and nobody should tell you the chain for a university certificate applies to it unchanged. For a TruMerit submission you need none of this: that is money and weeks spent for nothing, and the section below says why."
        }
      ]
    },
    {
      id: "verifications",
      title: "Two verifications, two senders",
      intro: "A foreign application verifies two separate things, and two different offices answer them. Getting them the wrong way round is the expensive mistake, because a verifier rejects a document from the wrong sender without telling you until weeks later.",
      steps: [
        {
          n: "15",
          title: "The verifier says it twice, in its own words",
          body: [
            "Education: transcripts must be sent directly to TruMerit from the schools or organisations authorised to store those documents, and copies from the applicant are refused.",
            "Licence: licences must be sent directly to TruMerit from the licensing authorities or organisations authorised to store those documents, and the validation signature must be dated within the last three years.",
            "Both are driven by a form you sign but do not send: you sign the first page, send the form to the institution, and the institution completes it and sends it on."
          ],
          facts: [
            { k: "Academic record", v: "Sent by the school or the body that stores the record, never by you", checked: "7 December 2026", src: [S.trumeritDocs] },
            { k: "Licence", v: "Sent by the licensing authority that issued it; validation dated within three years", checked: "7 December 2026", src: [S.trumeritLicence, S.trumeritCes] },
            { k: "Electronic route", v: "Licensing authorities can submit through the Credential Transfer Portal", checked: "7 December 2026", src: [S.trumeritCtp] }
          ]
        },
        {
          n: "16",
          title: "Your faculty sends the record. The licensing directorate validates the licence.",
          list: [
            { t: "Academic half", d: "Your faculty's Graduate Affairs office completes the transcript form and sends it, or issues a letter on college letterhead with the same information if it will not sign a foreign form. The verifier accepts that fallback in writing." },
            { t: "Licence half", d: "Ministry of Health and Population, General Administration for Medical Licensing, the office that issued the licence, validates it and sends the validation itself." },
            { t: "Not the syndicate", d: "The syndicate card proves membership of a professional body. It is not a licence and it is not the document a verifier checks against the register." }
          ],
          facts: [
            { k: "Fallback when an institution will not sign a foreign form", v: "Same information on the institution's own letterhead is accepted", checked: "7 December 2026", src: [S.trumeritDocs] },
            { k: "One faculty that sends electronically", v: "The British University in Egypt registered with CGFNS through TruMerit and sends records on behalf of graduates", checked: "7 December 2026", src: [S.bueCgfns], note: "One private university. Whether your faculty posts paper, emails a scan or uses the portal is not published anywhere; ask them." }
          ],
          say: "I need a letter confirming my details on faculty letterhead, and I need the faculty to send it to the verifying body itself, not me.",
          gap: `There is no Egyptian document with the standing official name "verification letter". What exists are the transcript, the degree certificate, the internship certificate, and either the verifier's own form completed by the faculty or a faculty letterhead letter. The two phrases in circulation translate as "verification letter" and "details confirmation letter"; both are descriptive, not official.`
        },
        {
          n: "17",
          title: "The two sentences that send people to the wrong office",
          body: [
            "If you are told to get your licence verified by your college, that is the wrong office: the faculty did not issue the licence and cannot validate it, and a verifier will reject what it sends.",
            "If you are told the syndicate validates your licence, that is also wrong: the syndicate keeps the membership register, not the licensing register.",
            "Both mistakes cost the weeks between one application cycle and the next, because the rejection arrives after the document has been sent and reviewed."
          ]
        },
        {
          n: "18",
          title: "When the Foreign Ministry stamp and the embassy do apply",
          body: [
            "Only when a foreign authority asks for legalised paper: a visa file, or a Gulf regulator that wants attested hard copies. Then the order is fixed: faculty stamp, university secretary-general, Foreign Ministry attestation office at 115 EGP ordinary, then the destination embassy.",
            "A TruMerit submission is not that. It asks for direct submission from the institution and says nothing about legalisation, so adding a stamp and an embassy visit to a document being posted to TruMerit buys nothing."
          ],
          facts: [{ k: "Order and fee", v: "Faculty, university secretary-general, Foreign Ministry, embassy; 115 EGP ordinary", checked: "7 December 2026", src: [S.mfaAuth] }]
        }
      ]
    },
    {
      id: "in-person",
      title: "What has to be done in person, and what is now online",
      steps: [
        {
          n: "19",
          title: "In person",
          table: {
            head: ["Task", "Office", "Notes"],
            rows: [
              ["Licence application and collection", "General Administration for Medical Licensing, Ministry of Health, by booked appointment", "Originals inspected, photos, card payment, 9am to 3pm"],
              ["Syndicate registration and card", "Nursing Syndicate branch", "Photos in uniform; the card is a physical membership card"],
              ["Final certificate collection", "Faculty Graduate Affairs", "Even where the request is online, pickup is at the faculty"],
              ["Police record, if you have not been fingerprinted", "Criminal Evidence Department", "The online route needs prior fingerprint registration"],
              ["Foreign Ministry attestation", "Foreign Ministry attestation office", "Or by post through Egyptian Post"],
              ["Destination embassy legalisation", "Embassy of the destination country", "After the Foreign Ministry stamp, and only if asked for"]
            ]
          }
        },
        {
          n: "20",
          title: "Online",
          list: [
            { t: "The Health Council exam itself", d: "Remote and proctored, from your own laptop. This is the most useful fact on this page for planning: no travel for the exam." },
            { t: "Exam fee payment", d: "Any collection company outlet or app, keyed on the national ID." },
            { t: "Licence appointment booking", d: "Announced July 2026; the booking site was unverified on 7 December 2026." },
            { t: "University document requests", d: "Cairo, Damanhour, the British University in Egypt and others run their own portals with online payment." },
            { t: "Police record", d: "The Interior Ministry offers the sheet online if your ten fingerprints are already registered, delivered only to you in person after an ID check." }
          ],
          facts: [
            { k: "University portals", v: "Cairo and Damanhour publish online document services without a stated turnaround", checked: "7 December 2026", src: [S.cuNursing, S.dmuDocs] }
          ],
          gap: "The police record route is reported in the press only; the official page was not read on 7 December 2026. Treat the 72-hour figure and the three-month validity you may read elsewhere as unconfirmed."
        }
      ]
    },
    {
      id: "gaps",
      title: "What is not confirmed here",
      intro: "Left visible rather than smoothed over. Each one is a question with an office that can answer it.",
      steps: [
        {
          n: "21",
          title: "The open list",
          list: [
            { t: "The Health Council exam result", d: "No published turnaround, and no statement of whether you receive a certificate or a portal printout." },
            { t: "The 2026 exam fee", d: "200 EGP is documented for 2024 rounds only; the 2026 repetition comes from a commercial prep site." },
            { t: "The Ministry licence fee", d: "No official figure anywhere. The only number in circulation is from a blog." },
            { t: "Whether nursing is selectable in the Ministry booking system", d: "The announcement's profession list omits nursing while its document list covers nursing. One phone call to the licensing directorate settles it." },
            { t: "The licence validation letter", d: "The section above settles who must issue it, but no Egyptian page describes it as a paid service, its counter, or its fee." },
            { t: "The name of a faculty verification letter", d: 'The two phrases in circulation translate as "verification letter" and "details confirmation letter"; both are descriptive and neither has an official source.' },
            { t: "Which officer signs a foreign form at an Egyptian faculty", d: "Not published, and it varies by faculty." },
            { t: "Exam duration and attempt count", d: "Three hours and three attempts on the Council page, two hours and two attempts on a faculty notice for one round." },
            { t: "The syndicate's requirements and fee", d: "Published by the syndicate, whose site was not reachable on 7 December 2026. Ask at your branch for both." }
          ]
        }
      ]
    }
  ],
  sources: [
    S.ehcLaw,
    S.ehcNursing,
    S.ehcFaq,
    S.sohagExamFee,
    S.tantaNotice,
    S.kfsNotice,
    S.mohpBooking,
    S.mohpList,
    S.mohpCapital,
    S.mfaAuth,
    S.trumeritDocs,
    S.trumeritLicence,
    S.trumeritCes,
    S.trumeritCtp,
    S.sohagGrad,
    S.bueFees,
    S.o6uFees,
    S.zagazigGuide,
    S.bueCgfns,
    S.cuNursing,
    S.dmuDocs
  ]
};
const snlePage = {
  id: "snle",
  kicker: "Saudi Arabia · SNLE",
  title: "From the Egyptian licence to a Saudi licence: the SNLE path, step by step",
  lede: "Eight steps, three systems, and one document that decides the timeline: the DataFlow verification report. What each body publishes, what it costs, and where people lose a round.",
  checked: "7 December 2026",
  sections: [
    {
      id: "sequence",
      title: "The sequence",
      steps: [
        {
          n: "1",
          title: "Eight steps, in order",
          table: {
            head: ["#", "Step", "Who runs it"],
            rows: [
              ["1", "Mumaris+ account with SCFHS", "SCFHS"],
              ["2", "DataFlow primary source verification of the degree, and of the licence if you hold one", "DataFlow"],
              ["3", "SCFHS Professional Classification, exam route, landing in the category Nurse Specialist", "SCFHS"],
              ["4", "Exam eligibility (scheduling permit)", "SCFHS"],
              ["5", "Prometric booking and sitting the SNLE", "Prometric"],
              ["6", "Job offer, work visa, iqama", "Employer"],
              ["7", "SCFHS Professional Registration, the licence itself, valid two years", "SCFHS"],
              ["8", "Renewal every two years with CME hours", "SCFHS"]
            ]
          }
        },
        {
          n: "2",
          title: "Two order caveats, both from SCFHS's own pages",
          body: [
            "SCFHS lets final-year students and interns sit the SNLE before they hold a classification: a recognised primary degree, or training commenced during the internship year, or a student one year from graduation. It also runs a separate eligibility service for a student in the final academic year or an intern.",
            "But classification itself requires at least one year of professional experience for non-Saudis. So the exam can run ahead of classification, while the classification decision cannot issue until the experience letter and the DataFlow final report are both in the file."
          ],
          facts: [
            { k: "Who may sit early", v: "Final-year students and interns", checked: "7 December 2026", src: [S.scfhsGuide] },
            { k: "Experience for non-Saudis", v: "Not below one year", checked: "7 December 2026", src: [S.scfhsClassReq] }
          ],
          gap: "The official pages support both orders for a fresh graduate with no experience: the exam is open to interns, while classification needs a year. Ask SCFHS inside the Mumaris+ application rather than picking one."
        }
      ]
    },
    {
      id: "dataflow",
      title: "DataFlow: the primary source verification",
      steps: [
        {
          n: "3",
          title: "What it verifies, and what you send",
          body: [
            "DataFlow approaches the issuing authorities directly to confirm a document is authentic, and confirms that the issuing authority is accredited. For the SCFHS nursing package the scope is fixed: one educational qualification, one professional licence, and the CrossCheck database.",
            "You submit a passport (mandatory), your degree, and your health licence certificate. A fresh graduate with no licence uses the degree-only package. If you have no licence from your last country of work, DataFlow wants an endorsement letter saying so, plus your experience certificate. A name-change certificate is needed if your name differs from your passport."
          ],
          facts: [
            { k: "Scope, SCFHS nursing package", v: "One qualification, one licence, CrossCheck", checked: "7 December 2026", src: [S.dataflowKit] },
            { k: "Letter of authorization", v: "Digitally signed is mandatory; some authorities require a manual signature", checked: "7 December 2026", src: [S.dataflowFaq] },
            { k: "Where to apply", v: "The DataFlow application portal", checked: "7 December 2026", src: [S.dataflowPortal] }
          ],
          say: "I am applying for the SCFHS nursing package: one qualification and one licence, with the CrossCheck."
        },
        {
          n: "4",
          title: "What it costs",
          table: {
            head: ["Item", "Fee (SAR)"],
            rows: [
              ["Nurse, new licence: degree, licence and CrossCheck", "500"],
              ["Fresh graduate, new licence: degree only and CrossCheck", "600"],
              ["Renewal, nurse", "350"],
              ["Additional document", "300"],
              ["Express processing (average 14 working days)", "500"],
              ["Express plus application assistance", "650"],
              ["Application assistance only", "150"],
              ["SMS status updates", "9.75"],
              ["Report transfer to SCFHS", "200"]
            ]
          },
          facts: [{ k: "Fee source", v: "DataFlow's SCFHS customer reference kit", checked: "7 December 2026", src: [S.dataflowKit] }]
        },
        {
          n: "5",
          title: "How long it takes",
          facts: [
            { k: "Standard", v: "Average 25 working days from the day all documents are in", checked: "7 December 2026", src: [S.dataflowKit] },
            { k: "General FAQ", v: "Usually 15 to 25 working days from payment and a complete set of documents", checked: "7 December 2026", src: [S.dataflowFaq] },
            { k: "Express upgrade", v: "Average 14 working days, at SAR 500 extra", checked: "7 December 2026", src: [S.dataflowKit] }
          ]
        },
        {
          n: "6",
          title: "How it fails, and what that costs",
          list: [
            { t: "Discrepancy", d: "The issuing authority says it did not issue the document, or that it was tampered with; or the authority is not accredited." },
            { t: "Unable to verify", d: "The authority will not disclose or will not cooperate, or could not be reached." },
            { t: "Unable to verify from your side", d: "You did not supply what the authority asked for. No free appeal, and the extra document costs the SAR 300 add-on." },
            { t: "Documents added late", d: "Extra fees and a delayed final report." },
            { t: "Bad scans", d: "Blurred, cropped or incomplete scans delay the case." },
            { t: "Name mismatch", d: "Documents against passport, with no name-change certificate." },
            { t: "Refunds", d: "Only if requested within 48 hours of payment." }
          ],
          facts: [
            { k: "One free appeal", v: "Per report, within 180 days of a discrepancy or unable-to-verify report", checked: "7 December 2026", src: [S.dataflowAppeal] },
            { k: "Report authenticity", v: "Every genuine report carries a Qryptal QR code that an employer can scan", checked: "7 December 2026", src: [S.dataflowCheck] }
          ],
          body: [
            "Order note from DataFlow itself: review your classification on Mumaris+ first, then submit the documents the classification requires."
          ]
        }
      ]
    },
    {
      id: "classification",
      title: "Mumaris+ and the professional classification",
      steps: [
        {
          n: "7",
          title: "Classification first, registration later",
          body: [
            "Classification is the first step: it lets you apply for registration, and it can be applied for from outside Saudi Arabia. Registration is the licence itself, it requires lawful residence in the Kingdom, and it is valid for two years.",
            "Applications go through Mumaris+ only. The portal would not load from this environment on 7 December 2026, so the flow described here comes from SCFHS's published service guides, not from the live screens."
          ],
          facts: [
            { k: "Category for a BSN graduate", v: "Nurse Specialist", checked: "7 December 2026", src: [S.scfhsScope] },
            { k: "Portal", v: "Mumaris+, with iOS and Android apps", checked: "7 December 2026", src: [S.mumaris, S.scfhsRegGuide] }
          ]
        },
        {
          n: "8",
          title: "What the file has to contain",
          list: [
            { t: "Official qualification", d: "Date of issue, graduation date, title and specialisation, plus all prior qualifications." },
            { t: "Verification result", d: "From the SCFHS-approved verification company, for qualifications issued outside the Kingdom." },
            { t: "Academic record", d: "Including programme description with clinical training detail." },
            { t: "Home-country licence", d: "With a verification letter; where no registering body exists, an official Ministry of Health letter." },
            { t: "Experience letter", d: "Not below one year for non-Saudis." },
            { t: "Employment identification letter", d: "Issued within three months, where employed." },
            { t: "Medical report", d: "Only for applicants over 65." },
            { t: "Passport", d: "For non-Saudis." }
          ],
          facts: [
            { k: "Fee, Nursing Specialist on the exam route", v: "SAR 1,100, being SAR 900 service plus SAR 200 administrative", checked: "7 December 2026", src: [S.scfhsFees], note: "The schedule SCFHS still publishes is dated 2022. Treat it as the published figure, not a promise." },
            { k: "Qualification study, if your degree is not in the Mumaris+ list", v: "SAR 300, and it must come first", checked: "7 December 2026", src: [S.scfhsFees] }
          ]
        },
        {
          n: "9",
          title: "The hard blocks SCFHS states as rules",
          list: [
            { t: "Academic record only", d: "Classification cannot be executed with the academic record alone." },
            { t: "The verification report cannot be promised later", d: "The final report must be attached, not attached afterwards." },
            { t: "Degree not listed", d: "A Qualification Study application must come first, at SAR 300." },
            { t: "Incomplete file", d: "Returned to you with 20 working days to complete it." },
            { t: "Negative verification", d: "Refusal." },
            { t: "Failed professional evaluation", d: "Refusal, with four evaluation attempts a year." }
          ],
          facts: [
            { k: "Published service times", v: "Direct decision 7 working days; practical evaluation 35 working days; electronic written exam 30 working days", checked: "7 December 2026", src: [S.scfhsMumaris] },
            { k: "Registration service guide", v: "Direct decision 7 business days; practical assessment 45; written exam 30; national licensing exam 60", checked: "7 December 2026", src: [S.scfhsRegGuide] }
          ]
        }
      ]
    },
    {
      id: "attestation",
      title: "Attestation: the step most guides get wrong",
      steps: [
        {
          n: "10",
          title: "DataFlow does not want attested documents",
          body: [
            "DataFlow states plainly that it does not require document attestation or apostilling for primary source verification, and does not require translated or physical copies. SCFHS's classification requirements ask for the verification company's result, not embassy stamps.",
            `So the "attestation" that matters for the SCFHS file is the DataFlow report. Foreign ministry and embassy legalisation is a different track, tied to the work visa and the employer's onboarding.`
          ],
          facts: [
            { k: "Attestation and DataFlow", v: "Not required for PSV", checked: "7 December 2026", src: [S.dataflowFaq] },
            { k: "What SCFHS asks for", v: "The verification result for the qualification, issued by the Commission's accredited verification company, and the same verification of the professional registration certificate", checked: "7 December 2026", src: [S.scfhsClassReqAr, S.scfhsClassReq] }
          ],
          gap: "No SCFHS page I read makes embassy attestation a condition of classification or registration. That is an absence of a requirement, not a published exemption: if your employer or the visa stage asks for legalised paper, that is where it belongs."
        },
        {
          n: "11",
          title: "Where the legalisation track actually lives",
          list: [
            { t: "Saudi Ministry of Foreign Affairs", d: "Runs a document ratification service covering verification of educational documents, requested through its portal with payment via Sadad. The self-service form opens with a notice that the identity number must be diplomatic, administrative, consular or UN, so the individual route is not that screen." },
            { t: "Saudi embassy in Cairo", d: "Lists Absher, Najiz, digital services, Saudi visa and Saudi real estate. It publishes no document-attestation page." },
            { t: "Egyptian Ministry of Foreign Affairs", d: "Sets the Egyptian-side order: Egyptian documents certified by the Egyptian foreign ministry; experience letters first certified by the labour counsellor; foreign academic certificates through the educational or cultural office first, where one exists." },
            { t: "QVP", d: "Saudi Arabia's Qualification Verification Program, which checks an expatriate worker's qualifications and experience against the labour market requirements. It is a visa-stage system, not part of the SCFHS file." }
          ],
          facts: [
            { k: "Saudi ratification service", v: "Exists, covers educational documents", checked: "7 December 2026", src: [S.saudiMofa] },
            { k: "Egyptian side order", v: "As listed above", checked: "7 December 2026", src: [S.egyptMfaConsular] },
            { k: "QVP", v: "Qualification Verification Program, Qiwa", checked: "7 December 2026", src: [S.qvp] }
          ],
          gap: "Whether QVP applies to nurses going from Egypt to Saudi Arabia is not verified on an official page. The programme is official; the nurse-and-Egypt scope is not confirmed here."
        }
      ]
    },
    {
      id: "exam",
      title: "Prometric and the SNLE itself",
      steps: [
        {
          n: "12",
          title: "Eligibility first, then the seat",
          body: [
            "You cannot book until SCFHS issues an eligibility number and a scheduling permit with an eligibility period. Scheduling is not open more than three months ahead. The eligibility service costs SAR 120 and SCFHS publishes five business days for it."
          ],
          facts: [
            { k: "Eligibility fee", v: "SAR 120, five business days", checked: "7 December 2026", src: [S.scfhsEligibility] },
            { k: "Eligibility window", v: "Three months from issue, and you may take the same exam twice inside it", checked: "7 December 2026", src: [S.prometricFaq] },
            { k: "Where you can sit", v: "Any SCFHS-approved Prometric centre, locally or internationally, as locations appear when scheduling", checked: "7 December 2026", src: [S.scfhsGuide] }
          ],
          gap: "Prometric does not publish an SNLE seat fee, only that it varies by country and is paid by card. And no static official list names an SCFHS centre in Egypt: the locator is interactive, so the centre appears at booking, not before."
        },
        {
          n: "13",
          title: "Booking, moving and losing a seat",
          list: [
            { t: "Book online", d: "At least two working days before the date you want, or by phone through the regional contact centre." },
            { t: "ID", d: "Register with the passport or government ID number and country of issue, and bring that same document on the day. Testing outside your country of citizenship requires a valid passport." },
            { t: "Reschedule or cancel", d: "Free at 30 or more calendar days before the test; USD 50 at 16 to 30 days; at 15 days or fewer there is no refund and the fee is lost." }
          ],
          facts: [{ k: "Booking rules", v: "Prometric SCFHS FAQ", checked: "7 December 2026", src: [S.prometricFaq] }]
        },
        {
          n: "14",
          title: "Exam day, format and the pass mark",
          facts: [
            { k: "Format", v: "200 multiple-choice items in two blocks of 100, 120 minutes each, a 30-minute break, up to 10 percent pilot items", checked: "7 December 2026", src: [S.scfhsGuide] },
            { k: "Pass score", v: "500 on a 200 to 800 scale, set by standard-setting and approved by the Central Assessment Committee", checked: "7 December 2026", src: [S.scfhsGuide] },
            { k: "Arrival", v: "Centres open 07:30. More than 30 minutes late, or absent, counts as an attempt unless an accepted documented excuse is presented", checked: "7 December 2026", src: [S.scfhsGuide] },
            { k: "On the day", v: "Scheduling permit and passport; names must match exactly. No permit or the wrong ID means no admission and a reschedule fee", checked: "7 December 2026", src: [S.scfhsGuide] },
            { k: "Results", v: "Announced 2 to 6 weeks after the test window closes, with a statement of results and a feedback report", checked: "7 December 2026", src: [S.scfhsGuide] }
          ],
          gap: "How long a pass stays usable for classification is not stated on any official page I read. The three-month figure is the eligibility window, not the result's validity."
        },
        {
          n: "15",
          title: "Failing, retaking, and the trap inside a window",
          body: [
            "The SNLE guide sets one rule at two stages. Every eligible candidate may take the exam up to four times a year, counted from the first attempt. Once you have a pass, you are eligible for two further attempts to improve the mark for residency selection, and after one calendar year from the second of those, one further attempt a year.",
            "Inside a single testing window you may not sit the same exam twice. If you do, the first result is announced and the second is invalid but still counts as an attempt."
          ],
          facts: [
            { k: "Attempts", v: "Up to four a year from the first attempt; after a pass, two further attempts to improve the mark, then one a year after a calendar year", checked: "7 December 2026", src: [S.scfhsGuide] },
            { k: "Extra attempt", v: "A separate SCFHS service once the statutory attempts are used", checked: "7 December 2026", src: [S.scfhsAttempt] },
            { k: "Windows", v: "On 7 December 2026 the eleventh 2026 window (1 to 24 December) and the first two 2027 windows were open for registration", checked: "7 December 2026", src: [S.scfhsDates] }
          ]
        }
      ]
    },
    {
      id: "english",
      title: "English: what SCFHS actually requires",
      steps: [
        {
          n: "16",
          title: "No English certificate appears in the requirements",
          body: [
            "I read the classification requirements, the Mumaris FAQ in English and Arabic, the registration and re-registration requirements, the SNLE applicant guide and the executive rules of the classification bylaw. None of them lists IELTS, TOEFL, OET or STEP as a condition of classification, registration, eligibility or the SNLE.",
            "The only language rule published is about documents: an attached certificate must be in Arabic or English only. The exam itself is 200 English-language items with English references."
          ],
          facts: [{ k: "Document language rule", v: "Arabic or English only", checked: "7 December 2026", src: [S.scfhsMumaris] }],
          gap: "This is an absence of evidence, not a published exemption. Confirm inside your Mumaris+ application before paying for a test. If an employer asks for IELTS, that is the employer's requirement, not SCFHS's."
        }
      ]
    },
    {
      id: "registration",
      title: "The licence itself, and renewal",
      steps: [
        {
          n: "17",
          title: "Registration is the licence",
          body: [
            "Registration records your data in the Commission's database so you can practise, requires lawful residence in the Kingdom, and is valid for two years. The registration card is issued on approval, and the certificate is printed from Mumaris+ under My Certificates."
          ],
          facts: [
            { k: "Fee", v: "SAR 120 per year, being SAR 70 service plus SAR 50 administrative", checked: "7 December 2026", src: [S.scfhsFees] },
            { k: "Requirements", v: "Employment letter issued within the last three months naming specialty, category and start date; valid iqama or national ID; medical report only over 65; fee paid", checked: "7 December 2026", src: [S.scfhsRegReq] },
            { k: "Service time", v: "Five business days", checked: "7 December 2026", src: [S.scfhsRegReq] }
          ],
          gap: "The schedule prices registration for one year while registration runs two years, and no page says whether you pay two years up front."
        },
        {
          n: "18",
          title: "Renewal, CME hours and late fees",
          list: [
            { t: "CME", d: "20 hours for technicians, 40 hours for specialists. Short hours get a one-year renewal, available once." },
            { t: "Paperwork", d: "Employment identification letter within three months, iqama or national ID, verification results for anything not previously submitted, medical report only over 65." },
            { t: "When to apply", d: "SCFHS advises within three months before expiry. The service pulls your data and CPD hours automatically; you review and pay; five business days." },
            { t: "Late fees", d: "SAR 300 for 31 to 90 days late, SAR 600 for 91 to 180 days, SAR 600 beyond 180 days." },
            { t: "After a long absence", d: "A non-Saudi who left on final exit for more than 180 days: if classified but not registered, re-classification; if registered and still valid, re-registration up to three months before expiry." }
          ],
          facts: [{ k: "Renewal rules", v: "As listed above", checked: "7 December 2026", src: [S.scfhsReRegReq, S.scfhsFees, S.scfhsMumaris] }]
        }
      ]
    },
    {
      id: "money",
      title: "Fees and durations in one table",
      steps: [
        {
          n: "19",
          title: "Every published figure, in one place",
          table: {
            head: ["Step", "Fee (SAR)", "Published duration"],
            rows: [
              ["Mumaris+ account", "none published", "immediate"],
              ["DataFlow PSV, nurse, new licence", "500", "average 25 working days"],
              ["DataFlow PSV, fresh graduate, degree only", "600", "average 25 working days"],
              ["DataFlow express upgrade", "+500", "average 14 working days"],
              ["DataFlow additional document", "300", "adds time"],
              ["DataFlow report transfer to SCFHS", "200", "5 days if no extra documents"],
              ["SCFHS classification, Nursing Specialist, exam route", "1,100", "7 days direct decision, 30 working days exam route"],
              ["SCFHS qualification study, if the degree is not listed", "300", "not published"],
              ["SCFHS exam eligibility", "120", "5 business days"],
              ["Prometric seat, SNLE", "not published, varies by country, card only", "book two or more working days ahead"],
              ["Prometric reschedule or cancel", "USD 50 at 16 to 30 days", "full loss at 15 days or fewer"],
              ["SNLE results", "-", "2 to 6 weeks after the window closes"],
              ["Professional registration", "120 per year", "5 business days"],
              ["Late re-registration", "300, then 600 by band", "-"],
              ["Professional good-standing certificate", "300", "not published"]
            ]
          },
          facts: [{ k: "Realistic end to end", v: "3 to 6 months for a well-prepared graduate with a job offer already: DataFlow 3 to 6 weeks, classification 1 to 6 weeks after a complete file, eligibility 1 week, results 2 to 6 weeks, registration 1 week", checked: "7 December 2026", src: [S.dataflowKit, S.scfhsMumaris, S.scfhsGuide], note: "This is arithmetic on the published service times, not a promise by any body." }]
        }
      ]
    },
    {
      id: "stuck",
      title: "Where people get stuck",
      steps: [
        {
          n: "20",
          title: "The official rejection reasons, grouped",
          list: [
            { t: "DataFlow", d: "Discrepancy or tampering, an unaccredited issuing authority, an authority that will not cooperate, documents you never supplied, late additions, illegible scans, a name mismatch with no certificate." },
            { t: "Classification", d: "Academic record only, the verification report promised instead of attached, a degree missing from the Mumaris+ list, an incomplete file past its 20 working days, a negative verification, a failed evaluation, under one year of experience, a licence with no verification letter, an employment letter older than three months." },
            { t: "Registration and renewal", d: "No lawful residence, an employment letter missing the category or start date, short CME hours, renewal left until after expiry, more than 180 days out of the Kingdom." },
            { t: "Exam", d: "Late or absent, no permit or wrong ID, two sittings in one window, prohibited items or talking about content, expecting the result on the day." }
          ],
          facts: [
            { k: "Integrity penalties", v: "Written warning, cancellation of the result, suspension of six months to three years, permanent disqualification", checked: "7 December 2026", src: [S.scfhsDates] },
            { k: "Fraud warnings", v: "Prometric does not sell test preparation, and any site claiming official content is unauthorised", checked: "7 December 2026", src: [S.prometricSchs, S.dataflowCheck] }
          ]
        }
      ]
    },
    {
      id: "forms",
      title: "The forms register: what exists, and what does not",
      intro: "Checked page by page on 7 December 2026. If a form is not listed here as existing, SCFHS does not publish one, and a site offering a template for it is inventing it.",
      steps: [
        {
          n: "21",
          title: "Forms you download, print and sign",
          list: [
            { t: "DataFlow Letter of Authorization", d: "Bilingual English and Arabic; name, passport or ID number, date, signature. DataFlow warns the signature must match the signature on your submitted documents. Uploaded with the application." },
            { t: "SCFHS clinical experience form", d: "The only SCFHS form with a supervisor signature and an institutional seal. It belongs to the Saudi Board Matching System, not to SNLE eligibility or classification. On this route SCFHS asks for an employer-issued experience letter with no template." },
            { t: "Prometric international scheduling form", d: "Exists, but its own scope line limits it to testing in India, Pakistan, the Philippines, Nepal, Bangladesh and Indonesia. Not for Egypt; book online instead." }
          ],
          facts: [{ k: "Register source", v: "One line per document, with the page that publishes it", checked: "7 December 2026", src: [S.dataflowKit, S.scfhsGuide, S.prometricSchs] }]
        },
        {
          n: "22",
          title: "What has no downloadable form at all",
          list: [
            { t: "Employment identification letter", d: "Content requirements only: issued within three months, from HR or the facility representative, stating specialty, professional category and start date, signed and stamped." },
            { t: "Experience letter for non-Saudis", d: "No template." },
            { t: "Home-country licence verification letter, or Ministry of Health letter where no registering body exists", d: "No template." },
            { t: "Academic record, degree certificate, internship completion", d: "The university's own documents. Neither SCFHS nor DataFlow asks the college to stamp anything; both verify with the issuing authority directly." },
            { t: "Medical report, over 65 only", d: "No SCFHS template published." }
          ]
        }
      ]
    },
    {
      id: "gaps",
      title: "What is not confirmed here",
      steps: [
        {
          n: "23",
          title: "The open list",
          list: [
            { t: "The Prometric seat fee for Egypt", d: "Not published; it appears at booking." },
            { t: "A named Prometric centre in Egypt for SCFHS exams", d: "No static official list. Locations appear when you schedule." },
            { t: "How long an SNLE pass stays valid for classification", d: "Not stated officially." },
            { t: "Whether the classification fee includes the Prometric seat fee", d: "They are separate systems and no page says either way." },
            { t: "Whether registration is paid one year or two years up front", d: "The schedule prices one year; registration runs two." },
            { t: "The Mumaris+ screens", d: "The portal is at portal.scfhs.org.sa; the step-by-step flow here comes from SCFHS guides, not from a walk-through of the portal itself." },
            { t: "Any English test requirement", d: "None found; that is an absence of evidence, not an exemption." },
            { t: "Whether embassy attestation is required for the SCFHS file", d: "No official page ties it to the file; the visa stage is the employer's and QVP's territory." },
            { t: "Whether QVP applies to nurses from Egypt", d: "The programme is official; the nurse-specific scope is not verified." },
            { t: "Fee validity", d: "The SCFHS schedule used is the 2022 file it still publishes." },
            { t: "Classification or eligibility first for a fresh graduate", d: "Official pages support both; ask SCFHS inside the application." }
          ]
        }
      ]
    }
  ],
  sources: [
    S.scfhsGuide,
    S.scfhsMumaris,
    S.scfhsRegGuide,
    S.scfhsClassReq,
    S.scfhsRegReq,
    S.scfhsReRegReq,
    S.scfhsFees,
    S.scfhsEligibility,
    S.scfhsDates,
    S.scfhsScope,
    S.scfhsAttempt,
    S.scfhsProcedural,
    S.dataflowKit,
    S.dataflowFaq,
    S.dataflowAppeal,
    S.dataflowPortal,
    S.dataflowCheck,
    S.prometricFaq,
    S.prometricSchs,
    S.prometricPolicy,
    S.prometricMinQual,
    S.saudiMofa,
    S.saudiEmbassyCairo,
    S.egyptMfaConsular,
    S.qvp,
    S.mumaris
  ]
};
const usPage = {
  id: "nclex",
  kicker: "United States · NCLEX-RN",
  title: "The U.S. licence, from the state board to the visa: what actually gates you",
  lede: "There is no federal nursing licence, no NCLEX centre in Egypt, and one number decides whether you can apply at all: a Social Security Number. The licence itself is finishable in 9 to 18 months. The immigrant visa at the end is a queue of years, and it is on this page before the fees rather than after them.",
  checked: "8 December 2026",
  sections: [
    {
      id: "board",
      title: "The state board comes first",
      steps: [
        {
          n: "1",
          title: "A U.S. nursing licence is issued by a state",
          body: [
            "The board you pick decides four things: whether you may register for the NCLEX without a U.S. Social Security Number, which English test and score it accepts, which credentials evaluation it accepts, and what its application costs.",
            "Changing boards later costs USD 50 with Pearson VUE and can waste an evaluation report you already paid for. So the board is the first decision, not the last."
          ],
          facts: [{ k: "Change of board", v: "USD 50, and the evaluation may be wasted", checked: "7 December 2026", src: [S.nclexFees] }]
        },
        {
          n: "2",
          title: "The SSN question has three separate stages",
          body: ["People lose months here because they read one stage and assume it covers all three."],
          list: [
            { t: "Registering for the NCLEX with Pearson VUE", d: "NCSBN does not list an SSN among what Pearson VUE needs: a program code, an email address and a payment card." },
            { t: "The board's licensure application", d: "This is where boards differ, and where an applicant with no SSN is stopped." },
            { t: "Issuing the licence", d: "Several boards let you apply and test, then refuse to print a licence until an SSN exists. You can pass the NCLEX and still not be licensed." }
          ],
          facts: [
            { k: "NCLEX registration needs", v: "Program code, email, card", checked: "7 December 2026", src: [S.nclexReg] },
            { k: "Compact licence", v: "Always requires a valid U.S. SSN, so it is out of reach at the start", checked: "7 December 2026", src: [S.nclexBulletin] },
            {
              k: "Jurisdictions that will only accept a U.S. SSN on the licensure application",
              v: "Alabama, Arkansas, California, Connecticut, Florida, Guam, Hawaii, Idaho, Illinois, Indiana, Kansas, Kentucky, Louisiana, Maine, Massachusetts, Michigan, Minnesota, Mississippi, New Hampshire, North Carolina, North Dakota, Oklahoma, Oregon, Rhode Island, Utah, Vermont, West Virginia, Wyoming",
              checked: "7 December 2026",
              src: [S.ncsbnIenManual],
              note: "NCSBN's own manual for internationally educated nurses prints this list in one place, and it also records what boards have done about it: some accept an ITIN, some issue a letter to take to the Social Security office, some ask for an affidavit or a request for exception, and New York assigns a random nine-digit number instead. Several boards on that list describe applying without an SSN on their own pages, Florida and North Carolina among the ones checked above, so read this list as the reason to open the board's page before paying anything, not as the board's final answer."
            }
          ]
        },
        {
          n: "3",
          title: "Boards verified open to an applicant with no SSN",
          table: {
            head: ["Board", "SSN rule", "English exam"],
            rows: [
              ["New York (NYSED)", "Not required to qualify. If you have one, disclose it.", "None listed on the foreign-graduate pathway"],
              ["Florida", "Not required to apply or test. Required before a licence is issued.", "Yes, if instruction and textbooks were not in English"],
              ["North Carolina", "Required before a licence is issued; you may test while an SSN application is pending", "Yes"],
              ["Michigan", "Required at application, with a published SSN affidavit route", "Working knowledge; exempt where the programme was taught in English"],
              ["Illinois", "SSN or ITIN recorded; with neither, the board's affidavit and the number within 10 days of getting one", "Yes, where English is not the first language"],
              ["Ohio", "Required by state and federal law on the application", "TOEFL iBT 84 as printed on a 2021 form: old scale, treat as stale"],
              ["Georgia", "SSN appears on the checklist", "TOEFL where required"],
              ["Virginia", "Not addressed; the board says contact it before filing if you have no SSN", "Yes, and it republishes the federal table"],
              ["Texas", "Not required to apply or test; the board publishes a fingerprint route for applicants with no SSN", "Yes, if the programme was not conducted in English"]
            ]
          },
          list: [
            { t: "New York", d: "USD 143. Evaluation: TruMerit CVS-NY at USD 425, or Form 2F plus transcript and Form 3F." },
            { t: "Florida", d: "USD 110. Evaluation: TruMerit, Josef Silny, IEE, ERES, SpanTran or Ashland, sent by the agency." },
            { t: "North Carolina", d: "USD 113. Evaluation: CES Professional Report, TruMerit Certificate or VisaScreen." },
            { t: "Michigan", d: "USD 212.90. Evaluation: CES Professional, TruMerit Certificate or Josef Silny." },
            { t: "Illinois", d: "Exam fee on the board's reference sheet. Evaluation: TruMerit." },
            { t: "Ohio", d: "USD 75 plus a transaction fee. Evaluation: CES Professional Report, sent by TruMerit to the board." },
            { t: "Georgia", d: "USD 40. Evaluation: TruMerit." },
            { t: "Virginia", d: "Fee not verified. Evaluation: a board-approved independent review." },
            { t: "Texas", d: "Fee not verified. Evaluation: a CES Full Education Professional report dated within one year, plus a verification of licensure from every country where you are licensed. The jurisprudence exam comes before the authorisation to test." }
          ],
          facts: [{ k: "Read from", v: "Each board's own page, on 7 and 8 December 2026", src: [S.nysedFaq, S.nysedPath5, S.flEdu, S.ncbon, S.miGuide, S.ilAffidavit, S.ohSample, S.gaGuide, S.vaIntl, S.txExam, S.txNoSsn] }]
        },
        {
          n: "4",
          title: "Boards verified closed to an applicant with no SSN",
          table: {
            head: ["Board", "What the board's own page says"],
            rows: [
              ["California", "A valid SSN or ITIN is required to apply; without either the online application will not proceed"],
              ["Arkansas", "A valid United States social security number is required for individuals applying for licensure"],
              ["North Dakota", "A U.S. SSN is required for initial licensure by examination; an ITIN or Canadian SIN does not substitute"],
              ["Maryland", "SSN disclosure is mandatory; an application without the number is returned unprocessed"]
            ]
          },
          body: [
            "California deserves its own line because it is where most people look first. The international graduate fee is USD 750, the highest here, and the SSN or ITIN gate sits in front of it. An ITIN is obtainable from the IRS without work authorisation, so California is not absolutely closed, but it is closed to someone holding neither number."
          ],
          facts: [{ k: "Sources", v: "Each board's page, read 7 December 2026", src: [S.caInstructions, S.caFees, S.arIntl, S.ndIntl, S.mdIntl] }]
        },
        {
          n: "5",
          title: "Choosing, if you have the choice",
          list: [
            { t: "New York", d: "The cheapest and cleanest door with no SSN and no English test: USD 143, and TruMerit's New York service at USD 425 replaces the general evaluation. Not a compact state, so the licence is good in New York only." },
            { t: "Florida and North Carolina", d: "The practical choices if the plan is a high-volume hospital system in the South. Both require an English test and both withhold the licence until an SSN exists." },
            { t: "Texas", d: "Open to an applicant with no SSN, and the only board here that publishes the fingerprint workaround in full: service code 11G64G, prints on an FBI FD-258 card taken by a law enforcement agency, USD 10 plus USD 29.75. Strictest on documents: the jurisprudence exam before the authorisation to test, a CES report dated within one year, and a first-time international applicant must be within four years of graduation." },
            { t: "Anywhere else", d: "Do not pick a state you do not intend to work in. Endorsement to a second state is another application and another fee." }
          ]
        }
      ]
    },
    {
      id: "trumerit",
      title: "TruMerit, the body formerly called CGFNS",
      steps: [
        {
          n: "6",
          title: "CGFNS is now TruMerit, and there are four products",
          body: [
            "cgfns.org still resolves, but the live service pages, fees and forms are on trumerit.org. Every older guide that says CGFNS now means TruMerit. The four products are not interchangeable, and applicants routinely buy the wrong one."
          ],
          table: {
            head: ["Product", "What it is for", "Fee (USD)"],
            rows: [
              ["CES Professional Report", "The standard report a state board uses for licensure. Compares your education to U.S. standards and validates every licence, registration and diploma.", "485"],
              ["CES Academic Report", "For further study at a U.S. university. Not for licensure.", "485"],
              ["CVS for New York State", "The New York-only verification, accepted by NYSED", "425"],
              ["VisaScreen", "The federal visa certificate. Not a licence, and not a substitute for an evaluation.", "740"]
            ]
          },
          facts: [{ k: "Fees", v: "TruMerit fee schedule, read 7 December 2026", src: [S.trumeritFee] }]
        },
        {
          n: "7",
          title: "What the CES Professional verifies",
          list: [
            { t: "Secondary school completion", d: "Diploma or external exam certificate." },
            { t: "Every licence, registration and university diploma", d: "In any country, held now or before, validated by the issuing authority itself." },
            { t: "A complete academic record", d: "Sent directly by each nursing school." },
            { t: "Comparability", d: "A statement of how your nursing education compares with U.S. nursing standards." },
            { t: "English", d: "Where the state requires it, an English Language Proficiency Report attached to the report." }
          ],
          facts: [{ k: "Source", v: "TruMerit CES Professional Report page", checked: "7 December 2026", src: [S.trumeritCes] }]
        },
        {
          n: "8",
          title: "What you actually send, and who sends it",
          list: [
            { t: "Secondary school document", d: "Copy of the diploma or external exam certificate, in English. You may translate this one yourself with a certified statement of accuracy; TruMerit translates for a fee if you cannot." },
            { t: "Transcript, sent by the university", d: "In English, directly to TruMerit. Not by you. The institution does the translation." },
            { t: "Transcript Validation Form", d: "Downloaded inside your own TruMerit account after you order, signed by you on page one, completed by the university, returned with the transcript. It is behind a login and cannot be downloaded publicly." },
            { t: "Licence validation, sent by the licensing authority", d: "Directly to TruMerit, with the authority's signature dated within the last three years, and nine months for some boards." },
            { t: "English scores, sent by the test agency", d: "Only where the state requires the proficiency report." }
          ],
          facts: [{ k: "Submission rules", v: "TruMerit document FAQ", checked: "7 December 2026", src: [S.trumeritDocs, S.trumeritRequired] }]
        },
        {
          n: "9",
          title: "The fee detail, and how long it takes",
          facts: [
            { k: "What USD 485 includes", v: "One report recipient, two academic credentials and two licences", checked: "7 December 2026", src: [S.trumeritCes] },
            { k: "Extra recipient", v: "USD 175 each", checked: "7 December 2026", src: [S.trumeritCes] },
            { k: "Extra credential", v: "USD 125 each", checked: "7 December 2026", src: [S.trumeritCes] },
            { k: "English report attached to a CES", v: "USD 125", checked: "7 December 2026", src: [S.trumeritFee] },
            { k: "Expedited review", v: "USD 425 on top, and it does not promise a ten-day report", checked: "7 December 2026", src: [S.trumeritFee] },
            { k: "Application lifetime", v: "12 months; reprocessing an expired application costs USD 225, once only", checked: "7 December 2026", src: [S.trumeritFee] },
            { k: "Second report after the first", v: "USD 295", checked: "7 December 2026", src: [S.trumeritFee] },
            { k: "Published speed", v: "70 percent of CES reports within 7 business days of full primary-source documentation", checked: "7 December 2026", src: [S.trumeritCes] }
          ],
          body: [
            "The real duration is set by Egypt, not by TruMerit: the university transcript and the licensing authority's validation are the slowest items and neither is under your control."
          ]
        },
        {
          n: "10",
          title: "The six reasons people stall here",
          list: [
            { t: "Sending your own documents", d: "A transcript in an envelope from you is not a primary-source document, however official it looks. It is rejected." },
            { t: "A notarised copy instead of a validation", d: "Notarisation proves a copy is a copy. TruMerit needs the authority to confirm the licence is real, current and unencumbered." },
            { t: "A stale signature", d: "A validation signed more than three years ago fails, nine months for some boards." },
            { t: "The wrong translator", d: "For transcripts the institution translates, not a translation office." },
            { t: "The wrong report", d: "A CES Academic Report will not be accepted for licensure." },
            { t: "Letting it expire", d: "Twelve months pass quickly when a university is slow, and the USD 225 reprocess is once only." }
          ]
        }
      ]
    },
    {
      id: "english",
      title: "English: two requirements, not one",
      steps: [
        {
          n: "11",
          title: "The board's requirement and the federal requirement are different",
          body: [
            "The state board sets its own test list and scores for the licence, and New York lists none. The federal government sets a separate requirement for the visa, delivered through VisaScreen and applied by TruMerit. Meeting one does not meet the other."
          ],
          list: [
            { t: "Accepted for the CES English report", d: "Cambridge B2 First, C1 Advanced, C2 Proficiency; IELTS; MET; OET; Pearson PTE Academic; TOEFL iBT; TOEIC." },
            { t: "Validity", d: "Scores must be less than two years old and sent to TruMerit directly from the testing agency." },
            { t: "At-home tests", d: "Not accepted. TruMerit states this explicitly. Book a test centre." },
            { t: "Who sets the score", d: "TruMerit does not: the state board does." },
            { t: "VisaScreen difference", d: "TOEIC is no longer accepted for VisaScreen for exams taken on or after 12 May 2026." }
          ],
          facts: [{ k: "Accepted tests", v: "As listed above", checked: "7 December 2026", src: [S.trumeritCes, S.hrsa] }]
        },
        {
          n: "12",
          title: "The federal scores, effective 12 May 2026",
          table: {
            head: ["Test", "Overall", "Speaking", "Reading, listening, writing"],
            rows: [
              ["Cambridge B2 First / C1 / C2", "169", "194", "—"],
              ["TOEFL iBT", "4.5", "4.5", "3.5 each"],
              ["IELTS Academic", "6.5", "7", "—"],
              ["MET", "58", "59", "—"],
              ["OET", "—", "360 speaking, 340 reading, 350 writing, 320 listening", "—"],
              ["Pearson PTE Academic", "55", "76", "62 each"]
            ]
          },
          facts: [{ k: "Source", v: "HRSA, foreign healthcare worker requirements", checked: "7 December 2026", src: [S.hrsa] }]
        },
        {
          n: "13",
          title: "Board-level scores, as printed",
          list: [
            { t: "Florida", d: "IELTS 6.5 overall with 7.0 speaking; OET 300; TOEFL 76 before 21 January 2026, then 4.5 overall with 4.5 speaking; MET 55/55; PTE 55." },
            { t: "North Carolina", d: "TOEFL overall 4.5, or IELTS Academic 6.5 with 6.0 in every module; expires two years after the test date." },
            { t: "Virginia", d: "Republishes the federal table exactly." },
            { t: "Ohio", d: "TOEFL iBT 84 on a 2021 form, which is the old 0 to 120 scale." },
            { t: "Maryland", d: "TOEFL 26 speaking, or IELTS 7 speaking with 6 elsewhere and 6.5 overall, on a page last updated 31 January 2018." }
          ],
          facts: [{ k: "Sources", v: "Each board page, read 7 December 2026", src: [S.flEdu, S.ncbon, S.vaIntl, S.ohSample, S.mdEnglish] }]
        },
        {
          n: "14",
          title: "What the tests cost in Egypt",
          list: [
            { t: "IELTS, through the British Council in Egypt", d: "EGP 10,200 for IELTS on computer, Academic or General Training. IELTS for UK Visas and Immigration is EGP 11,500, and IELTS for UKVI Life Skills EGP 6,900." },
            { t: "TOEFL iBT, PTE Academic and OET", d: "No Egypt price is published on a page that can be read. ETS shows the TOEFL fee only after you pick a testing location, Pearson shows the PTE price only after you pick where you will take it, and the OET fee page did not load. Check all three at booking." }
          ],
          facts: [{ k: "The one cost that is published", v: "EGP 10,200 for IELTS Academic, on computer, in Egypt", checked: "8 December 2026", src: [S.bcIelts] }],
          gap: "This page prints no TOEFL, PTE or OET fee for Egypt, because none of the three is published outside a booking flow. Budget from the IELTS figure and take the rest at booking."
        },
        {
          n: "15",
          title: "The four traps",
          list: [
            { t: "The scale changed", d: "TOEFL changed its scoring in January 2026. Boards still printing 84 or 76 are quoting the old scale, while the federal figure is now 4.5. Comparing a new score to an old threshold is how people book the wrong exam." },
            { t: "Two-year validity, checked at two moments", d: "A score can be valid when the CES issues and expired by the time VisaScreen is filed. Take the test when the timeline is clear, not first." },
            { t: "The at-home test does not count", d: "Book a centre." },
            { t: "No board requirement is not no requirement", d: "New York asks for no English exam, and VisaScreen still needs a federal score." }
          ]
        }
      ]
    },
    {
      id: "nclex",
      title: "The NCLEX: registration, the fee rise, and the seat",
      steps: [
        {
          n: "16",
          title: "The order, and what can overlap",
          list: [
            { t: "1", d: "Apply to the state board for licensure." },
            { t: "2", d: "Meet the board's eligibility requirements, including the evaluation and English scores." },
            { t: "3", d: "Register for the NCLEX with Pearson VUE and pay." },
            { t: "4", d: "Receive the Pearson registration acknowledgment." },
            { t: "5", d: "The board marks you eligible in Pearson's system." },
            { t: "6", d: "Receive the Authorization to Test email." },
            { t: "7", d: "Schedule the appointment." }
          ],
          body: [
            "Steps 1 and 3 can overlap, and most people register with Pearson while the board is still reviewing. The Authorization to Test cannot arrive until the board declares eligibility: in New York the board says plainly that Pearson will not let you test until it has reviewed the application and the credentials."
          ],
          facts: [{ k: "Source", v: "Candidate bulletin, and NYSED pathway 5", checked: "7 December 2026", src: [S.nclexBulletin, S.nysedPath5] }]
        },
        {
          n: "17",
          title: "The fee, and the date it changes",
          table: {
            head: ["Item", "Now", "From 1 February 2027"],
            rows: [
              ["Registration, U.S. licensure", "USD 200", "USD 350"],
              ["International scheduling fee", "USD 150", "USD 150"],
              ["Total at an international centre", "USD 350", "USD 500"],
              ["Change board after registering", "USD 50", "USD 50"],
              ["Change exam type, RN to PN or back", "USD 50", "USD 50"]
            ]
          },
          body: [
            "Registering before 1 February 2027 saves USD 150. There are no refunds, for any reason: not duplicate registration, not a missed appointment, not cancelling inside 24 business hours."
          ],
          facts: [{ k: "Fee rise", v: "Announced by NCSBN; registrations completed before the date are charged the current fee", checked: "7 December 2026", src: [S.nclexFees, S.nclexFeeChange] }]
        },
        {
          n: "18",
          title: "The mechanics that decide whether you lose the fee",
          facts: [
            { k: "Program code", v: "Required at registration; it is the board's code, from a list linked off the registration page", checked: "7 December 2026", src: [S.nclexReg, S.nclexCodes] },
            { k: "Registration lifetime", v: "365 days waiting for the board to make you eligible; if eligibility never comes, the fee is forfeited", checked: "7 December 2026", src: [S.nclexBulletin] },
            { k: "Two open registrations", v: "Not allowed for the same exam", checked: "7 December 2026", src: [S.nclexBulletin] },
            { k: "Authorization to Test", v: "Valid for the period the board sets, 90 days on average, and it cannot be extended. Texas publishes 75 days, North Carolina 180; New York and Florida publish no number", checked: "8 December 2026", src: [S.nclexBulletin, S.ncbon, S.txExam] },
            { k: "If it expires", v: "You re-register and pay again; there is no extension for any reason", checked: "8 December 2026", src: [S.ncsbnAtt] },
            { k: "Appointment offer", v: "Within 30 days for a first-time candidate, 45 days for a repeat candidate", checked: "7 December 2026", src: [S.nclexBulletin] }
          ]
        },
        {
          n: "19",
          title: "Where the exam can be sat, and why the two lists disagree",
          body: [
            "There is no NCLEX centre in Egypt, and none in Saudi Arabia, the UAE, Qatar, Kuwait, Bahrain or Oman. That is true on both lists.",
            "The January 2026 international centre PDF lists every country and city, and for an Egyptian applicant the useful rows are India (20 centres in 15 cities), Türkiye (Istanbul), Jordan on the NCLEX website's own locations page, and the far options in Europe and Africa. The PDF, dated January 2026, does not list Jordan and does list China; the website page does the opposite and carries no date."
          ],
          facts: [
            { k: "Centre list", v: "NCSBN list dated January 2026, checked 7 December 2026", src: [S.ncsbnList] },
            { k: "Locations page", v: "Adds Jordan, omits China, undated", checked: "7 December 2026", src: [S.nclexLocations] },
            { k: "Any centre, any state", v: "A candidate may test at any Pearson Professional Center regardless of where they apply for licensure", checked: "7 December 2026", src: [S.ncsbnAnyCentre] }
          ],
          gap: "Where the two lists disagree the booking system is the final word: a centre you cannot select when scheduling does not exist for you, whatever a list says. Check Jordan in the scheduling system before planning around it."
        },
        {
          n: "20",
          title: "Why India is the practical choice",
          list: [
            { t: "Capacity", d: "20 centres in 15 cities, more than any country on the list except Canada and the United Kingdom. More seats means a better chance of an appointment inside the window." },
            { t: "The visa is obtained in Cairo", d: "The Embassy of India in Cairo takes a printed application at the counter in Zamalek. No travel to get the visa, and no e-visa: the Indian portal's country list does not include Egypt." },
            { t: "One nonstop flight", d: "Cairo to Delhi on EgyptAir, on the sample date checked." }
          ],
          facts: [
            { k: "Visa", v: "EGP 5,422 for one-year multiple-entry tourist; EGP 10,686 for five years", checked: "7 December 2026, schedule effective 1 April 2026", src: [S.visaFees] },
            { k: "Not an e-visa", v: "Egypt is not on the e-visa country list; the Cairo embassy describes a counter application", checked: "7 December 2026", src: [S.indianEvisa, S.visa] }
          ],
          body: [
            "The pathway page on sitting the exam in India carries the whole trip: the two cities, the four centres, the metro, the hotel bands and the exam room. This page only decides that India is where you go."
          ]
        },
        {
          n: "21",
          title: "Who can be refused at a centre",
          list: [
            { t: "Identification", d: "At an international centre the only acceptable ID is a passport book or card: physical, unexpired, in Roman characters, with a photograph and signature, matching the registration exactly. A mismatch means being turned away and paying again." },
            { t: "Sanctions", d: "Candidates living in a U.S.-sanctioned country cannot test, and a passport from a sanctioned country needs proof of residency elsewhere. Egypt is not comprehensively sanctioned and does not appear among the listed programmes." }
          ],
          facts: [
            { k: "ID rules", v: "NCLEX acceptable identification", checked: "7 December 2026", src: [S.nclexId] },
            { k: "Sanctions list", v: "Treasury country information", checked: "7 December 2026", src: [S.ofac] }
          ]
        },
        {
          n: "22",
          title: "The exam itself",
          facts: [
            { k: "Length", v: "85 to 150 items, computer-adaptive", checked: "7 December 2026", src: [S.nclexBulletin] },
            { k: "Time", v: "Five hours including breaks and the introductory screens", checked: "7 December 2026", src: [S.nclexBulletin] },
            { k: "Item types", v: "Next Gen NCLEX case studies, with partial credit on items that have more than one key", checked: "7 December 2026", src: [S.nclexBulletin] },
            { k: "Results", v: "Released only by the board, within six weeks; an unofficial quick-result service exists in participating states after two business days", checked: "7 December 2026", src: [S.nclexBulletin] }
          ],
          note: "The 145-item maximum you will read in older guides is the pre-2023 figure."
        },
        {
          n: "23",
          title: "Failing, and rebooking",
          facts: [
            { k: "Between attempts", v: "At least 45 test-free days", checked: "7 December 2026", src: [S.nclexBulletin] },
            { k: "Attempts a year", v: "Up to eight", checked: "7 December 2026", src: [S.nclexBulletin] },
            { k: "What you pay again", v: "The full registration fee plus the international fee; some boards require a fresh board application", checked: "7 December 2026", src: [S.ilRnEx] }
          ]
        },
        {
          n: "24",
          title: "The traps at this stage",
          list: [
            { t: "Name mismatch", d: "Passport, registration and board application must be identical. Egyptian passports carry Arabic and Roman forms: use the Roman form everywhere, consistently." },
            { t: "Booking a centre before the authorization arrives", d: "Not possible, but people buy flights." },
            { t: "The authorization expiring while you wait for a seat", d: "International centres are few and fill up; waiting until the window is nearly over can mean no seat and a new fee." },
            { t: "No-show", d: "The fee and the authorization are both lost." }
          ]
        }
      ]
    },
    {
      id: "visascreen",
      title: "VisaScreen, the federal certificate",
      steps: [
        {
          n: "25",
          title: "What it is, and what it is not",
          body: [
            "VisaScreen is a federal screening certificate, issued by TruMerit as the ICHP certificate, required by section 343 of the 1996 immigration law for health care workers seeking an occupational visa. It is not a licence and it does not let anyone work. It is what the consulate and the border look at."
          ],
          list: [
            { t: "Education", d: "Comparable to a U.S. graduate in the same profession." },
            { t: "Licences", d: "Every professional licence ever held, valid and unrestricted, validated by the issuing authority." },
            { t: "English", d: "The federal scores in the section above." },
            { t: "For RNs only", d: "Proof of passing the NCLEX-RN, or the TruMerit Nurse Qualifying Exam." },
            { t: "Photograph", d: "Passport-style, JPG, square, under 5 MB, taken within six months." }
          ],
          facts: [{ k: "Sources", v: "TruMerit and USCIS", checked: "7 December 2026", src: [S.trumeritVisa, S.uscisHealth] }]
        },
        {
          n: "26",
          title: "What it costs and how long it takes",
          table: {
            head: ["Item", "Fee (USD)"],
            rows: [
              ["Initial application, certificate included", "740"],
              ["Expedited review", "650"],
              ["Renewal", "475"],
              ["Paper certificate", "195"],
              ["Certificate verification letter", "150"],
              ["Reprocess an expired application", "250"]
            ]
          },
          facts: [{ k: "Published speed", v: "90 percent within 3.5 business days of full documentation; half same-day", checked: "7 December 2026", src: [S.trumeritVisa] }]
        },
        {
          n: "27",
          title: "Two things people get wrong",
          list: [
            { t: "Treating it as the last step before flying", d: "It must be valid at the visa interview and at each admission to the United States. Expiring mid-process means a USD 475 renewal." },
            { t: "The 212(r) alternative", d: "A foreign nurse can instead present a certified statement if they hold a valid unrestricted licence in the state of intended employment, the state verifies foreign licences as authentic, they passed the NCLEX, and they graduated from certain English-language programmes. For an Arabic-language Egyptian graduate that last condition usually fails, so VisaScreen is the route." }
          ]
        }
      ]
    },
    {
      id: "immigration",
      title: "The immigration step",
      steps: [
        {
          n: "28",
          title: "The categories in play",
          body: ["This is not legal advice, and the employer's attorney files the paperwork. What matters for you is knowing which category is being used and what depends on you."],
          list: [
            { t: "EB-3", d: "The standard route for a staff nurse with a bachelor's degree. Nurses are on Schedule A, Group I, so the employer files an uncertified ETA-9089 with the I-140 and USCIS adjudicates the labour certification itself." },
            { t: "EB-2", d: "Where the position requires a master's degree, or the nurse holds one. Rare for staff nurse roles." },
            { t: "H-1B", d: "Temporary, capped, lottery-based, and a staff nurse role is not automatically a specialty occupation. Employers often will not use it for nurses." },
            { t: "TN", d: "Canadian and Mexican citizens only. Not available on an Egyptian passport." }
          ],
          facts: [{ k: "Schedule A", v: "Group I, no normal labour market test", checked: "7 December 2026", src: [S.uscisEb3, S.uscisPolicyE, S.dolEta] }]
        },
        {
          n: "29",
          title: "Who does what, and the wait",
          list: [
            { t: "The employer", d: "Obtains a prevailing wage determination, files the uncertified ETA-9089 with Form I-140, pays the I-140 fee and any premium processing, and provides the permanent full-time offer and notice of filing." },
            { t: "You", d: "Pass the NCLEX, obtain VisaScreen, complete DS-260 through the National Visa Center, submit civil documents, attend the panel physician examination, and attend the interview at the U.S. Embassy in Cairo." }
          ],
          facts: [
            { k: "Where the wait is published", v: "The monthly Visa Bulletin, by country and category", checked: "7 December 2026", src: [S.visaBulletin, S.travelStateEb] }
          ],
          gap: "The dates in the next step move every month, and USCIS decides each month whether the filing chart may be used instead of the final action chart. Read the bulletin for the month you are in before planning around a date."
        },
        {
          n: "30",
          title: "The queue, which decides the plan",
          table: {
            head: ["Category", "Final action date", "Date for filing"],
            rows: [
              ["EB-3, professionals and skilled workers", "15 June 2024", "1 August 2024"],
              ["EB-3, Other Workers", "1 June 2022", "1 July 2022"]
            ]
          },
          body: [
            'Egypt is not listed as a separate country on the bulletin, so an Egyptian applicant falls in the column headed "All Chargeability Areas Except Those Listed". Those are the figures above, on the December 2026 bulletin, read on 8 December 2026.',
            "A visa number can be issued only to an applicant whose priority date, the date the employer petition was accepted, falls before the printed date. In December 2026 the line stood at 15 June 2024, so a petition filed in 2027 joins behind everyone already waiting, and the line moves forward and backward month by month."
          ],
          facts: [
            { k: "EB-3 for Egypt, December 2026", v: "Final action 15 June 2024; filing 1 August 2024", checked: "8 December 2026", src: [S.visaBulletinDec] },
            { k: "What the licence takes", v: "9 to 18 months, and the visa wait starts after it", checked: "8 December 2026" },
            { k: "What the visa takes", v: "Years, on the December 2026 bulletin. It is a queue, not a processing time", checked: "8 December 2026", src: [S.visaBulletinDec] }
          ],
          gap: "The dates move every month, and USCIS decides each month whether the filing chart may be used instead of the final action chart. Read the bulletin for the month you are in before planning around a date."
        },
        {
          n: "31",
          title: "What to start now, and what is years out",
          list: [
            { t: "Start now: the Egyptian licence and the credential evaluation", d: "They are what tell you whether a U.S. board will accept your education at all. Where a board wants the CES report dated within one year, order it when the board application is close rather than years ahead." },
            { t: "Start now, but time it: the English test", d: "Scores are valid two years, so take it when the board application is in sight, not first." },
            { t: "Finishable: the NCLEX and the licence", d: "The exam result does not expire, and the queue does not waste it. A licence has to be renewed while you wait, which is a fee and some continuing education, not another application." },
            { t: "Years out: the immigrant visa", d: "Nothing on this path puts a nurse to work in the United States within a year. The licence is 9 to 18 months; the visa is the years after that." }
          ],
          body: [
            "The Gulf route has no queue. The Saudi pathway on this site is employer-led and begins when a hospital hires you. The United States route ends in a line that is years long whatever your qualifications. A nurse who reads both and still chooses the United States is making a real choice; a nurse who was never told is being misled."
          ]
        }
      ]
    },
    {
      id: "licence",
      title: "The licence at the end, and renewal",
      steps: [
        {
          n: "32",
          title: "A state licence number and a registration to renew",
          body: [
            "What arrives is a state licence number and a registration, not a federal nursing licence. Anyone can verify it through Nursys, and employers will."
          ],
          facts: [
            { k: "New York", v: "The licence is valid for life unless revoked, but the registration is renewed every three years to practise; six-digit licence number, renewal online with a PIN", checked: "7 December 2026", src: [S.nysedFaq, S.nysedPath5] },
            { k: "Florida", v: "Two-year cycle by group with continuing education reported into CEBroker; groups expire 30 April 2027, 30 April 2028 and 31 July 2028; retiring costs USD 55 once, and a null-and-void licence means reapplying from scratch", checked: "7 December 2026", src: [S.flRenew] },
            { k: "Other states", v: "Each board sets its own cycle, hours and fee; not verified here", checked: "7 December 2026" }
          ],
          gap: "The universal trap is that a lapsed registration cannot be renewed cheaply, and in Florida a null-and-void licence cannot be reactivated at all."
        }
      ]
    },
    {
      id: "money",
      title: "Every fee and duration, in one table",
      steps: [
        {
          n: "33",
          title: "What this path costs, stage by stage",
          table: {
            head: ["Step", "Cost", "Realistic duration"],
            rows: [
              ["State board application", "USD 40 Georgia to USD 750 California; USD 143 New York", "1 to 8 weeks"],
              ["TruMerit CES Professional Report", "USD 485, plus USD 125 if the board wants the English report, plus USD 175 per extra recipient", "7 business days at TruMerit; 1 to 4 months in practice"],
              ["TruMerit CVS for New York, the alternative", "USD 425", "Same shape as the CES"],
              ["English test", "IELTS in Egypt: EGP 10,200 on computer. TOEFL, PTE and OET are priced at booking", "Test date plus 3 to 13 days for results"],
              ["NCLEX registration", "USD 350 today at an international centre, USD 500 from 1 February 2027", "Authorization averages 90 days after eligibility"],
              ["Retake", "Another USD 350", "Earliest 45 test-free days later"],
              ["VisaScreen", "USD 740", "3.5 business days at TruMerit once documents arrive"],
              ["Immigration", "Employer pays the I-140: USD 715 paper or USD 665 online, plus a USD 600 asylum programme fee and USD 2,965 under Public Law 119-21 for an EB-3 filing. You pay USD 345 for the immigrant visa, plus the medical examination and travel", "Years. The EB-3 line for Egypt stood at 15 June 2024 in December 2026"],
              ["Licence issue and renewal", "State fee, then renewal fees", "After the NCLEX pass, and after an SSN where the board requires one"]
            ]
          },
          facts: [
            { k: "Immigration fees", v: "I-140 USD 715 paper or USD 665 online, plus a USD 600 asylum programme fee and USD 2,965 under Public Law 119-21; immigrant visa USD 345 per person", checked: "8 December 2026", src: [S.uscisG1055, S.dosFees] },
            { k: "End to end", v: "9 to 18 months to a licence for someone starting from zero, then a visa wait of years", checked: "8 December 2026", src: [S.trumeritFee, S.nclexFees, S.hrsa], note: "Arithmetic on the published service times, not a promise by any body. The two things that break it: a document rejected by TruMerit, each rejection restarting a round trip to Egypt, and no NCLEX seat before the authorization expires." }
          ]
        }
      ]
    },
    {
      id: "stuck",
      title: "Rejection reasons, grouped by stage",
      steps: [
        {
          n: "34",
          title: "What actually goes wrong",
          list: [
            { t: "State board", d: "Applying to a board that needs an SSN you do not have; choosing a board whose English requirement you cannot meet after paying for the evaluation; a board that does not accept the evaluation you bought; an application left to go stale." },
            { t: "TruMerit", d: "Transcript sent by you; transcript translated by the wrong party; licence validation not sent by the authority or signed too long ago; the wrong secondary school document; the Academic Report instead of the Professional; an application that expired." },
            { t: "English", d: "Below the board threshold or below the federal one; an at-home test; a score over two years old at the moment it is needed; a new score compared with an old-scale threshold." },
            { t: "NCLEX", d: "Name mismatch; no passport or an expired one; no seat before the authorization expires; a no-show; a duplicate registration." },
            { t: "VisaScreen", d: "A licence that is not current or carries a restriction anywhere in the world; education judged not comparable; an English score that expired between the evaluation and the filing; arriving at the consulate without it." },
            { t: "Immigration", d: "A petition filed in a category the job does not support; a priority date that is not current, which is waiting and not rejection; civil documents that do not match the passport; a medical examination that finds an inadmissibility ground." }
          ]
        }
      ]
    },
    {
      id: "documents",
      title: "The Egyptian documents, and who sends each one",
      steps: [
        {
          n: "35",
          title: "The licence you may not hold yet",
          body: [
            "Since Law 12 of 2022 and its executive regulations of October 2023, practising nursing in Egypt requires passing a qualification exam run by the Egyptian Health Council, separate from the university degree. As the Council publishes it: 100 multiple-choice questions in three hours, taken online with a webcam, and each round contains three sittings of which one must be passed.",
            "To register you need a bachelor's degree from an Egyptian university, or a foreign degree recognised as equivalent by the Supreme Council of Universities, and at least six months of the mandatory internship completed. Registration is submitted by the faculty coordinator or the internship unit, with the data approved by the dean, not by the graduate alone.",
            "This matters here because TruMerit validates every licence you hold, and several boards expect a licence in the country where you were educated. A graduate who has not sat the Egyptian exam has no licence to validate, which changes the document set and, for some boards, eligibility."
          ],
          facts: [{ k: "Exam and registration rules", v: "Egyptian Health Council", checked: "7 December 2026", src: [S.ehc] }]
        },
        {
          n: "36",
          title: "The document list, with who sends it and whether it carries a seal",
          table: {
            head: ["Document", "Issued by", "Goes to", "Seal or signature"],
            rows: [
              ["Bachelor of Nursing certificate", "The university faculty of nursing", "Copy with the board application", "University seal"],
              ["Official transcript, in English", "University registrar", "TruMerit, sent by the university", "Seal, signature, sealed envelope, direct"],
              ["Transcript Validation Form", "TruMerit, from your account", "Back to TruMerit with the transcript", "Your signature plus the university's completion"],
              ["Secondary school certificate", "Ministry of Education or the issuing school", "TruMerit, with an English translation", "Seal, plus a certified statement of accuracy"],
              ["Practice licence", "Ministry of Health and Population, after the Health Council exam", "Validation sent to TruMerit by the authority", "Authority signature, dated within three years"],
              ["Syndicate registration", "Egyptian Nursing Syndicate", "Same route, as a second registration where held", "Seal, if used as a licence validation"],
              ["Licence validation form", "TruMerit, from your account", "You send it to the authority, which returns it to TruMerit", "Authority signature and stamp"],
              ["NY Form 2F", "NYSED, downloaded", "Mailed by the university to NYSED", "University seal and signature"],
              ["NY Form 3F", "NYSED, downloaded", "Mailed by the licensing authority to NYSED", "Authority seal and signature"],
              ["Police certificate, birth certificate", "Ministry of Interior, civil registry", "National Visa Center and the consulate", "Seal"],
              ["Medical examination", "A panel physician appointed by the embassy", "The consulate", "Sealed"]
            ]
          },
          facts: [{ k: "Forms", v: "NYSED form library and TruMerit required documents", checked: "7 December 2026", src: [S.nysedForms, S.trumeritRequired] }]
        },
        {
          n: "37",
          title: "The attestation question, split into the two questions it really is",
          body: [
            "One question is what the U.S. Embassy in Cairo offers. The other is what the U.S. nursing route asks for. They are different questions and the answer to the first is not the answer to the second.",
            "What the Embassy offers, in its own terms: notarial services by appointment, for U.S. and foreign citizens alike. It cannot authenticate U.S. documents. What it can do is certify the seals and signatures of officials of the Egyptian Ministry of Foreign Affairs. For an Egyptian document going to the United States it describes a chain in that direction: translated by the issuing ministry, authenticated by the Egyptian Ministry of Foreign Affairs, then brought to the Embassy for authentication. It also says remote online notarisation cannot be used for authenticating the Ministry's signatures on Egyptian certificates, and that those must be done at the Embassy in Cairo.",
            "What the U.S. nursing route asks for is a different thing. TruMerit's published requirement is primary-source verification: the document comes from the issuing institution, in English, directly. NCSBN's own manual for internationally educated nurses, which sets out the licensure steps in order, contains no embassy, ministry or apostille step anywhere in it.",
            "So the honest answer is the one the two pages together give: the Embassy offers a Ministry of Foreign Affairs seal certification that some applicants need for other purposes, and the nursing route does not ask for it. Anyone selling an attestation package for the nursing documents is selling something this route does not ask for. That is worth saying plainly, because the Saudi path has trained everyone here to expect the opposite.",
            "There is one place on this route where a Foreign Ministry authentication is genuinely required, and it is on the Egyptian side rather than the American one. The Ministry of Health licensing portal, for a degree earned outside Egypt, asks for the graduation and internship certificates authenticated by the Foreign Ministry, with the Supreme Council of Universities equivalency and an official translation. That is the Egyptian licence asking, not TruMerit."
          ],
          facts: [
            { k: "What TruMerit requires", v: "Primary-source verification, not attested copies", checked: "7 December 2026", src: [S.trumeritDocs] },
            { k: "What the Cairo Embassy can and cannot do", v: "Cannot authenticate U.S. documents; can certify the seals and signatures of Egyptian Ministry of Foreign Affairs officials, by appointment", checked: "7 December 2026", src: [S.usEmbassyNotarials] },
            { k: "What the licensure steps contain", v: "No embassy, ministry or apostille step in NCSBN's manual for internationally educated nurses", checked: "7 December 2026", src: [S.ncsbnIenManual] },
            { k: "Where a Foreign Ministry authentication is asked for", v: "In the Ministry of Health licence list, for a degree earned outside Egypt: graduation and internship certificates authenticated by the Foreign Ministry, plus the Supreme Council of Universities equivalency and a translation", checked: "8 December 2026", src: [S.mohpLicence] }
          ]
        },
        {
          n: "38",
          title: "What the Egyptian documents actually require",
          body: [
            "Two different things are being asked for, and mixing them up is where the months go. The U.S. side asks for direct verification, not a stamp. TruMerit requires licences, registrations and university diplomas to be sent to it directly by the issuing authority, with that authority signature dated within the last three years. Your job is to get the Egyptian authority to answer TruMerit, not to carry paper to a window.",
            "The Egyptian side publishes its own list, and the Ministry publishes it too. The licensing portal at rlicense.mohp.gov.eg, run by the Ministry of Health central administration for non-governmental therapeutic institutions and licensing, lists what a first licence needs and takes the appointment. What follows is that list in English, item for item and in the Ministry order. The original is on the linked page, checked 8 December 2026, so where a wording matters read it there rather than here."
          ],
          list: [
            { t: "Three recent photographs, and for nursing one in the nursing uniform", d: "The Ministry spells the nursing photograph out as its own item: a photograph in the nursing uniform, not an ordinary portrait." },
            { t: "A copy of a valid national identity card" },
            { t: "The original graduation certificate, with the private-university equivalency where one applies" },
            { t: "The original internship certificate", d: "The Ministry exempts pharmacists and veterinarians from this one; nursing is not exempt." },
            { t: "A valid criminal record certificate addressed to the Ministry of Health" },
            { t: "Conscription status for men, original and copy" },
            { t: "The Health Council exam result" },
            { t: "The syndicate receipt" },
            { t: "The birth certificate" },
            { t: "Second list, from the Nursing Syndicate: registration", d: "Copy of the qualification with the original for inspection, a criminal record certificate addressed to the Ministry of Health, national identity copy with the original, two recent photographs in uniform, the syndicate fee, Egyptian nationality, and good conduct." },
            { t: "Second list, from the Nursing Syndicate: the Ministry licence", d: "The syndicate fee receipt, the original qualification, the original criminal record certificate addressed to the Ministry, the identity copy with the original, six photographs in uniform, the original birth certificate, and a marriage certificate for married applicants." },
            { t: "Where the two lists disagree, carry the larger set", d: "The syndicate asks for six photographs and a marriage certificate; the Ministry list says three photographs and does not mention a marriage certificate. The Ministry list is what the licensing office works from and the syndicate list is what the syndicate hands out, so take both sets of paper rather than choosing between them." }
          ],
          facts: [
            { k: "Direct verification", v: "Sent to TruMerit by the issuing authority, with the authority signature dated within the last three years", checked: "8 December 2026", src: [S.trumeritCes] },
            { k: "The Ministry list", v: "Published on the licensing portal, which also takes the booking", checked: "8 December 2026", src: [S.mohpLicence] },
            { k: "The second list", v: "Published by the statutory Nursing Syndicate", checked: "8 December 2026", src: [S.egyptSyndicate] },
            { k: "Order of the Egyptian steps", v: "The Health Council exam result, then the syndicate receipt, then the Ministry licence", checked: "8 December 2026", src: [S.mohpLicence, S.egyptSyndicate] }
          ],
          gap: "The licence fee and the turnaround are published nowhere: not on the Ministry portal, not on the syndicate page. A visit to the licensing office therefore has a cost that cannot be looked up in advance, and this page will not print a number it cannot source."
        }
      ]
    },
    {
      id: "forms",
      title: "The forms register",
      steps: [
        {
          n: "39",
          title: "What you download, and what is generated inside an account",
          list: [
            { t: "New York", d: "RN Applicant Checklist (PDF, reference only); Online Form 1 for licensure, USD 143; Online Form 5 for a limited permit, USD 35; Form 2F, completed and mailed by the university; Form 3F, completed and mailed by the licensing authority; Form 5CS for a limited permit supervisor." },
            { t: "Florida", d: "Nursing Examination Application (PDF, mailed with a cashier's check or money order, USD 110); Licensure Information for Applicants Educated Outside the US, which carries the approved evaluators and the English scores." },
            { t: "California", d: "Online RN Initial Exam Application Instructions; fee schedule; Breakdown of International Nursing Educational Program; International Diploma Verification; International License Verification; programme questionnaire. All completed by the school or the authority, not by you." },
            { t: "Illinois", d: "Social Security Number Affidavit, one page, signed: the only thing standing between an applicant with no SSN and an Illinois application; plus the RN examination instruction sheet." },
            { t: "TruMerit, behind a login", d: "The Transcript Validation Form and the licence validation form are generated inside your account after you order. A template can only ever be a practice copy, never a substitute." },
            { t: "Federal", d: "Form I-140 and Form ETA-9089 are the employer's to file. DS-260 is completed online in the Consular Electronic Application Center." }
          ],
          facts: [{ k: "Sources", v: "Each board's form library, TruMerit, USCIS and the State Department", checked: "7 December 2026", src: [S.nysedForms, S.flApp, S.caFees, S.ilAffidavit, S.trumeritRequired, S.uscisI140, S.dolEta, S.travelStateEb] }]
        }
      ]
    },
    {
      id: "notices",
      title: "Notices worth reading before you pay anyone",
      steps: [
        {
          n: "40",
          title: "The official warnings",
          list: [
            { t: "The fee rises on 1 February 2027", d: "Registration goes to USD 350 in the United States and Australia; registrations completed before that date pay the current fee." },
            { t: "NCSBN scam alert", d: "Callers and emails spoof NCSBN numbers, claim to be NCSBN staff or law enforcement, and say a licence is about to be suspended. NCSBN states it will never call asking for personal information." },
            { t: "Exam integrity", d: "NCSBN may cancel or withhold results for a testing irregularity, falsified identification, misconduct, or results it believes invalid, and publishes a route to report suspicious behaviour at a centre." },
            { t: "VisaScreen is not a visa and not a licence", d: "Both USCIS and TruMerit say the certificate is one requirement among several and does not authorise practice." },
            { t: "HRSA's own caveat", d: "Holding a certificate that meets the English standard does not establish eligibility to enter the United States or authorise practice." },
            { t: "Virginia", d: "The board states it is currently not accepting requests for approval to provide English language proficiency exams or international credential evaluations." },
            { t: "Florida fingerprinting", d: "House Bill 975 of 2024 requires electronic fingerprinting, and an application cannot be approved until it is done." },
            { t: "USCIS anti-scam guidance", d: "The federal page on notarios, fake agents and fee scams." }
          ],
          facts: [{ k: "Sources", v: "As listed, read 7 December 2026", src: [S.nclexFeeChange, S.ncsbnScam, S.nclexBulletin, S.uscisHealth, S.hrsa, S.vaIntl, S.flRenew, S.uscisScams] }]
        }
      ]
    },
    {
      id: "gaps",
      title: "What is not confirmed here, and why",
      steps: [
        {
          n: "41",
          title: "Every open item, with the kind of gap it is",
          intro: "Two kinds of gap are mixed together on this path: something the source does not publish, and something the reader of the source missed. They are labelled separately because they mean different things for how much you should trust the rest.",
          table: {
            head: ["Item", "Kind of gap", "Status"],
            rows: [
              ["Test centres outside the U.S.", "A reading error in the research file", "Fixed: India, Jordan and Türkiye are all on the lists"],
              ["Texas board SSN rule", "Closed 8 December 2026", "The board publishes both the rule and the workaround: no SSN needed to apply or test, and the fingerprint check has a mail route with service code 11G64G, ORI TX923672Z, USD 10 plus USD 29.75"],
              ["Illinois and Maryland SSN rules", "A reading error", "Fixed: Illinois publishes an SSN affidavit; Maryland returns applications without a number"],
              ["The other 30-plus boards", "Coverage gap", "12 boards verified. Do not read this as a 50-state survey"],
              ["English test fees in Egypt", "Partly closed 8 December 2026", "IELTS is published at EGP 10,200. TOEFL, PTE and OET show no Egypt price outside a booking flow, so this page prints no number for them"],
              ["Egyptian licence issuance and validation procedure", "Closed except the fee, 8 December 2026", "The Ministry licensing portal publishes the document list and the booking flow, and the syndicate publishes a second list. The licence fee and the turnaround are published nowhere, so the cost of the visit cannot be looked up"],
              ["TruMerit per-state requirement mapping", "Partly a reading error", "The page exists; its content does not render to a fetch"],
              ["I-140 and immigrant visa fee amounts", "Closed 8 December 2026", "USD 345 per person for the immigrant visa; I-140 USD 715 paper or USD 665 online, plus the asylum programme fee and USD 2,965 under Public Law 119-21 for an EB-3 filing"],
              ["Authorization to Test validity per board", "Closed as a rule, partly published", "The board sets the window, 90 days on average, and it cannot be extended. Texas publishes 75 days, North Carolina 180; New York and Florida publish no number"],
              ["Renewal cycles beyond New York and Florida", "Coverage gap", "Published per board, not compiled"],
              ["Whether the Syndicate or the Ministry of Health is the validating authority TruMerit expects", "Narrowed 8 December 2026", "TruMerit asks the issuing authority: the Ministry for the practice licence, the university for the diploma. Whether a syndicate registration counts as a licence validation is not stated"],
              ["The NCLEX program code list", "A reading error", "Fixed: it is a PDF updated November 2026, linked from the registration page"],
              ["The Egypt EB-3 cut-off date", "Closed 8 December 2026", "December 2026 bulletin: EB-3 final action 15 June 2024, filing 1 August 2024"],
              ["Indian visa processing time", "Source gap", "Not stated on the embassy pages"]
            ]
          },
          body: [
            "What this means for the rest of the page: every fee, exam rule, board rule and form link above came off the page cited, on 7 or 8 December 2026. The two errors the research found were failures to read a source it already held, not invented facts, and both are corrected here rather than quietly dropped."
          ]
        }
      ]
    }
  ],
  sources: [
    S.nysedFaq,
    S.nysedPath5,
    S.nysedForms,
    S.flEdu,
    S.flApp,
    S.flRenew,
    S.ncbon,
    S.miGuide,
    S.gaGuide,
    S.ilAffidavit,
    S.ilRnEx,
    S.ohSample,
    S.vaIntl,
    S.caInstructions,
    S.caFees,
    S.arIntl,
    S.ndIntl,
    S.mdIntl,
    S.mdEnglish,
    S.trumeritFee,
    S.trumeritCes,
    S.trumeritDocs,
    S.trumeritRequired,
    S.trumeritVisa,
    S.trumeritRns,
    S.trumeritState,
    S.hrsa,
    S.nclexFees,
    S.nclexFeeChange,
    S.nclexReg,
    S.nclexCodes,
    S.nclexBulletin,
    S.nclexLocations,
    S.nclexId,
    S.ncsbnList,
    S.ncsbnAnyCentre,
    S.ncsbnScam,
    S.uscisHealth,
    S.uscisEb3,
    S.uscisPolicyE,
    S.uscisI140,
    S.uscisScams,
    S.dolEta,
    S.travelStateEb,
    S.visaBulletin,
    S.ofac,
    S.ehc,
    S.visa,
    S.visaFees,
    S.indianEvisa,
    S.txExam,
    S.txNoSsn,
    S.ncsbnAtt,
    S.bcIelts,
    S.visaBulletinDec,
    S.dosFees,
    S.uscisG1055,
    S.egyptSyndicate,
    S.mohpLicence
  ]
};
const india = {
  id: "india",
  kicker: "NCLEX-RN · getting to the exam",
  title: "Flying to the NCLEX: Delhi or Mumbai, from the plane to the exam room",
  lede: "There is no NCLEX test centre in Egypt. Two Indian cities have a nonstop flight from Cairo, and both have a centre. This is the whole trip, airport to exam room and back, with every price and time dated.",
  checked: "7 December 2026",
  sections: [
    {
      id: "flights",
      title: "The two cities you can reach without a connection",
      steps: [
        {
          n: "1",
          title: "Delhi or Mumbai, both EgyptAir, both all year",
          table: {
            head: ["City", "Flight", "Aircraft", "Frequency"],
            rows: [
              ["New Delhi (DEL)", "EgyptAir MS973", "A330 / A320neo", "Four a week, five since July 2026"],
              ["Mumbai (BOM)", "EgyptAir MS968", "A330", "Five a week"]
            ]
          },
          body: [
            "No other Indian city has a nonstop flight from Cairo. If a search shows you an Air India flight between Cairo and Delhi, that is Air India selling seats on EgyptAir's own aircraft under the number AI7695. Same plane, same departure.",
            "Frequencies move with the season and both routes were cut in the spring of 2026, so check the week you want before you book anything else. The frequencies come from two third-party trackers, not from EgyptAir's own timetable, so treat them as indicative."
          ],
          facts: [{ k: "Frequencies checked", v: "7 December 2026", src: [S.flightsDel, S.flightsBom, S.aeroroutesDel, S.aeroroutesCut] }],
          say: void 0
        },
        {
          n: "2",
          title: "Take Delhi if you have the choice",
          body: [
            "Delhi lands in the morning, gives you three centres inside one metro area, and the centre most people use is in the middle of the city, three minutes from a metro station. Mumbai is the backup: five flights a week and a centre five kilometres from the terminal."
          ]
        }
      ]
    },
    {
      id: "centres",
      title: "The centres those two cities give you",
      intro: "Four Pearson Professional Centers across the two cities. No centre in India refuses a candidate for their nationality.",
      steps: [
        {
          n: "3",
          title: "Addresses, as the centre list publishes them",
          list: [
            { t: "New Delhi", d: "302/305, Ashoka Estate, 24 Barakhamba Road, Fire Brigade Lane, 110001. Third floor." },
            { t: "Noida", d: "Ground floor, 1A/1, S.B. Towers, Sector 16A, 201301." },
            { t: "Gurugram", d: "Second floor, Unit No. 214, Times Tower, M G Road, Gurgaon, Haryana 122002." },
            { t: "Mumbai", d: "Building No. 9, 1st floor, Solitaire Corporate Park, 167 Andheri J B Nagar Link Road, Chakala, Andheri (East), 400093." }
          ],
          facts: [{ k: "Centre list", v: "NCSBN list dated January 2026, checked 7 December 2026", src: [S.ncsbnList], note: "NCSBN reissues the list each quarter under a new date, so open the linked file rather than trusting a copy of it, including this page." }]
        }
      ]
    },
    {
      id: "before",
      title: "Before you fly",
      steps: [
        {
          n: "4",
          title: "The visa is a printed form handed in at the embassy, not an e-visa",
          body: [
            "Egypt is not on India's e-visa list. Fill the form at indianvisaonline.gov.in, print it, and hand it in at the Consular Section of the Embassy of India, 3 Abu El Feda Street, Zamalek, Cairo, Sunday to Thursday 09:30-12:30, with two photographs and the fee in cash.",
            "Do not buy a ticket until the visa is in your passport. The embassy publishes no processing time, so ask at the counter when you hand the form in."
          ],
          facts: [
            { k: "Fee, one-year multiple-entry tourist visa", v: "EGP 5,422 (EGP 5,264 plus EGP 158 ICWF)", checked: "7 December 2026, on the embassy schedule effective 1 April 2026", src: [S.visaFees] },
            { k: "Processing time", v: "A minimum of three working days from receipt of the application, depending on nationality and excluding special cases", checked: "7 December 2026", src: [S.indianProcessing] }
          ],
          say: "I am applying for a multiple-entry tourist visa. When should I come back for the passport?",
          gap: "Three working days is a floor published by the Ministry of External Affairs, not a promise for your case: it depends on nationality and excludes special cases. The Cairo embassy publishes no time of its own, so treat the third working day as the earliest you could be called back, and ask at the counter when you hand the form in."
        },
        {
          n: "5",
          title: "The e-Arrival card is free, compulsory, and filed in the last 72 hours",
          body: [
            "File it at boi.gov.in, indianvisaonline.gov.in or in the Su-Swagatam app. It asks for your flight number and the address of your first hotel in India, so book the hotel before you file it. Paper arrival forms no longer exist, and an airline can refuse boarding without the card."
          ],
          facts: [{ k: "Cost", v: "Free", checked: "7 December 2026", src: [S.arrival] }]
        },
        {
          n: "6",
          title: "Your passport is your exam ID, and a photograph of it is not",
          body: [
            "It must be physical, valid, government-issued, with your name in Roman letters and a recent photograph. If the ID fails at the door you lose the appointment and the fee."
          ],
          facts: [{ k: "Accepted identification", v: "Passport, as NCSBN lists it", checked: "7 December 2026", src: [S.ncsbnId, S.nclexDay] }]
        },
        {
          n: "7",
          title: "At Cairo Airport, and what to carry",
          facts: [
            { k: "EgyptAir international check-in", v: "Opens 3 hours before departure, closes 60 minutes before", checked: "7 December 2026", src: [S.egyptair] },
            { k: "Boarding gate", v: "Closes 30 minutes before departure", checked: "7 December 2026", src: [S.egyptair] }
          ],
          body: [
            "Take rupees in cash. At Delhi Terminal 3 there is an Airtel counter in the international arrivals hall after customs, open around the clock; in October 2026 it was posting ₹500 for 28 days with 1.5 GB a day and it needs your passport and visa to register you. Mumbai has the same counter in Terminal 2, Level 2 arrivals. An eSIM bought before you fly avoids the queue entirely."
          ]
        }
      ]
    },
    {
      id: "delhi",
      title: "Delhi, from the plane to the exam room",
      steps: [
        {
          n: "8",
          title: "Landing: Terminal 3, the Foreigners queue, fingerprints",
          body: [
            "You land at Terminal 3. Follow Arrivals and Immigration and join the queue marked Foreigners. Do not join the e-visa counters and do not use the automatic gates: those are for Indian passport holders and OCI cardholders. At the counter you give fingerprints (all ten) and have your photograph taken. Two to four minutes at the counter, but the early-morning and late-night arrival waves queue 25 to 45 minutes. Then baggage, then customs; take the green channel if you have nothing to declare."
          ]
        },
        {
          n: "9",
          title: "Into the city: the Airport Express runs from under Terminal 3",
          body: [
            "After customs, follow the signs for Airport Express / Metro and take the lift down. It is a 200 to 300 metre walk and you can push a luggage trolley to it. Every train on the platform goes the same way: Aerocity, Dhaula Kuan, Shivaji Stadium, then New Delhi at the end. About 14 minutes."
          ],
          facts: [
            { k: "Ticket to New Delhi", v: "₹64", checked: "7 December 2026", src: [S.dmrcFare] },
            { k: "Ticket to Shivaji Stadium (Connaught Place)", v: "₹54", checked: "7 December 2026", src: [S.dmrcFare] },
            { k: "Smart Card", v: "₹150, which is a ₹50 refundable deposit plus ₹100 of credit; every later ride is 10 percent cheaper, so the airport ride becomes ₹58", checked: "7 December 2026", src: [S.dmrcCard] },
            { k: "First and last trains", v: "From about 04:45; last leaves New Delhi at 23:15", checked: "7 December 2026", src: [S.dial] }
          ],
          say: "One ticket to New Delhi.",
          gap: 'DMRC sells it as a "QR code based ticket" on its own fare page, but that is not what the counter calls it. Ask for a ticket to New Delhi.'
        },
        {
          n: "10",
          title: "Where to get off",
          list: [
            { t: "Staying in Paharganj, or going to the Barakhamba Road centre", d: "Ride to the last stop, New Delhi. Leave the Airport Express concourse by Gate 6, which has a lift inside the lobby." },
            { t: "Staying in Connaught Place", d: "Get off at Shivaji Stadium and walk to the hotel." }
          ]
        },
        {
          n: "11",
          title: "If you would rather take a car from the airport",
          body: [
            "The prepaid counter is inside the arrivals hall, before you leave the building, and it is run by Delhi Traffic Police. You pay at the counter and get a printed slip with the driver's name and the vehicle number; you pay the driver nothing. Ignore anyone inside the terminal offering you a taxi."
          ],
          facts: [
            { k: "Air-conditioned sedan to Connaught Place or Paharganj", v: "About ₹500 to ₹700, and about a quarter more between 23:00 and 05:00. An indication only: both operators keep the chart at the counter and publish nothing", checked: "7 December 2026", src: [S.dpolice] }
          ],
          say: "Prepaid to Paharganj, please.",
          gap: "The exact chart is not online. Read the figure printed on your slip before you walk away from the counter."
        }
      ]
    },
    {
      id: "sleep-delhi",
      title: "Where to sleep in Delhi",
      intro: "Bands checked on Booking.com on 7 December 2026 for a sample 15 to 18 January 2027, one adult, three nights. These are bands, not prices: take the live figure on the day you book, and book a rate with free cancellation, because exam dates move.",
      steps: [
        {
          n: "12",
          title: "Three areas, three price bands",
          table: {
            head: ["Hotel", "Area", "Band", "Why it works"],
            rows: [
              ["The Grand Uddhav", "Paharganj, on the Airport Express line", "About ₹2,570 a night, guest score 8.6", "Five minutes from New Delhi station, about 1.6 km from the centre"],
              ["Hotel Jukaso Inn Down Town", "L-1 Connaught Place", "About ₹5,400 a night, guest score 7.2", "About 500 m from the Ashoka Estate building, so exam morning is a walk"],
              ["Itsy Hotels Connaught Mews", "Central Delhi", "About ₹3,435 a night, guest score 5.8", "About 1 km from the centre"]
            ]
          },
          facts: [{ k: "Live search, same dates", v: "Booking.com, Barakhamba Road and Paharganj", checked: "7 December 2026", src: [S.bookingDel] }]
        }
      ]
    },
    {
      id: "exam-delhi",
      title: "Exam morning in Delhi",
      steps: [
        {
          n: "13",
          title: "Two metro stops, about eight minutes, ₹11",
          list: [
            { t: "Walk to New Delhi metro station", d: "The station at the railway station, five minutes from Paharganj." },
            { t: "Yellow Line towards Millennium City Centre Gurugram", d: "One stop. Get off at Rajiv Chowk." },
            { t: "Blue Line towards Noida Electronic City or Vaishali", d: "Both run from that platform. One stop. Get off at Barakhamba Road." }
          ],
          facts: [{ k: "Fare", v: "₹11, by QR ticket or Smart Card", checked: "7 December 2026", src: [S.dmrcFare] }]
        },
        {
          n: "14",
          title: "Out of the station and into the building",
          body: [
            `Barakhamba Road station sits beside the building. DMRC's own access list names Lift No. 3 as the step-free way in, "near Ashoka Estate Building". Follow the signs for Ashoka Estate or that lift. The building is about 169 m from the station, behind the bus stop on Barakhamba Road.`,
            'At the entrance there is a security desk. Say "Pearson Professional Center, third floor" and carry your passport in your hand. The centre is in rooms 302 and 305, third floor.'
          ],
          facts: [
            { k: "Step-free access named by DMRC", v: "Lift No. 3, near Ashoka Estate Building", checked: "7 December 2026", src: [S.dmrcAccess] },
            { k: "Distance from the station", v: "About 169 m", checked: "7 December 2026", src: [S.moovit], note: "Third-party mapping, not a transport authority figure." }
          ],
          say: "Ashoka Estate, Barakhamba Road.",
          gap: "DMRC does not publish a gate number for this station, so there is no gate to name. Ask staff for Ashoka Estate, or take Lift No. 3.",
          attributed: "Candidates who have sat there say the building lifts are slow early in the morning. That is their report, not the centre's, and it is one more reason to arrive early."
        },
        {
          n: "15",
          title: "Inside the centre",
          body: [
            "You show your passport, they take your photograph, scan your palm vein and take your signature, and everything else goes into a locker. Nothing enters the test room except your ID and the locker key. Hats, scarves, gloves and jackets come off."
          ],
          facts: [{ k: "Arrive", v: "30 minutes before your appointment. After 30 minutes late you can be refused, and you would have to register and pay again", checked: "7 December 2026", src: [S.nclexDay] }]
        },
        {
          n: "16",
          title: "Back, and the flight home",
          body: [
            "Reverse it: Blue Line towards Dwarka Sector 21 one stop to Rajiv Chowk, then Yellow Line towards Samaypur Badli one stop to New Delhi. For the airport, the Airport Express from New Delhi is 14 minutes and ₹64, first train about 04:45 and last 23:15. EgyptAir international check-in closes 60 minutes before departure and you should be at the airport three hours early, so leave the hotel four hours before your flight.",
            "If the metro is closed, there are prepaid taxi booths at New Delhi railway station run by Delhi Traffic Police, and app cabs work. The airport prepaid counters only serve arrivals."
          ]
        }
      ]
    },
    {
      id: "noida-gurugram",
      title: "If your appointment is in Noida or Gurugram",
      steps: [
        {
          n: "17",
          title: "Both are outside central Delhi, so the plan changes at New Delhi station",
          list: [
            { t: "Noida", d: "Yellow Line to Rajiv Chowk, then Blue Line towards Noida Electronic City to Sector 16 or Sector 18. S.B. Towers is about 1.5 km from those stations in the Film City area, so take an auto. Stay near Noida, not in Connaught Place." },
            { t: "Gurugram", d: 'Yellow Line towards Millennium City Centre Gurugram all the way to M G Road station, then ask for "Times Tower, M G Road". There is a similarly named Time Tower on the same road, so check the building on a map before you go.' }
          ],
          facts: [{ k: "S.B. Towers, Sector 16A", v: "Film City area, about 1.5 km from Sector 16 and Sector 18 stations", checked: "7 December 2026", src: [S.jll], note: "A commercial property listing, not a municipal or metro record, so treat the locality as a lead rather than a survey." }],
          say: "S.B. Towers, Sector 16A, Film City."
        }
      ]
    },
    {
      id: "mumbai",
      title: "Mumbai, from the plane to the exam room",
      steps: [
        {
          n: "18",
          title: "Landing, and five kilometres to Andheri East",
          body: [
            "You land at Terminal 2, the international terminal, and immigration, fingerprints and baggage work the same way as Delhi. The centre is five kilometres away in Andheri East, and there are two ways to do it."
          ],
          list: [
            { t: "Prepaid taxi", d: "The counter is at Bay P4, Level 1, in the ground transportation area inside the car park, before you leave the building. Fixed fare approved by the transport authority, a slip with the driver's name and vehicle number, nothing paid on arrival. There has been a convenience charge of about ₹40 on top since the airport took the counter over." },
            { t: "Metro", d: "Take the 100 metre foot overbridge from Lift Entry/Exit A1 to the CSMIA T2 station on the Aqua Line. Board towards Aarey JVLR, two stops to Marol Naka, change to Line 1 towards Versova, two stops to Chakala (J B Nagar). Five stops, about ₹30 as two tickets, roughly 14 minutes plus waiting." }
          ],
          facts: [
            { k: "Metro fare", v: "About ₹30, bought as two tickets", checked: "7 December 2026", src: [S.mumbaiAirport] },
            { k: "Prepaid taxi fare", v: "Not published; an indication only, with a convenience charge of about ₹40", checked: "7 December 2026", src: [S.mumbaiAirport] }
          ],
          say: "Prepaid to Chakala, Andheri East.",
          gap: "The Mumbai fare chart is at the counter, not online. Read the printed slip."
        },
        {
          n: "19",
          title: "Where to sleep in Mumbai",
          body: [
            "Dragonfly Hotel, The Art Hotel, New Chakala Link Road, at the Dr Charat Singh Colony signal, opposite Solitaire Corporate Park, 400093. Guest score 7.5 from 218 reviews. It lists a free two-way airport shuttle and says it is 0.2 km from Chakala metro. Glitz Hotels The Rio is another option beside the same business park."
          ],
          facts: [{ k: "Live search, same dates", v: "Booking.com, Chakala and Andheri East", checked: "7 December 2026", src: [S.bookingBom] }],
          attributed: "The hotel says it is a four minute walk from the test centre. That is the hotel's own claim and nobody has checked it, so time the walk yourself the evening you arrive rather than on exam morning."
        },
        {
          n: "20",
          title: "Exam morning, and the way home",
          body: [
            "Walk to Solitaire Corporate Park, Building No. 9, first floor. Same routine as Delhi: passport out, 30 minutes early, palm vein and photograph, locker. If you stayed further out, it is one metro stop to Chakala and out at Gate 6, signed towards Solitaire Park and the Gurudwara.",
            "Home: back to Chakala, Gate 6, Line 1 towards Ghatkopar two stops to Marol Naka, change to the Aqua Line towards Cuffe Parade two stops to CSMIA T2, and over the footbridge into the terminal. Be at Terminal 2 three hours before an international departure."
          ]
        }
      ]
    },
    {
      id: "gaps",
      title: "What is not confirmed here, and what to do instead",
      intro: "These are the places where the owning body publishes nothing. They are left visible rather than filled in.",
      steps: [
        {
          n: "21",
          title: "Five gaps, each with the words that work",
          list: [
            { t: "Gate number at Barakhamba Road", d: 'DMRC publishes Lift No. 3 "near Ashoka Estate Building" and no gate numbers. Ask for Ashoka Estate.' },
            { t: "The Airport Express ticket name", d: "DMRC calls it a QR code based ticket; the counter sells it under that description. Ask for a ticket to New Delhi." },
            { t: "Prepaid taxi fares in both cities", d: "Both operators keep the chart at the counter and off the internet. The bands above are indications; read the printed slip." },
            { t: "Dragonfly's four minute walk", d: "The hotel's own claim, unconfirmed. Time it yourself." },
            { t: "Delhi building lifts before opening hours", d: "Candidates' reports, not the centre. Arrive early." }
          ]
        },
        {
          n: "22",
          title: "What has to be re-checked before this page is trusted again",
          list: [
            { t: "Flights", d: "Both frequencies have moved twice in 2026. Re-check both routes and re-date the line." },
            { t: "Hotel bands", d: "Re-run the searches and keep the live link beside the band." },
            { t: "Metro fares", d: "₹64 and ₹54, and the Smart Card at ₹150, from DMRC's own pages. Re-check yearly." },
            { t: "Visa fee", d: "It moves by embassy schedule. Always date it and link the embassy fee page." }
          ]
        }
      ]
    }
  ],
  sources: [
    S.ncsbnList,
    S.nclexDay,
    S.ncsbnId,
    S.visa,
    S.visaFees,
    S.arrival,
    S.egyptair,
    S.flightsDel,
    S.flightsBom,
    S.aeroroutesDel,
    S.aeroroutesCut,
    S.codeshare,
    S.dial,
    S.dmrcFare,
    S.dmrcCard,
    S.dmrcAccess,
    S.dpolice,
    S.mumbaiAirport,
    S.moovit,
    S.jll,
    S.bookingDel,
    S.bookingBom
  ]
};
const PATHWAY_PAGES = [egyptPage, snlePage, usPage, india];
const BASE_PATH = "/nursegulf/";
const docsHref = (url) => {
  const id = DOC_LINKS[url];
  return id ? `${BASE_PATH}documents/#d-${id}` : null;
};
function SrcLinks({ src }) {
  if (!(src == null ? void 0 : src.length)) return null;
  return /* @__PURE__ */ jsx("span", { className: "pw-src", children: src.map((s, i) => /* @__PURE__ */ jsxs("span", { children: [
    i > 0 && " · ",
    docsHref(s.url) ? /* @__PURE__ */ jsx("a", { href: docsHref(s.url), children: s.label }) : /* @__PURE__ */ jsx("a", { href: s.url, target: "_blank", rel: "noreferrer", children: s.label })
  ] }, s.url)) });
}
function StepCard({ step }) {
  var _a;
  return /* @__PURE__ */ jsxs("article", { className: "pw-step", id: `step-${step.n}`, children: [
    /* @__PURE__ */ jsxs("div", { className: "pw-step-head", children: [
      /* @__PURE__ */ jsx("span", { className: "pw-n", children: step.n }),
      /* @__PURE__ */ jsx("h3", { children: step.title })
    ] }),
    (_a = step.body) == null ? void 0 : _a.map((p, i) => /* @__PURE__ */ jsx("p", { children: p }, i)),
    step.list && /* @__PURE__ */ jsx("ul", { className: "pw-list", children: step.list.map((it) => /* @__PURE__ */ jsxs("li", { children: [
      /* @__PURE__ */ jsx("b", { children: it.t }),
      it.d && /* @__PURE__ */ jsx("span", { children: it.d })
    ] }, it.t)) }),
    step.table && /* @__PURE__ */ jsx("div", { className: "pw-tablewrap", children: /* @__PURE__ */ jsxs("table", { className: "pw-table", children: [
      /* @__PURE__ */ jsx("thead", { children: /* @__PURE__ */ jsx("tr", { children: step.table.head.map((h) => /* @__PURE__ */ jsx("th", { children: h }, h)) }) }),
      /* @__PURE__ */ jsx("tbody", { children: step.table.rows.map((r, i) => /* @__PURE__ */ jsx("tr", { children: r.map((c, j) => /* @__PURE__ */ jsx("td", { "data-label": step.table.head[j], children: c }, j)) }, i)) })
    ] }) }),
    step.facts && /* @__PURE__ */ jsx("dl", { className: "pw-facts", children: step.facts.map((f) => /* @__PURE__ */ jsxs("div", { className: "pw-fact", children: [
      /* @__PURE__ */ jsx("dt", { children: f.k }),
      /* @__PURE__ */ jsxs("dd", { children: [
        /* @__PURE__ */ jsx("span", { children: f.v }),
        f.checked && /* @__PURE__ */ jsxs("em", { className: "pw-checked", children: [
          /* @__PURE__ */ jsx(IconClock, { size: 12, stroke: 2 }),
          " Checked ",
          f.checked
        ] }),
        f.note && /* @__PURE__ */ jsx("em", { className: "pw-note", children: f.note }),
        /* @__PURE__ */ jsx(SrcLinks, { src: f.src })
      ] })
    ] }, f.k)) }),
    step.say && /* @__PURE__ */ jsxs("div", { className: "pw-say", children: [
      /* @__PURE__ */ jsx("span", { className: "pw-say-k", children: "Say this" }),
      /* @__PURE__ */ jsxs("p", { children: [
        "“",
        step.say,
        "”"
      ] })
    ] }),
    step.attributed && /* @__PURE__ */ jsxs("div", { className: "pw-attr", children: [
      /* @__PURE__ */ jsx("span", { className: "pw-attr-k", children: "Attributed, not confirmed" }),
      /* @__PURE__ */ jsx("p", { children: step.attributed })
    ] }),
    step.gap && /* @__PURE__ */ jsxs("div", { className: "pw-gap", children: [
      /* @__PURE__ */ jsx(IconAlertTriangle, { size: 15, stroke: 2 }),
      /* @__PURE__ */ jsxs("div", { children: [
        /* @__PURE__ */ jsx("span", { className: "pw-gap-k", children: "Not confirmed" }),
        /* @__PURE__ */ jsx("p", { children: step.gap })
      ] })
    ] })
  ] });
}
function PathwayPage({ page, go }) {
  return /* @__PURE__ */ jsxs("div", { className: "pw", children: [
    /* @__PURE__ */ jsxs("button", { className: "back", onClick: () => go("pathways"), children: [
      /* @__PURE__ */ jsx(IconArrowLeft, { size: 16 }),
      " Pathways"
    ] }),
    /* @__PURE__ */ jsxs("header", { className: "pw-head", children: [
      /* @__PURE__ */ jsx("span", { className: "pw-kicker", children: page.kicker }),
      /* @__PURE__ */ jsx("h1", { children: page.title }),
      /* @__PURE__ */ jsx("p", { className: "pw-lede", children: page.lede }),
      /* @__PURE__ */ jsxs("p", { className: "pw-stamp", children: [
        /* @__PURE__ */ jsx(IconCheck, { size: 13, stroke: 2 }),
        " Every figure here carries the date it was checked, ",
        page.checked,
        ", and links to the source it came from. Anything that could not be confirmed is shown as a gap, not filled in."
      ] })
    ] }),
    /* @__PURE__ */ jsx("nav", { className: "pw-toc", "aria-label": "On this page", children: page.sections.map((s, i) => /* @__PURE__ */ jsxs("a", { href: `#${s.id}`, onClick: (e) => {
      var _a;
      e.preventDefault();
      (_a = document.getElementById(s.id)) == null ? void 0 : _a.scrollIntoView({ behavior: "smooth", block: "start" });
    }, children: [
      /* @__PURE__ */ jsx("span", { children: String(i + 1).padStart(2, "0") }),
      s.title
    ] }, s.id)) }),
    page.sections.map((s) => {
      var _a;
      return /* @__PURE__ */ jsxs("section", { className: "pw-sec", id: s.id, children: [
        /* @__PURE__ */ jsx("h2", { children: s.title }),
        s.intro && /* @__PURE__ */ jsx("p", { className: "pw-intro", children: s.intro }),
        (_a = s.steps) == null ? void 0 : _a.map((st) => /* @__PURE__ */ jsx(StepCard, { step: st }, st.n)),
        s.note && /* @__PURE__ */ jsx("p", { className: "pw-note-block", children: s.note })
      ] }, s.id);
    }),
    /* @__PURE__ */ jsxs("section", { className: "pw-sec", id: "sources", children: [
      /* @__PURE__ */ jsx("h2", { children: "Sources" }),
      /* @__PURE__ */ jsx("p", { className: "pw-intro", children: "Every link below goes to the body that owns the fact, not to a summary of it." }),
      /* @__PURE__ */ jsx("ul", { className: "pw-sources", children: page.sources.map((s) => /* @__PURE__ */ jsx("li", { children: docsHref(s.url) ? /* @__PURE__ */ jsx("a", { href: docsHref(s.url), children: s.label }) : /* @__PURE__ */ jsx("a", { href: s.url, target: "_blank", rel: "noreferrer", children: s.label }) }, s.url)) })
    ] })
  ] });
}
function PathwaysHub({ go }) {
  const routes = [
    { id: "egypt", t: "The Egyptian paperwork", d: "The practice licence, the academic record, and who verifies which half.", live: true },
    { id: "snle", t: "Saudi SNLE", d: "DataFlow, Mumaris+, Prometric, the licence and its renewal.", live: true },
    { id: "nclex", t: "US NCLEX-RN", d: "State board, TruMerit, English, Pearson VUE, VisaScreen, the visa.", live: true },
    { id: "india", t: "Sitting the NCLEX in India", d: "Delhi and Mumbai: visa, flights, metro, hotels, the exam room.", live: true }
  ];
  return /* @__PURE__ */ jsxs("div", { className: "pw", children: [
    /* @__PURE__ */ jsxs("header", { className: "pw-head", children: [
      /* @__PURE__ */ jsx("span", { className: "pw-kicker", children: "Pathways" }),
      /* @__PURE__ */ jsx("h1", { children: "From the Egyptian licence to a licence abroad" }),
      /* @__PURE__ */ jsx("p", { className: "pw-lede", children: "Two routes start from the same place: the Egyptian practice licence and the paperwork behind it. Pick the route you are taking and work down the page in order. Nothing here is written for someone who has not qualified yet." })
    ] }),
    /* @__PURE__ */ jsxs("ol", { className: "pw-seq", children: [
      /* @__PURE__ */ jsxs("li", { children: [
        /* @__PURE__ */ jsx("span", { className: "pw-seq-n", children: "01" }),
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("h3", { children: "The Egyptian licence and the paper behind it" }),
          /* @__PURE__ */ jsx("p", { children: "The qualification exam, the Ministry licence, the syndicate card, the academic record and the two separate verifications." }),
          /* @__PURE__ */ jsxs("button", { className: "pw-link", onClick: () => go("pathway", "egypt"), children: [
            "Open ",
            /* @__PURE__ */ jsx(IconChevronRight, { size: 15 })
          ] })
        ] })
      ] }),
      /* @__PURE__ */ jsxs("li", { children: [
        /* @__PURE__ */ jsx("span", { className: "pw-seq-n", children: "02" }),
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("h3", { children: "Choose the route" }),
          /* @__PURE__ */ jsx("p", { children: "Saudi Arabia runs through SCFHS and Prometric. The United States runs through a state board, TruMerit and Pearson VUE." })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ jsx("ul", { className: "pw-choose", children: routes.map((r) => /* @__PURE__ */ jsxs("li", { className: r.live ? void 0 : "pw-choose-off", children: [
      /* @__PURE__ */ jsx("span", { className: "pw-choose-m", "aria-hidden": "true" }),
      /* @__PURE__ */ jsxs("div", { children: [
        /* @__PURE__ */ jsx("h3", { children: r.t }),
        /* @__PURE__ */ jsx("p", { children: r.d }),
        r.live ? /* @__PURE__ */ jsxs("button", { className: "pw-link", onClick: () => go("pathway", r.id), children: [
          "Open ",
          /* @__PURE__ */ jsx(IconArrowRight, { size: 15 })
        ] }) : /* @__PURE__ */ jsx("span", { className: "pw-soon", children: "In build" })
      ] })
    ] }, r.id)) }),
    /* @__PURE__ */ jsxs("p", { className: "pw-note-block", children: [
      /* @__PURE__ */ jsx(IconMapPin, { size: 14, stroke: 2 }),
      " There is no NCLEX test centre in Egypt. The India page is the trip to the nearest centres you can actually fly to nonstop."
    ] })
  ] });
}
const SPECS = {
  gulf: {
    id: "gulf",
    name: "Saudi SNLE",
    long: "Saudi Nursing Licensure Examination",
    adaptive: false,
    minItems: 200,
    maxItems: 200,
    timeLimitMinutes: 270,
    parts: [
      { name: "Part 1", items: 100, minutes: 120 },
      { name: "Part 2", items: 100, minutes: 120 }
    ],
    breakMinutes: 30,
    caseSets: 0,
    caseItemsPerSet: 0,
    paceMinutes: 1.2,
    options: 4,
    facts: [
      "200 four-option multiple-choice questions",
      "Two parts of 100 questions, 120 minutes each",
      "30-minute break between the parts",
      "Each area may vary by up to 5 points from its share"
    ],
    source: {
      label: "SCFHS, SNLE Applicant Guide (September 2025)",
      url: "https://scfhs.org.sa/sites/default/files/2025-09/SNLE%20Applicant%20Guide%20.pdf"
    }
  },
  nclex: {
    id: "nclex",
    name: "NCLEX-RN",
    long: "NCLEX-RN, 2026 Test Plan",
    adaptive: true,
    minItems: 85,
    maxItems: 150,
    timeLimitMinutes: 300,
    parts: [{ name: "Single session", items: 85, minutes: 300 }],
    breakMinutes: 10,
    breakAfterItem: 85,
    caseSets: 3,
    caseItemsPerSet: 6,
    paceMinutes: 2.4,
    options: 4,
    facts: [
      "Computer adaptive, 85 to 150 items",
      "Five-hour limit, breaks included",
      "At the minimum length: 52 content items, 18 case-study items, 15 unscored pretest items",
      "Three case studies of six items, one per clinical-judgment step"
    ],
    source: {
      label: "NCSBN, 2026 NCLEX-RN Test Plan",
      url: "https://www.nclex.com/"
    }
  }
};
const SECTIONS = [
  // ---- Saudi SNLE (SCFHS) ----
  { id: "adult", track: "gulf", name: "Adult nursing", short: "Adult", weight: 40, range: [35, 45], icon: "stethoscope", blurb: "Medical-surgical care of the adult: cardiac, respiratory, endocrine, renal, post-operative." },
  { id: "maternal_child", track: "gulf", name: "Maternal-child nursing", short: "Maternal-child", weight: 30, range: [25, 35], icon: "baby", blurb: "Pregnancy, labour and birth, postpartum, the newborn, and paediatric care.", aliases: ["maternal-child", "maternal", "pediatrics", "paediatrics"] },
  { id: "fundamentals", track: "gulf", name: "Nursing fundamentals", short: "Fundamentals", weight: 20, range: [15, 25], icon: "heart", blurb: "Safety, infection control, medication administration, skin integrity, core skills." },
  { id: "management", track: "gulf", name: "Management and leadership", short: "Management", weight: 10, range: [5, 15], icon: "users", blurb: "Delegation, prioritisation, conflict, consent, and supervising a team.", aliases: ["leadership"] },
  // ---- NCLEX-RN, 2026 test plan ----
  { id: "management_of_care", track: "nclex", name: "Management of Care", short: "Management of Care", weight: 18, range: [15, 21], icon: "users", blurb: "Advocacy, delegation, prioritisation, legal and ethical practice, continuity of care.", aliases: ["management of care", "care_management", "management"] },
  { id: "pharmacology", track: "nclex", name: "Pharmacological and Parenteral Therapies", short: "Pharmacology", weight: 16, range: [13, 19], icon: "pill", blurb: "Drug classes, expected effects, adverse effects, blood products, parenteral nutrition.", aliases: ["pharm", "pharmacological", "pharmacology", "medications"] },
  { id: "physiological_adaptation", track: "nclex", name: "Physiological Adaptation", short: "Physiological Adaptation", weight: 14, range: [11, 17], icon: "activity", blurb: "Acute illness, shock, fluid and electrolyte imbalance, multi-system response.", aliases: ["physiological", "physio"] },
  { id: "safety_infection", track: "nclex", name: "Safety and Infection Prevention and Control", short: "Safety and Infection", weight: 13, range: [10, 16], icon: "shield", blurb: "Precautions, safe practice, error prevention, emergency response.", aliases: ["safety", "infection", "safety_and_infection", "safety_infection_control"] },
  { id: "reduction_risk", track: "nclex", name: "Reduction of Risk Potential", short: "Reduction of Risk", weight: 12, range: [9, 15], icon: "alert", blurb: "Recognising deterioration, diagnostics, peri-operative risk, potential complications.", aliases: ["risk", "risk_potential", "reduction_of_risk"] },
  { id: "basic_care", track: "nclex", name: "Basic Care and Comfort", short: "Basic Care", weight: 9, range: [6, 12], icon: "heart", blurb: "Mobility, rest, nutrition, elimination, comfort and palliative care.", aliases: ["comfort", "basic_care_and_comfort"] },
  { id: "health_promotion", track: "nclex", name: "Health Promotion and Maintenance", short: "Health Promotion", weight: 9, range: [6, 12], icon: "leaf", blurb: "Growth and development, screening, lifestyle, antenatal and newborn teaching.", aliases: ["health_promotion_and_maintenance", "promotion"] },
  { id: "psychosocial", track: "nclex", name: "Psychosocial Integrity", short: "Psychosocial", weight: 9, range: [6, 12], icon: "brain", blurb: "Mental health, coping, crisis, substance use, therapeutic communication.", aliases: ["mental_health", "psych"] }
];
const trackSections = (track) => SECTIONS.filter((s) => s.track === track);
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
function sectionMeta(track, rawId) {
  const id = norm(rawId || "unfiled");
  const pool = SECTIONS.filter((s) => s.track === track);
  const hit = pool.find((s) => s.id === id || norm(s.name) === id || (s.aliases || []).some((a) => norm(a) === id));
  if (hit) return hit;
  const toks = id.split("_").filter(Boolean);
  const fuzzy = pool.find((s) => {
    const cand = [s.id, ...s.aliases || []].map(norm);
    return cand.some((c) => {
      const ct = c.split("_").filter(Boolean);
      return ct.length > 0 && ct.every((t) => toks.includes(t));
    });
  });
  if (fuzzy) return fuzzy;
  const label = (rawId || "unfiled").replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  return { id, track, name: label, short: label, weight: 0, icon: "book", blurb: "" };
}
const str = (v, fallback = "") => typeof v === "string" ? v : v == null ? fallback : String(v);
const arr = (v) => Array.isArray(v) ? v : v == null ? [] : [v];
const SEEN_KEY = "ng.seen.v1";
function readSeen() {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) || "{}");
  } catch {
    return {};
  }
}
function markSeen(ids) {
  const seen = readSeen();
  const now = Date.now();
  ids.forEach((id) => {
    seen[id] = (seen[id] || 0) + 1;
  });
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
  }
  return now;
}
function matrixColumns(item) {
  var _a, _b, _c;
  const cols = (_a = item.interaction) == null ? void 0 : _a.columns;
  if (Array.isArray(cols) && cols.length) return cols.map((c) => typeof c === "string" ? c : str((c == null ? void 0 : c.name) ?? (c == null ? void 0 : c.label)));
  const mcols = (_c = (_b = item.interaction) == null ? void 0 : _b.matrix) == null ? void 0 : _c.columns;
  if (Array.isArray(mcols) && mcols.length) return mcols.map((c) => str((c == null ? void 0 : c.name) ?? (c == null ? void 0 : c.label) ?? c));
  return ["Indicated", "Not indicated"];
}
function matrixRows(item) {
  var _a, _b, _c;
  const rows = (_a = item.interaction) == null ? void 0 : _a.rows;
  if (Array.isArray(rows) && rows.length) {
    const cols = matrixColumns(item);
    const columnOf = (v) => {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
      const name = str(v).trim().toLowerCase();
      const at = name ? cols.findIndex((c) => c.trim().toLowerCase() === name) : -1;
      return at >= 0 ? at : NaN;
    };
    return rows.map((r, i) => {
      var _a2, _b2;
      return {
        label: str((r == null ? void 0 : r.label) ?? (r == null ? void 0 : r.text) ?? (r == null ? void 0 : r.statement) ?? r),
        correct: columnOf((r == null ? void 0 : r.correct) ?? (r == null ? void 0 : r.correct_column) ?? (r == null ? void 0 : r.correct_index) ?? (r == null ? void 0 : r.answer) ?? ((_b2 = (_a2 = item.interaction) == null ? void 0 : _a2.correct) == null ? void 0 : _b2[i]) ?? 0)
      };
    });
  }
  const correct = arr(((_b = item.interaction) == null ? void 0 : _b.correct) ?? ((_c = item.interaction) == null ? void 0 : _c.correct_indices)).map((n) => Number(n));
  return item.options.map((label, i) => ({ label, correct: Number.isFinite(correct[i]) ? correct[i] : i === item.correctIndex ? 1 : 0 }));
}
function bowtieBuckets(item) {
  const it = item.interaction || {};
  const names = Array.isArray(it.buckets) ? it.buckets : [];
  const rows = Array.isArray(it.rows) ? it.rows : [];
  if (!names.length || !rows.length) return [];
  const label = (b) => String(b).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  return names.map((b) => {
    const row = rows.find((r) => String(r.bucket) === String(b)) || {};
    const correct = arr(row.correct_indices).map((n) => Number(n)).filter((n) => Number.isFinite(n));
    return { name: label(b), correct };
  });
}
function bowtieColumns(item) {
  var _a, _b, _c;
  const buckets = bowtieBuckets(item);
  if (buckets.length) return buckets.map((b) => ({ name: b.name, count: b.correct.length || 2 }));
  const cols = ((_a = item.interaction) == null ? void 0 : _a.columns) ?? ((_c = (_b = item.interaction) == null ? void 0 : _b.bowtie) == null ? void 0 : _c.columns);
  if (Array.isArray(cols) && cols.length) {
    return cols.map((c) => ({ name: str((c == null ? void 0 : c.name) ?? (c == null ? void 0 : c.label) ?? c), count: Number(c == null ? void 0 : c.count) || 2 }));
  }
  return [];
}
const SATA_RULE_KEY = "ng.sata.rule.v1";
function readSataRule() {
  try {
    return localStorage.getItem(SATA_RULE_KEY) === "all" ? "all" : "partial";
  } catch {
    return "partial";
  }
}
let SATA_RULE = readSataRule();
function scoreSata(item, answer, rule = SATA_RULE) {
  const key = item.correctIndices || [];
  const picked = Array.isArray(answer) ? answer.filter((n) => typeof n === "number" && n >= 0) : [];
  const hits = picked.filter((n) => key.includes(n)).length;
  const misses = picked.filter((n) => !key.includes(n)).length;
  const correctCount = key.length || 1;
  const credit = Math.max(0, hits - misses);
  const fraction = Math.min(1, credit / correctCount);
  const exact = hits === key.length && misses === 0;
  return {
    hits,
    misses,
    correctCount,
    credit,
    fraction,
    exact,
    correct: rule === "all" ? exact : fraction >= 0.5
  };
}
function isCorrect(item, answer) {
  if (answer == null) return false;
  const eq = (a, b) => a.length === b.length && [...a].sort().join(",") === [...b].sort().join(",");
  switch (item.itemType) {
    case "sata":
      return scoreSata(item, answer).correct;
    case "bowtie": {
      const buckets = bowtieBuckets(item);
      if (buckets.length && Array.isArray(answer)) {
        let slot = 0;
        return buckets.every((b) => {
          const got = [answer[slot], answer[slot + 1]].filter((x) => typeof x === "number" && x >= 0);
          slot += 2;
          return eq(got, b.correct);
        });
      }
      return Array.isArray(answer) && eq(answer.filter((x) => x >= 0), item.correctIndices);
    }
    case "highlight":
      return Array.isArray(answer) && eq(answer.filter((n) => typeof n === "number" && n >= 0), item.correctIndices);
    case "matrix": {
      const rows = matrixRows(item);
      return Array.isArray(answer) && rows.every((r, i) => answer[i] === r.correct);
    }
    default:
      return typeof answer === "number" && item.correctIndices.includes(answer);
  }
}
function sectionCounts(bank, track) {
  var _a;
  const map = /* @__PURE__ */ new Map();
  const pre = (_a = bank.counts) == null ? void 0 : _a[track];
  if (pre && !bank.items.length) {
    Object.entries(pre).forEach(([k, v]) => map.set(sectionMeta(track, k).id, v));
    return map;
  }
  bank.items.forEach((i) => {
    if (i.track !== track) return;
    const id = sectionMeta(track, i.section).id;
    map.set(id, (map.get(id) || 0) + 1);
  });
  return map;
}
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function Tilt({ children, className = "", max = 6 }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion()) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let raf = 0;
    const move = (e) => {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.transform = `perspective(900px) rotateX(${(-py * max).toFixed(2)}deg) rotateY(${(px * max).toFixed(2)}deg) translateY(-3px)`;
        el.style.setProperty("--mx", `${(e.clientX - r.left) / r.width * 100}%`);
        el.style.setProperty("--my", `${(e.clientY - r.top) / r.height * 100}%`);
      });
    };
    const leave = () => {
      cancelAnimationFrame(raf);
      el.style.transform = "";
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      cancelAnimationFrame(raf);
    };
  }, [max]);
  return /* @__PURE__ */ jsx("div", { ref, className: "tilt " + className, children });
}
function Bar({ pct, tone }) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setW(Math.max(0, Math.min(100, pct))));
    return () => cancelAnimationFrame(id);
  }, [pct]);
  return /* @__PURE__ */ jsx("div", { className: "bar" + (tone ? " " + tone : ""), role: "progressbar", "aria-valuenow": Math.round(pct), "aria-valuemin": 0, "aria-valuemax": 100, children: /* @__PURE__ */ jsx("i", { style: { width: `${w}%` } }) });
}
function Counter({ value, suffix = "", duration = 700 }) {
  const [n, setN] = useState(() => reducedMotion() ? value : 0);
  useEffect(() => {
    if (reducedMotion()) {
      setN(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (t) => {
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setN(value * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return /* @__PURE__ */ jsxs(Fragment, { children: [
    Math.round(n),
    suffix
  ] });
}
let webglProbe = null;
function webglAvailable() {
  if (typeof window === "undefined") return false;
  if (webglProbe !== null) return webglProbe;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    webglProbe = Boolean(gl);
    if (gl) {
      const lose = gl.getExtension("WEBGL_lose_context");
      if (lose) lose.loseContext();
    }
    return webglProbe;
  } catch {
    webglProbe = false;
    return false;
  }
}
const prefersReducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function detectTier() {
  if (typeof navigator === "undefined") return 2;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  if (coarse) return cores >= 8 && mem >= 6 ? 1 : 2;
  if (cores >= 8 && mem >= 8) return 0;
  if (cores >= 4 && mem >= 4) return 1;
  return 2;
}
const Heart3D = React.lazy(() => {
  try {
    performance.mark("ng:import-start");
  } catch (e) {
  }
  return import("./assets/Heart3D-CbeZB_xq.mjs").then((m) => {
    try {
      performance.mark("ng:import-done");
    } catch (e) {
    }
    return { default: m.Heart3D };
  });
});
function Heart() {
  const ref = useRef(null);
  const posterRef = useRef(null);
  const [mount3d, setMount3d] = useState(false);
  const [posterOnly, setPosterOnly] = useState(false);
  useEffect(() => {
    if (/(?:^|[?&])lite=1/.test(window.location.hash || window.location.search)) return;
    if (detectTier() === 2) {
      setPosterOnly(true);
      return;
    }
    let id = 0;
    let done = false;
    const start = () => {
      if (done) return;
      id = requestAnimationFrame(() => {
        if (!done) setMount3d(true);
      });
    };
    const onLoad = () => start();
    if (document.readyState === "complete") start();
    else window.addEventListener("load", onLoad, { once: true });
    return () => {
      done = true;
      window.removeEventListener("load", onLoad);
      cancelAnimationFrame(id);
    };
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion()) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let raf = 0;
    const move = (e) => {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.setProperty("--px", px.toFixed(3));
        el.style.setProperty("--py", py.toFixed(3));
      });
    };
    const leave = () => {
      el.style.setProperty("--px", "0");
      el.style.setProperty("--py", "0");
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerleave", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerleave", leave);
      cancelAnimationFrame(raf);
    };
  }, []);
  return /* @__PURE__ */ jsxs("div", { className: "heart-stage", ref, "aria-hidden": true, children: [
    /* @__PURE__ */ jsx("div", { className: "heart-halo", style: posterOnly ? { animation: "none" } : void 0 }),
    /* @__PURE__ */ jsxs("div", { className: "heart-3d", children: [
      /* @__PURE__ */ jsx(
        "img",
        {
          ref: posterRef,
          className: "heart-poster",
          src: "/nursegulf/models/heart-poster.webp",
          alt: "",
          decoding: "async"
        }
      ),
      mount3d && /* @__PURE__ */ jsx(React.Suspense, { fallback: null, children: /* @__PURE__ */ jsx(Heart3D, { onFirstFrame: () => {
        var _a;
        return (_a = posterRef.current) == null ? void 0 : _a.classList.add("is-gone");
      } }) })
    ] }),
    !posterOnly && /* @__PURE__ */ jsx("div", { className: "heart-sparks", children: Array.from({ length: 9 }).map((_, i) => /* @__PURE__ */ jsx("i", { style: { ["--i"]: i } }, i)) })
  ] });
}
const Strands = React.lazy(() => import("./assets/Strands-C4RcnbzE.mjs").then((m) => ({ default: m.Strands })));
function HeroHelix() {
  const [mount, setMount] = useState(false);
  useEffect(() => {
    if (/(?:^|[?&])lite=1/.test(window.location.hash || window.location.search)) return;
    const w = window;
    let id = 0;
    let done = false;
    const start = () => {
      if (done) return;
      done = true;
      id = w.requestIdleCallback ? w.requestIdleCallback(() => setMount(true), { timeout: 2500 }) : window.setTimeout(() => setMount(true), 700);
    };
    const onLoad = () => start();
    if (document.readyState === "complete") start();
    else window.addEventListener("load", onLoad, { once: true });
    return () => {
      done = true;
      window.removeEventListener("load", onLoad);
      if (w.cancelIdleCallback && w.requestIdleCallback) w.cancelIdleCallback(id);
      else window.clearTimeout(id);
    };
  }, []);
  if (!mount) return null;
  return /* @__PURE__ */ jsx(React.Suspense, { fallback: null, children: /* @__PURE__ */ jsx(Strands, {}) });
}
function HeroStat({ value, label, caption }) {
  const num = useRef(null);
  useEffect(() => {
    const el = num.current;
    if (!el) return;
    const settle = () => {
      el.textContent = String(value);
    };
    if (prefersReducedMotion() || performance.now() > 1600) {
      settle();
      return;
    }
    let raf = 0;
    const started = performance.now();
    const duration = 1500;
    const tick = (t) => {
      const p = Math.min(1, (t - started) / duration);
      const eased = 1 - Math.pow(1 - p, 4);
      el.textContent = String(Math.round(value * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
      else settle();
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return /* @__PURE__ */ jsxs("div", { className: "hero-stat", children: [
    /* @__PURE__ */ jsxs("div", { className: "hs-orb", children: [
      /* @__PURE__ */ jsx("span", { className: "hs-ring", "aria-hidden": true, children: Array.from({ length: 26 }).map((_, i) => /* @__PURE__ */ jsx("i", { style: { ["--i"]: i } }, i)) }),
      /* @__PURE__ */ jsxs("div", { className: "hs-disc", children: [
        /* @__PURE__ */ jsx("span", { className: "hs-label", children: label }),
        /* @__PURE__ */ jsx("b", { className: "hs-num", children: /* @__PURE__ */ jsx("span", { ref: num, children: value }) })
      ] })
    ] }),
    /* @__PURE__ */ jsx("p", { className: "hs-cap", children: caption })
  ] });
}
const APP = {
  books: {
    title: "Nursing textbooks, free to download · NurseGulf",
    desc: "Complete nursing textbooks with the licence stated on every card, free to download and open to anyone."
  },
  practice: {
    title: "Practice questions with a rationale for every option · NurseGulf",
    desc: "Practise in sets of ten across the SCFHS and NCLEX-RN content areas, with an explanation for every option and your misses kept in one place."
  },
  learn: {
    title: "Study: one screen per section · NurseGulf",
    desc: "The blueprint, the weights and the numbers behind each section, with the items that test it."
  },
  study: {
    title: "Study: one screen per section · NurseGulf",
    desc: "The blueprint, the weights and the numbers behind each section, with the items that test it.",
    /* /study/ is the word in the nav and the address people type; /learn/ is what the router pushes
       for it, so the duplicate points at the canonical one. */
    canonical: "learn"
  },
  mock: {
    title: "Mock exam: timed and blueprint-weighted · NurseGulf",
    desc: "A full timed simulation on the published blueprint, with the result, the areas that cost you marks and a review of every item."
  },
  cases: {
    title: "Case studies: clinical judgment in six steps · NurseGulf",
    desc: "Case sets in the same six-step format as the exam, each screen scored the way the real client scores it."
  },
  mistakes: {
    title: "Mistakes · NurseGulf",
    desc: "The items you have missed, with the explanation you were shown the first time.",
    noindex: true
  },
  progress: {
    title: "Analytics: where you stand on the exam blueprint · NurseGulf",
    desc: "Readiness against the published exam blueprint, the areas costing you marks, and the honest limits of the number.",
    noindex: true
  },
  results: {
    title: "Your result · NurseGulf",
    desc: "The score for the attempt you just finished, and a review of every item.",
    noindex: true
  },
  exam: {
    title: "Exam in progress · NurseGulf",
    desc: "A timed attempt. Nothing here is meant to be reached by a link.",
    noindex: true
  },
  diplomas: {
    title: "Professional diplomas · NurseGulf",
    desc: "Nursing diplomas and postgraduate programmes from the site's own feed, with the awarding body, the cost and the deadline."
  },
  credits: {
    title: "Credits: what NurseGulf is built on · NurseGulf",
    desc: "The 3D anatomy models, the typefaces and the interface icons, with the licence each one comes under."
  },
  cv: {
    title: "CV check: what your CV already proves · NurseGulf",
    desc: "Your CV read against what the postings in this feed actually ask for, and against the SCFHS classification file, with every gap named and sourced."
  },
  interview: {
    title: "Hospital interview questions, with the answer explained · NurseGulf",
    desc: "What each hospital asks at interview, by hospital and country: the questions with the reasoning behind the right answer, the official hiring route, and where every item came from."
  },
  documents: {
    title: "Official forms and documents by country · NurseGulf",
    desc: "The forms a nurse has to print, sign and hand in, by country: licensure, exam, immigration, employment, leave. Fetched from the authority that publishes each one, served here, dated."
  },
  sim: {
    title: "ICU simulator: a virtual patient in the bed · NurseGulf",
    desc: "A simulated ICU patient whose monitor is computed from physiology, with the drug cupboard, the pump and the line, and every dose cited to its label."
  }
};
const sectionName = (id) => {
  var _a;
  return ((_a = SECTIONS.find((s) => s.id === id)) == null ? void 0 : _a.name) || "";
};
function appPathMeta(path) {
  const clean = path.replace(/^\/+|\/+$/g, "");
  if (!clean) return null;
  const [head, arg] = clean.split("/");
  if (head === "practice" || head === "learn") {
    if (!arg) return APP[head] || null;
    if (head === "practice" && arg === "all") {
      const base2 = APP.practice;
      return base2 ? { ...base2, canonical: "practice" } : null;
    }
    const name = sectionName(arg);
    if (!name) return null;
    return head === "practice" ? {
      title: `${name} practice questions · NurseGulf`,
      desc: `${name} items from the bank, in sets of ten, with an explanation for every option.`
    } : {
      title: `${name}: the section, its weights and its items · NurseGulf`,
      desc: `What ${name} covers on the blueprint, how heavily it is weighted, and the items that test it.`
    };
  }
  if (arg) return null;
  return APP[head] || null;
}
const BASE$4 = "/nursegulf/";
function SiteFooter() {
  return /* @__PURE__ */ jsx("footer", { className: "foot", children: /* @__PURE__ */ jsxs("div", { className: "foot-in", children: [
    /* @__PURE__ */ jsxs("a", { className: "foot-brand", href: BASE$4, children: [
      /* @__PURE__ */ jsx("span", { className: "foot-mark", "aria-hidden": "true", children: /* @__PURE__ */ jsxs("svg", { width: "17", height: "17", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.1", strokeLinecap: "round", strokeLinejoin: "round", children: [
        /* @__PURE__ */ jsx("path", { d: "M19.5 13.572l-7.5 7.428l-2.896 -2.868m-6.117 -8.104a5 5 0 0 1 9.013 -3.022a5 5 0 1 1 7.5 6.572" }),
        /* @__PURE__ */ jsx("path", { d: "M3 13h2l2 3l2 -6l1 3h3" })
      ] }) }),
      /* @__PURE__ */ jsx("span", { className: "foot-name", children: "NurseGulf" })
    ] }),
    /* @__PURE__ */ jsx("p", { className: "foot-line", children: "Nursing exam practice for the Gulf and NCLEX tracks. Progress stays on this device." }),
    /* @__PURE__ */ jsx("p", { className: "foot-founder", children: "Abdullah Hassan — Founder & CEO, NurseGulf" }),
    /* @__PURE__ */ jsxs("nav", { className: "foot-links", "aria-label": "Site", children: [
      /* @__PURE__ */ jsx("a", { href: `${BASE$4}privacy.html`, children: "Privacy" }),
      /* @__PURE__ */ jsx("a", { href: `${BASE$4}credits/`, children: "Credits" })
    ] })
  ] }) });
}
const CSS = `
.ng-simboot{
  position:fixed;inset:0;z-index:2147482000;
  display:flex;align-items:center;justify-content:center;
  background:#070d10;overflow:hidden;
  contain:layout paint style;
  font-family:inherit;color:var(--c-ink,#dceef2);
  -webkit-font-smoothing:antialiased;-webkit-tap-highlight-color:transparent;
  cursor:default;
}
/* the light the monitor throws into the room, not a halo stuck on the trace */
.ng-simboot::before{
  content:'';position:absolute;inset:-20%;pointer-events:none;
  background:radial-gradient(58% 40% at 50% 48%,rgba(19,148,135,.17),rgba(19,148,135,.05) 54%,transparent 76%);
}
.ng-simboot::after{
  content:'';position:absolute;inset:0;pointer-events:none;
  background:radial-gradient(120% 90% at 50% 50%,transparent 46%,rgba(3,7,9,.55) 100%);
}
.ng-simboot-stack{
  position:relative;width:100%;max-width:720px;
  display:flex;flex-direction:column;align-items:center;
  padding:0 0 max(8px,env(safe-area-inset-bottom,0px));
  /* the field is up instantly; the trace rises the last few pixels into place,
     so an overlay that lives 150ms reads as a fade rather than a flash */
  animation:ng-simboot-rise .22s ease-out both;
}
.ng-simboot-kick{
  margin:0 0 clamp(18px,4.4vh,30px);
  font-size:10px;line-height:1;font-weight:700;
  letter-spacing:.34em;text-transform:uppercase;
  color:var(--c-ink-3,#7f979b);
}
.ng-simboot-strip{
  position:relative;width:100%;
  -webkit-mask-image:linear-gradient(90deg,transparent,#000 13%,#000 87%,transparent);
  mask-image:linear-gradient(90deg,transparent,#000 13%,#000 87%,transparent);
}
/* the monitor's own paper: 1mm and 5mm, at the two lowest opacities that still
   read on a phone in daylight */
.ng-simboot-grid{
  position:absolute;inset:0;pointer-events:none;
  background-image:
    linear-gradient(rgba(45,212,191,.05) 1px,transparent 1px),
    linear-gradient(90deg,rgba(45,212,191,.05) 1px,transparent 1px),
    linear-gradient(rgba(45,212,191,.09) 1px,transparent 1px),
    linear-gradient(90deg,rgba(45,212,191,.09) 1px,transparent 1px);
  background-size:12px 12px,12px 12px,60px 60px,60px 60px;
  -webkit-mask-image:linear-gradient(180deg,transparent,#000 16%,#000 84%,transparent);
  mask-image:linear-gradient(180deg,transparent,#000 16%,#000 84%,transparent);
}
.ng-simboot-row{
  position:relative;display:flex;width:256%;
  will-change:transform;
  animation:ng-simboot-scroll 3.2s linear infinite;
}
.ng-simboot-row svg{display:block;flex:0 0 50%;width:50%;height:auto}
.ng-simboot-glow{fill:none;stroke:rgba(45,212,191,.07);stroke-width:14;stroke-linecap:round;stroke-linejoin:round}
.ng-simboot-mid{fill:none;stroke:rgba(45,212,191,.22);stroke-width:3.6;stroke-linecap:round;stroke-linejoin:round}
.ng-simboot-line{fill:none;stroke:#b6fff2;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.ng-simboot-label{
  display:flex;align-items:center;gap:10px;
  margin:clamp(16px,3.6vh,26px) 0 0;
  font-size:15px;line-height:1.3;font-weight:600;letter-spacing:.004em;
  color:var(--c-ink,#dceef2);
}
.ng-simboot-dot{
  width:7px;height:7px;border-radius:50%;flex:none;
  background:var(--c-accent-bright,#2dd4bf);
  box-shadow:0 0 0 3px rgba(45,212,191,.13),0 0 12px rgba(45,212,191,.55);
  animation:ng-simboot-pulse 1.6s ease-in-out infinite;
}
@keyframes ng-simboot-scroll{
  from{transform:translate3d(0,0,0)}
  to{transform:translate3d(-50%,0,0)}
}
@keyframes ng-simboot-pulse{
  0%,100%{opacity:.4;transform:scale(.82)}
  50%{opacity:1;transform:scale(1)}
}
@keyframes ng-simboot-rise{
  from{opacity:0;transform:translate3d(0,5px,0)}
  to{opacity:1;transform:translate3d(0,0,0)}
}
/* the frame left behind when React removes the overlay: the same picture, one
   fade, with its moving parts held where they were */
.ng-simboot-ghost{animation:ng-simboot-out .24s ease-out both;pointer-events:none}
/* the words go first so they are never read over the words underneath, and the
   field follows them out */
.ng-simboot-ghost .ng-simboot-stack{animation:ng-simboot-fade .14s ease-in both}
.ng-simboot-ghost .ng-simboot-row,.ng-simboot-ghost .ng-simboot-dot{animation-play-state:paused !important}
@keyframes ng-simboot-out{to{opacity:0}}
@keyframes ng-simboot-fade{from{opacity:1}to{opacity:0}}
@media (prefers-reduced-motion: reduce){
  .ng-simboot-stack,.ng-simboot-row,.ng-simboot-dot{animation:none}
  .ng-simboot-ghost{animation:none}
}
`;
const STYLE_ID = "ng-simboot-css";
function installStyles() {
  if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = CSS;
  const parent = document.head || document.documentElement;
  if (parent) parent.appendChild(style);
  else document.addEventListener("DOMContentLoaded", installStyles, { once: true });
}
installStyles();
DRUGS.map((d) => ({
  id: d.id,
  name: d.name,
  accepts: ["cupboard", "pumpA", "pumpB"],
  requires: ["cannula", "line"],
  place: () => {
  },
  remove: (s) => s.stopPump(d.id)
}));
React.lazy(() => import("./assets/Exam-BQXadGm2.mjs").then((m) => ({ default: m.Exam })));
React.lazy(() => import("./assets/SnleExam-ayXfUhqx.mjs").then((m) => ({ default: m.SnleExam })));
React.lazy(() => import("./assets/NclexExam-BU59Czak.mjs"));
React.lazy(() => import("./assets/Review-CjyEiteF.mjs").then((m) => ({ default: m.Review })));
React.lazy(() => import("./assets/Jobs-CaER9ydb.mjs").then((m) => ({ default: m.Jobs })));
React.lazy(() => import("./assets/Cv-DxlYNfGk.mjs").then((m) => ({ default: m.Cv })));
React.lazy(() => import("./assets/Scholarships-NQu7IdY6.mjs").then((m) => ({ default: m.Scholarships })));
React.lazy(() => Promise.resolve().then(() => Books$1).then((m) => ({ default: m.Books })));
React.lazy(() => import("./assets/Courses-EQgh_8Mh.mjs").then((m) => ({ default: m.Courses })));
React.lazy(() => Promise.resolve().then(() => Documents$1).then((m) => ({ default: m.Documents })));
React.lazy(() => Promise.resolve().then(() => Interview$1).then((m) => ({ default: m.Interview })));
React.lazy(() => import("./assets/BgLayer-CE3jG1as.mjs"));
const ICONS = {
  stethoscope: IconStethoscope,
  baby: IconBabyCarriage,
  heart: IconHeart,
  users: IconUsers,
  pill: IconPill,
  activity: IconActivity,
  shield: IconShieldCheck,
  alert: IconAlertTriangle,
  brain: IconBrain,
  leaf: IconLeaf,
  droplet: IconDroplet,
  target: IconTarget,
  layers: IconLayersLinked,
  book: IconBook,
  notes: IconNotes,
  chart: IconChartBar,
  check: IconListCheck
};
const Icon = ({ name, size = 20 }) => {
  const C = ICONS[name] || IconBook;
  return /* @__PURE__ */ jsx(C, { size, stroke: 1.8 });
};
const trackTotal = (bank, track) => bank.totals && typeof bank.totals[track] === "number" ? bank.totals[track] : bank.items.filter((i) => i.track === track).length;
function SignInEntry({ where, onDone }) {
  const [session, setSession] = useState(null);
  useEffect(() => {
    const read = () => {
      const a = window.NurseGulfAuth;
      setSession(a && a.getSession ? a.getSession() : null);
    };
    read();
    const id = setInterval(read, 1500);
    return () => clearInterval(id);
  }, []);
  if (session) return null;
  const open = () => {
    if (onDone) onDone();
    const a = window.NurseGulfAuth;
    if (a && a.open) {
      a.open("signin");
      return;
    }
    const load = window.__ngLoadAuth;
    if (load) load().then(() => {
      const b = window.NurseGulfAuth;
      if (b && b.open) b.open("signin");
    });
  };
  if (where === "sheet") {
    return /* @__PURE__ */ jsxs("div", { className: "more-group", children: [
      /* @__PURE__ */ jsx("h4", { children: "Account" }),
      /* @__PURE__ */ jsxs("button", { className: "more-item signin-sheet", onClick: open, children: [
        /* @__PURE__ */ jsx("span", { className: "more-ic", children: /* @__PURE__ */ jsx(IconUser, { size: 18, stroke: 1.8 }) }),
        /* @__PURE__ */ jsx("span", { className: "more-txt", children: /* @__PURE__ */ jsx("b", { children: "Sign in" }) }),
        /* @__PURE__ */ jsx(IconChevronRight, { size: 16, stroke: 2 })
      ] })
    ] });
  }
  return /* @__PURE__ */ jsx("button", { className: "signin-link", onClick: open, children: "Sign in" });
}
class RouteBoundary extends React.Component {
  constructor() {
    super(...arguments);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return /* @__PURE__ */ jsxs("div", { className: "card pad", role: "alert", children: [
        /* @__PURE__ */ jsx("h3", { children: "This page could not load" }),
        /* @__PURE__ */ jsx("p", { className: "sub", children: "The rest of the site is fine. Reload the page, or pick another section from the menu." }),
        /* @__PURE__ */ jsx("button", { className: "btn p", onClick: () => location.reload(), children: "Reload the page" })
      ] });
    }
    return this.props.children;
  }
}
function Home({ bank, track, setTrack, go, counts, store }) {
  var _a;
  const spec = SPECS[track];
  const sections = trackSections(track);
  const total = trackTotal(bank, track);
  const standaloneTotal = typeof ((_a = bank.standalone) == null ? void 0 : _a[track]) === "number" ? bank.standalone[track] : total;
  const caseTotal = Math.max(0, total - standaloneTotal);
  const last = store.last;
  return /* @__PURE__ */ jsxs(Fragment, { children: [
    /* @__PURE__ */ jsxs("section", { className: "hero", children: [
      /* @__PURE__ */ jsx(HeroHelix, {}),
      /* @__PURE__ */ jsx(Heart, {}),
      /* @__PURE__ */ jsxs("div", { className: "hero-copy", children: [
        /* @__PURE__ */ jsxs("span", { className: "eyebrow", children: [
          /* @__PURE__ */ jsx("span", { className: "dot" }),
          track === "gulf" ? "Saudi SNLE · Gulf licensing" : "NCLEX-RN · 2026 test plan"
        ] }),
        /* @__PURE__ */ jsxs("h1", { children: [
          "Practise on the blueprint. ",
          /* @__PURE__ */ jsx("em", { children: "Understand every answer." })
        ] }),
        /* @__PURE__ */ jsx("p", { className: "lead", children: track === "gulf" ? "A question bank for the Saudi Nursing Licensure Examination, built around the SCFHS published content shares, with an explanation for every option." : "An NCLEX-RN bank built around the 2026 test plan, including clinical-judgment case studies in the same six-step format as the exam." }),
        /* @__PURE__ */ jsxs("div", { className: "hero-actions", children: [
          /* @__PURE__ */ jsxs("button", { className: "btn p", "data-gate": "", onClick: () => go("practice", "all"), children: [
            "Start practising ",
            /* @__PURE__ */ jsx(IconArrowRight, { size: 18 })
          ] }),
          /* @__PURE__ */ jsx("button", { className: "btn s", "data-gate": "", onClick: () => go("mock"), children: "Take a mock exam" })
        ] }),
        /* @__PURE__ */ jsxs("p", { className: "hero-signin", children: [
          "Already have an account? ",
          /* @__PURE__ */ jsx(SignInEntry, {})
        ] })
      ] }),
      /* @__PURE__ */ jsx(
        HeroStat,
        {
          value: total,
          label: "Items in the bank",
          caption: track === "gulf" ? `Across four nursing areas${caseTotal ? `, including ${caseTotal} case-study items` : ""}, with an explanation for every option.` : `Across nine NCLEX categories${caseTotal ? `, including ${caseTotal} case-study items` : ""}, with an explanation for every option.`
        }
      ),
      /* @__PURE__ */ jsxs("div", { className: "hero-cards", children: [
        /* @__PURE__ */ jsxs(Tilt, { className: "card pad glow preview", max: 7, children: [
          /* @__PURE__ */ jsxs("div", { className: "qtop", children: [
            /* @__PURE__ */ jsx("span", { className: "tag teal", children: spec.name }),
            /* @__PURE__ */ jsx("span", { children: spec.adaptive ? "Computer adaptive" : "Fixed length" })
          ] }),
          /* @__PURE__ */ jsx("ul", { className: "facts", children: spec.facts.map((f) => /* @__PURE__ */ jsxs("li", { children: [
            /* @__PURE__ */ jsx(IconCheck, { size: 15 }),
            f
          ] }, f)) }),
          /* @__PURE__ */ jsxs("p", { className: "note", children: [
            "Source: ",
            spec.source.label
          ] })
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "card pad hc-blueprint", children: [
          /* @__PURE__ */ jsxs("div", { className: "qtop", children: [
            /* @__PURE__ */ jsx("span", { className: "tag teal", children: "Content shares" }),
            /* @__PURE__ */ jsxs("span", { children: [
              sections.length,
              " areas"
            ] })
          ] }),
          /* @__PURE__ */ jsx("div", { className: "hc-bar", role: "img", "aria-label": sections.map((s) => `${s.name} ${s.weight}%`).join(", "), children: sections.map((s, i) => /* @__PURE__ */ jsx("i", { className: "hc-seg s" + i % 4, style: { flexGrow: s.weight } }, s.id)) }),
          /* @__PURE__ */ jsx("ul", { className: "hc-legend", children: [...sections].sort((a, b) => b.weight - a.weight).slice(0, 4).map((s) => /* @__PURE__ */ jsxs("li", { children: [
            /* @__PURE__ */ jsx("i", { className: "hc-sw s" + sections.indexOf(s) % 4 }),
            s.short,
            /* @__PURE__ */ jsxs("b", { children: [
              s.weight,
              "%"
            ] })
          ] }, s.id)) }),
          /* @__PURE__ */ jsx("p", { className: "note", children: track === "gulf" ? "SCFHS SNLE content shares" : "NCLEX-RN 2026 test plan shares" })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ jsxs("section", { className: "sec", children: [
      /* @__PURE__ */ jsx("div", { className: "sec-head", children: /* @__PURE__ */ jsx("h2", { children: "What the exam covers" }) }),
      /* @__PURE__ */ jsx("p", { className: "sec-note", children: track === "gulf" ? "Saudi Nursing Licensure Examination, by nursing area." : "NCLEX-RN 2026 test plan, by category." }),
      /* @__PURE__ */ jsxs("div", { className: "card pad", children: [
        sections.map((s) => {
          const n = counts.get(s.id) || 0;
          const shown = s.weight;
          return /* @__PURE__ */ jsxs("div", { className: "brow", children: [
            /* @__PURE__ */ jsxs("div", { className: "meta", children: [
              /* @__PURE__ */ jsx("b", { children: s.name }),
              /* @__PURE__ */ jsxs("span", { children: [
                s.range ? `${s.range[0]}–${s.range[1]}%` : `${s.weight}%`,
                " · ",
                n,
                " items"
              ] })
            ] }),
            /* @__PURE__ */ jsx(Bar, { pct: shown / 40 * 100 })
          ] }, s.id);
        }),
        /* @__PURE__ */ jsxs("p", { className: "note", children: [
          "Source: ",
          /* @__PURE__ */ jsx("a", { href: spec.source.url, target: "_blank", rel: "noreferrer", children: spec.source.label })
        ] })
      ] })
    ] }),
    last && /* @__PURE__ */ jsx("section", { className: "sec", children: /* @__PURE__ */ jsxs("div", { className: "card pad resume", children: [
      /* @__PURE__ */ jsxs("div", { children: [
        /* @__PURE__ */ jsx("span", { className: "tag teal", children: "Continue" }),
        /* @__PURE__ */ jsx("h3", { children: sectionMeta(last.track, last.section).name })
      ] }),
      /* @__PURE__ */ jsxs("button", { className: "btn p", "data-gate": "", onClick: () => go("practice", last.section), children: [
        "Continue ",
        /* @__PURE__ */ jsx(IconArrowRight, { size: 18 })
      ] })
    ] }) }),
    /* @__PURE__ */ jsx("section", { className: "sec", children: /* @__PURE__ */ jsxs("div", { className: "grid-t", children: [
      /* @__PURE__ */ jsxs("button", { className: "topic", onClick: () => go("jobs"), children: [
        /* @__PURE__ */ jsxs("div", { className: "top", children: [
          /* @__PURE__ */ jsx("div", { className: "ic", children: /* @__PURE__ */ jsx(IconBriefcase, { size: 20, stroke: 1.8 }) }),
          /* @__PURE__ */ jsx("span", { className: "tag", children: "Jobs" })
        ] }),
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("h3", { children: "Nursing vacancies by country" }),
          /* @__PURE__ */ jsx("p", { children: "Open postings from the boards the feed reads, grouped by the country they are in." })
        ] }),
        /* @__PURE__ */ jsxs("span", { className: "topic-go", children: [
          "Browse jobs ",
          /* @__PURE__ */ jsx(IconChevronRight, { size: 16 })
        ] })
      ] }),
      /* @__PURE__ */ jsxs("button", { className: "topic", onClick: () => go("scholarships"), children: [
        /* @__PURE__ */ jsxs("div", { className: "top", children: [
          /* @__PURE__ */ jsx("div", { className: "ic", children: /* @__PURE__ */ jsx(IconSchool, { size: 20, stroke: 1.8 }) }),
          /* @__PURE__ */ jsx("span", { className: "tag", children: "Scholarships" })
        ] }),
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("h3", { children: "Scholarships and master’s programmes" }),
          /* @__PURE__ */ jsx("p", { children: "Funding for a master’s or a PhD, with what each one actually covers." })
        ] }),
        /* @__PURE__ */ jsxs("span", { className: "topic-go", children: [
          "Browse funding ",
          /* @__PURE__ */ jsx(IconChevronRight, { size: 16 })
        ] })
      ] })
    ] }) }),
    /* @__PURE__ */ jsxs("section", { className: "sec", children: [
      /* @__PURE__ */ jsxs("div", { className: "sec-head", children: [
        /* @__PURE__ */ jsx("h2", { children: "Sections" }),
        /* @__PURE__ */ jsxs("button", { className: "btn g", onClick: () => go("learn"), children: [
          "Study sheets ",
          /* @__PURE__ */ jsx(IconChevronRight, { size: 16 })
        ] })
      ] }),
      /* @__PURE__ */ jsx("div", { className: "grid-t", children: sections.slice(0, 6).map((s) => /* @__PURE__ */ jsxs("button", { className: "topic", onClick: () => go("practice", s.id), children: [
        /* @__PURE__ */ jsxs("div", { className: "top", children: [
          /* @__PURE__ */ jsx("div", { className: "ic", children: /* @__PURE__ */ jsx(Icon, { name: s.icon }) }),
          /* @__PURE__ */ jsxs("span", { className: "tag", children: [
            counts.get(s.id) || 0,
            " items"
          ] })
        ] }),
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("h3", { children: s.name }),
          /* @__PURE__ */ jsx("p", { children: s.blurb })
        ] })
      ] }, s.id)) })
    ] })
  ] });
}
SECTIONS.filter((s) => s.track === "gulf").map((s) => ({ id: s.id, weight: s.weight }));
const BASE$3 = "/nursegulf/";
const COUNTRY_ORDER$1 = ["Egypt", "Saudi Arabia", "United Arab Emirates", "United States"];
const PURPOSE_LABEL = {
  licensure: "Licensure",
  exam: "Exam registration",
  immigration: "Immigration and visa",
  employment: "Employment",
  leave: "Leave and insurance",
  academic: "Academic and training",
  clinical: "Clinical and ward paperwork",
  travel: "Travel and access"
};
const PURPOSE_ORDER = Object.keys(PURPOSE_LABEL);
const purposeLabel = (p) => PURPOSE_LABEL[p] || "Other";
const purposeRank = (p) => {
  const i = PURPOSE_ORDER.indexOf(p);
  return i < 0 ? PURPOSE_ORDER.length : i;
};
const downloadable = (d) => !d.link_only && (d.status === "ok" || d.status === "unverified") && !!d.download;
const fmtSize = (bytes) => bytes ? `${Math.round(bytes / 1024)} KB` : "";
const fmtKind = (ct) => {
  const t = (ct || "").toLowerCase();
  if (t.includes("word")) return "Word";
  if (t.includes("excel") || t.includes("spreadsheet")) return "Excel";
  if (t.includes("pdf")) return "PDF";
  return "File";
};
const fmtChecked = (iso) => {
  if (!iso) return "not checked yet";
  const d = new Date(iso);
  if (Number.isNaN(+d)) return "not checked yet";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};
const hostOf$1 = (url) => {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
};
async function loadDocuments() {
  let res;
  try {
    res = await fetch(BASE$3 + "documents/manifest.json", { cache: "no-store" });
  } catch {
    return { kind: "missing" };
  }
  if (res.status === 404) return { kind: "missing" };
  if (!res.ok) return { kind: "error", detail: `The manifest answered with HTTP ${res.status}.` };
  let raw;
  try {
    raw = await res.json();
  } catch {
    return { kind: "error", detail: "The manifest file is not readable as JSON." };
  }
  if (!raw || !Array.isArray(raw.documents)) {
    return { kind: "error", detail: "The manifest loaded but has no documents list." };
  }
  return {
    kind: "ok",
    /* A row with status 'link' is a document the publisher will not let a script read: there is no
       copy here, so the card must not offer a download. Derived here as well as in the build so the
       two paths cannot disagree. */
    documents: raw.documents.map((d) => ({ ...d, link_only: d.link_only ?? d.status === "link" })),
    counts: raw.counts || {},
    probeAt: String(raw.probe_at || raw.generated_at || "")
  };
}
function countryGroups(documents) {
  const present = Array.from(new Set(documents.map((d) => d.country || "Other")));
  const ordered = COUNTRY_ORDER$1.filter((c) => present.includes(c));
  const rest = present.filter((c) => !COUNTRY_ORDER$1.includes(c)).sort();
  return [...ordered, ...rest];
}
const BASE$2 = "/nursegulf/";
const fileHref = (doc) => {
  const d = doc.download || "";
  if (/^https?:/i.test(d)) return d;
  return BASE$2 + "documents/" + d.replace(/^\.?\//, "");
};
const Button = ({ doc }) => {
  const [go, setGo] = useState(false);
  const timer = useRef(void 0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const press = useCallback(() => {
    if (go) return;
    setGo(true);
    timer.current = window.setTimeout(() => setGo(false), 460);
  }, [go]);
  const size = fmtSize(doc.bytes);
  return /* @__PURE__ */ jsxs(
    "a",
    {
      className: go ? "doc-btn is-go" : "doc-btn",
      href: fileHref(doc),
      download: doc.filename || void 0,
      onClick: press,
      children: [
        "Download",
        /* @__PURE__ */ jsxs("span", { className: "doc-btn-meta", children: [
          " · ",
          fmtKind(doc.content_type),
          " · ",
          size
        ] })
      ]
    }
  );
};
const Card$1 = ({ doc }) => {
  const rows = [
    ["Issued by", doc.authority || ""],
    ["Country", doc.country || ""],
    ["Version", doc.version || ""],
    ["Checked", fmtChecked(doc.last_verified)],
    ["File", [fmtKind(doc.content_type), fmtSize(doc.bytes)].filter(Boolean).join(" · ")],
    ["Source", /* @__PURE__ */ jsx("a", { href: doc.url, target: "_blank", rel: "noopener noreferrer", children: hostOf$1(doc.url) || doc.url })]
  ];
  const shown = rows.filter(([, v]) => v);
  return (
    /* A stable address per document, so a pathway step can send a reader to the exact card
       instead of the top of a long page: /documents/#d-<id>. */
    /* @__PURE__ */ jsxs("article", { className: "doc-card", id: "d-" + doc.id, children: [
      /* @__PURE__ */ jsx("h4", { className: "doc-title", children: doc.title }),
      doc.link_only ? (
        /* No mirrored copy: the publisher refuses automated fetches. The control says where the file
           opens rather than offering a download that would fail. */
        /* @__PURE__ */ jsxs("a", { className: "doc-btn doc-btn-out", href: doc.url, target: "_blank", rel: "noopener noreferrer", children: [
          "Open on ",
          hostOf$1(doc.url)
        ] })
      ) : downloadable(doc) ? /* @__PURE__ */ jsx(Button, { doc }) : /* @__PURE__ */ jsx("p", { className: "doc-off", children: doc.status === "changed" ? "Taken down: the publisher now serves a different file at this address." : doc.status === "missing" ? "Taken down: this address no longer serves the document." : doc.status === "retired" ? "This edition has been replaced and is no longer published." : "Not mirrored yet." }),
      doc.status === "unverified" && /* @__PURE__ */ jsxs("p", { className: "doc-soft", children: [
        "We could not reach the publisher on the last sweep. The copy above is the one we read on ",
        fmtChecked(doc.last_verified),
        "."
      ] }),
      /* @__PURE__ */ jsxs("details", { className: "doc-more", children: [
        /* @__PURE__ */ jsx("summary", { children: "Details" }),
        /* @__PURE__ */ jsx("dl", { children: shown.map(([k, v]) => /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("dt", { children: k }),
          /* @__PURE__ */ jsx("dd", { children: v })
        ] }, k)) })
      ] })
    ] })
  );
};
const Documents = () => {
  const [state, setState] = useState({
    kind: "ok",
    documents: DOCUMENTS_SNAPSHOT.documents,
    counts: DOCUMENTS_SNAPSHOT.counts,
    probeAt: DOCUMENTS_SNAPSHOT.probe_at
  });
  const [query, setQuery] = useState("");
  const load = useCallback(() => {
    loadDocuments().then((next) => {
      if (next.kind === "ok") setState(next);
    });
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    const m = /^#d-(.+)$/.exec(window.location.hash);
    if (!m) return;
    const el = document.getElementById("d-" + m[1]);
    if (!el) return;
    const timers = [];
    const go = () => {
      const top = el.getBoundingClientRect().top;
      if (Math.abs(top) > 8) el.scrollIntoView({ block: "start" });
    };
    for (const ms of [0, 350, 900, 1600, 2600]) timers.push(window.setTimeout(go, ms));
    const onHash = () => {
      if (window.location.hash === "#d-" + m[1]) go();
    };
    window.addEventListener("hashchange", onHash);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener("hashchange", onHash);
    };
  }, []);
  const documents = state.kind === "ok" ? state.documents : [];
  const q = query.trim().toLowerCase();
  const matches = useMemo(
    () => documents.filter((d) => !q || `${d.title} ${d.authority || ""} ${d.country} ${d.line || ""} ${purposeLabel(d.purpose)}`.toLowerCase().includes(q)),
    [documents, q]
  );
  const forms = matches.filter((d) => (d.section || "forms") !== "guides");
  const guides = matches.filter((d) => d.section === "guides");
  const countries = countryGroups(forms);
  const total = state.kind === "ok" ? state.documents.length : 0;
  const verified = state.kind === "ok" ? state.counts.ok || 0 : 0;
  const links = state.kind === "ok" ? state.counts.link || 0 : 0;
  return /* @__PURE__ */ jsxs("div", { className: "doc-wrap", children: [
    /* @__PURE__ */ jsxs("header", { className: "doc-head", children: [
      /* @__PURE__ */ jsx("span", { className: "doc-kicker", children: "Documents" }),
      /* @__PURE__ */ jsx("h1", { children: "Every official form, ready to print" }),
      /* @__PURE__ */ jsx("p", { className: "doc-lede", children: "The forms a nurse actually has to print, sign and hand in, fetched from the authority that publishes each one and served from this site. Print it, fill it in, hand it over." }),
      state.kind === "ok" && /* @__PURE__ */ jsxs("p", { className: "doc-stamp", children: [
        total,
        " documents · ",
        verified,
        " verified",
        links ? ` · ${links} open on the publisher's site` : "",
        " · last sweep ",
        fmtChecked(state.probeAt)
      ] })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "doc-tools", children: [
      /* @__PURE__ */ jsxs("label", { className: "doc-search", children: [
        /* @__PURE__ */ jsx(IconSearch, { size: 16, stroke: 1.9 }),
        /* @__PURE__ */ jsx(
          "input",
          {
            type: "search",
            value: query,
            onChange: (e) => setQuery(e.target.value),
            placeholder: "Search by form, authority or purpose",
            "aria-label": "Search by form, authority or purpose"
          }
        ),
        query && /* @__PURE__ */ jsx("button", { type: "button", className: "doc-clear", onClick: () => setQuery(""), "aria-label": "Clear the search", children: /* @__PURE__ */ jsx(IconX, { size: 15, stroke: 2 }) })
      ] }),
      /* @__PURE__ */ jsx("nav", { className: "doc-chips", "aria-label": "Countries", children: countryGroups(documents).map((c) => /* @__PURE__ */ jsx("a", { href: `#doc-${c.replace(/[^a-z]+/gi, "-").toLowerCase()}`, children: c }, c)) })
    ] }),
    state.kind === "loading" && /* @__PURE__ */ jsx("p", { className: "doc-note", children: "Loading the catalogue…" }),
    state.kind === "missing" && /* @__PURE__ */ jsx("p", { className: "doc-note", children: "The catalogue has not been published yet." }),
    state.kind === "error" && /* @__PURE__ */ jsxs("p", { className: "doc-note", children: [
      /* @__PURE__ */ jsx(IconAlertTriangle, { size: 15, stroke: 1.9 }),
      " ",
      state.detail
    ] }),
    state.kind === "ok" && !matches.length && /* @__PURE__ */ jsx("p", { className: "doc-note", children: "No form matches that name. Try the authority instead: SCFHS, NOSI, IRS, a state board." }),
    state.kind === "ok" && query.trim() && matches.length > 0 && /* @__PURE__ */ jsxs("p", { className: "doc-note", children: [
      matches.length,
      " of ",
      total,
      ' forms match "',
      query,
      '"'
    ] }),
    countries.map((country) => {
      const rows = forms.filter((d) => (d.country || "Other") === country);
      const purposes = Array.from(new Set(rows.map((d) => d.purpose || "licensure"))).sort((a, b) => purposeRank(a) - purposeRank(b));
      return /* @__PURE__ */ jsxs("section", { className: "doc-country", id: `doc-${country.replace(/[^a-z]+/gi, "-").toLowerCase()}`, children: [
        /* @__PURE__ */ jsx("h2", { children: country }),
        /* @__PURE__ */ jsxs("p", { className: "doc-count", children: [
          rows.length,
          " document",
          rows.length === 1 ? "" : "s"
        ] }),
        purposes.map((p) => /* @__PURE__ */ jsxs("section", { className: "doc-group", children: [
          /* @__PURE__ */ jsx("h3", { children: purposeLabel(p) }),
          /* @__PURE__ */ jsx("div", { className: "doc-grid", children: rows.filter((d) => (d.purpose || "licensure") === p).sort((a, b) => a.title.localeCompare(b.title)).map((d) => /* @__PURE__ */ jsx(Card$1, { doc: d }, d.id)) })
        ] }, p))
      ] }, country);
    }),
    guides.length > 0 && /* @__PURE__ */ jsxs("section", { className: "doc-country", id: "doc-guides", children: [
      /* @__PURE__ */ jsx("h2", { children: "Guides and reference" }),
      /* @__PURE__ */ jsxs("p", { className: "doc-count", children: [
        guides.length,
        " document",
        guides.length === 1 ? "" : "s"
      ] }),
      /* @__PURE__ */ jsx("div", { className: "doc-grid", children: guides.slice().sort((a, b) => a.title.localeCompare(b.title)).map((d) => /* @__PURE__ */ jsx(Card$1, { doc: d }, d.id)) })
    ] }),
    /* @__PURE__ */ jsx("p", { className: "doc-note doc-foot", children: "Every address is re-checked every five hours. A file that changes at the publisher is taken down at once and stays down until the new version has survived a whole sweep, so nothing here is offered on trust. A publisher that refuses automated checks never takes a file down; the date behind Details is the last time we did read it." })
  ] });
};
const Documents$1 = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  Documents
}, Symbol.toStringTag, { value: "Module" }));
const BASE$1 = "/nursegulf/";
const bankUrl = () => BASE$1 + "interview/bank.json";
const logoHref = (c) => c.logo ? BASE$1 + "interview/" + String(c.logo).replace(/^\.?\//, "") : "";
const sortedCollections = (bank) => (bank.collections || []).filter((c) => c && c.id && c.name).slice().sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99) || a.name.localeCompare(b.name));
const itemsOf = (c) => Array.isArray(c.items) ? c.items.filter((i) => i && i.id && i.prompt) : [];
const answerable = (i) => Array.isArray(i.options) && i.options.length >= 2 && typeof i.correct === "number" && i.correct >= 0 && i.correct < i.options.length;
const testable = (c) => itemsOf(c).filter(answerable);
const accountItems = (c) => itemsOf(c).filter((i) => i.origin === "account");
const genericItems = (c) => itemsOf(c).filter((i) => i.origin !== "account");
const answerOf = (i) => answerable(i) ? i.options[i.correct] : i.answer || "";
async function loadBank() {
  try {
    const res = await fetch(bankUrl(), { cache: "no-store" });
    if (res.status === 404) return { kind: "missing" };
    if (!res.ok) return { kind: "error", detail: `The bank answered ${res.status}.` };
    const json = await res.json();
    if (!json || !Array.isArray(json.collections)) {
      return { kind: "error", detail: "The bank file carries no collections." };
    }
    return { kind: "ok", bank: json };
  } catch {
    return { kind: "error", detail: "The bank did not load." };
  }
}
const photoHref = (c, width = 0) => c.photo ? BASE$1 + "interview/" + String(c.photo).replace(/^\.?\//, "").replace(/\.webp$/, width ? `-${width}.webp` : ".webp") : "";
const hostOf = (url) => url ? url.replace(/^https?:\/\//, "").split("/")[0] : "";
const TILE_SIZES = "(min-width: 1000px) 240px, (min-width: 720px) 210px, (min-width: 360px) 158px, 288px";
const STRIP_SIZES = "(min-width: 720px) 420px, 86vw";
function PhotoImage({ photo, sizes = TILE_SIZES, eager = false }) {
  return /* @__PURE__ */ jsx(
    "img",
    {
      className: "ph-img",
      src: photo.small,
      srcSet: `${photo.small} 320w, ${photo.large} 640w`,
      sizes,
      alt: photo.alt ?? "",
      width: 640,
      height: 800,
      loading: eager ? "eager" : "lazy",
      decoding: "async"
    }
  );
}
function HospitalTile({ href, name, meta, photo, logo, wide, onClick }) {
  const body = photo ? /* @__PURE__ */ jsxs(Fragment, { children: [
    /* @__PURE__ */ jsx("span", { className: "ph-shot", children: /* @__PURE__ */ jsx(PhotoImage, { photo }) }),
    /* @__PURE__ */ jsxs("span", { className: "ph-scrim", children: [
      /* @__PURE__ */ jsx("span", { className: "ph-name", children: name }),
      meta ? /* @__PURE__ */ jsx("span", { className: "ph-city", children: meta }) : null
    ] })
  ] }) : /* @__PURE__ */ jsx("span", { className: "ph-shot" + (logo ? " ph-shot--logo" : " ph-shot--text"), children: logo ? /* @__PURE__ */ jsx("span", { className: "ph-logo-chip", children: /* @__PURE__ */ jsx("img", { className: "ph-logo", src: logo, alt: "", loading: "lazy", decoding: "async" }) }) : /* @__PURE__ */ jsxs(Fragment, { children: [
    /* @__PURE__ */ jsx("span", { className: "ph-name", children: name }),
    meta ? /* @__PURE__ */ jsx("span", { className: "ph-city", children: meta }) : null
  ] }) });
  return /* @__PURE__ */ jsxs("a", { className: "ph-tile ui-card" + (wide ? " ph-tile--general" : ""), href, onClick, children: [
    body,
    logo && photo ? null : null
  ] });
}
function PhotoStrip({ photos, name, credit }) {
  const [open, setOpen] = useState(null);
  if (photos.length === 0) return null;
  return /* @__PURE__ */ jsxs(Fragment, { children: [
    /* @__PURE__ */ jsx("div", { className: "ph-strip" + (photos.length === 1 ? " ph-strip--single" : ""), children: photos.map((p, i) => /* @__PURE__ */ jsx(
      "button",
      {
        type: "button",
        className: "ph-strip-item",
        onClick: () => setOpen(i),
        "aria-label": photos.length === 1 ? `Open the photograph of ${name}` : `Open photograph ${i + 1} of ${photos.length} of ${name}`,
        children: /* @__PURE__ */ jsx(PhotoImage, { photo: p, sizes: STRIP_SIZES, eager: i === 0 })
      },
      p.large
    )) }),
    credit,
    /* @__PURE__ */ jsx(PhotoViewer, { photos, index: open, name, onClose: () => setOpen(null) })
  ] });
}
function PhotoViewer({ photos, index, name, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (index !== null && !d.open) d.showModal();
    if (index === null && d.open) d.close();
  }, [index]);
  const photo = index === null ? null : photos[index];
  return /* @__PURE__ */ jsxs(
    "dialog",
    {
      ref,
      className: "ph-dialog",
      "aria-label": (photo == null ? void 0 : photo.alt) || `Photograph of ${name}`,
      onClose,
      onClick: (e) => {
        if (e.target === ref.current) onClose();
      },
      children: [
        photo ? /* @__PURE__ */ jsx("img", { className: "ph-dialog-img", src: photo.large, alt: photo.alt ?? "", decoding: "async" }) : null,
        (photo == null ? void 0 : photo.credit) ? /* @__PURE__ */ jsx("p", { className: "ph-credit", children: photo.credit }) : null
      ]
    }
  );
}
const BASEURL = "/nursegulf/";
const pageHref = (c) => BASEURL + "interview/" + c.id + "/";
const photoOf = (c) => c.photo ? { small: photoHref(c, 320), large: photoHref(c, 640), alt: "Photograph of " + c.name } : null;
const COUNTRY_ORDER = ["Egypt", "Saudi Arabia", "United Arab Emirates", "Qatar", "Kuwait", "Bahrain", "Oman"];
const countryRank = (c) => {
  const i = COUNTRY_ORDER.indexOf(c);
  return i < 0 ? COUNTRY_ORDER.length : i;
};
const SourceLine = ({ label, url }) => {
  if (!label) return null;
  return /* @__PURE__ */ jsx("p", { className: "iv-src", children: url ? /* @__PURE__ */ jsx("a", { href: url, target: "_blank", rel: "noopener noreferrer", children: label }) : /* @__PURE__ */ jsx("span", { children: label }) });
};
const Tile = ({ c, big }) => /* @__PURE__ */ jsx("span", { className: big ? "iv-tile is-lg" : "iv-tile", children: c.logo ? /* @__PURE__ */ jsx("img", { src: logoHref(c), alt: "", loading: big ? "eager" : "lazy", decoding: "async" }) : /* @__PURE__ */ jsx(IconBook, { size: big ? 30 : 24, stroke: 1.7 }) });
const Card = ({ c, go }) => {
  const n = itemsOf(c).length;
  const meta = c.kind === "general" ? `${n} questions · general, not one hospital's` : [c.city, n ? `${n} questions` : "Hiring route"].filter(Boolean).join(" · ");
  return /* @__PURE__ */ jsx(
    HospitalTile,
    {
      wide: c.kind === "general",
      href: pageHref(c),
      name: c.name,
      meta,
      photo: photoOf(c),
      logo: c.logo ? logoHref(c) : void 0,
      onClick: (e) => {
        if (!e.metaKey && !e.ctrlKey && e.button === 0) {
          e.preventDefault();
          go("interview", c.id);
        }
      }
    }
  );
};
const QuestionCard = ({ item, index }) => /* @__PURE__ */ jsxs("article", { className: "iv-q", children: [
  /* @__PURE__ */ jsxs("h3", { className: "iv-prompt", children: [
    /* @__PURE__ */ jsx("span", { className: "iv-qn", children: index + 1 }),
    item.prompt
  ] }),
  /* @__PURE__ */ jsx("p", { className: "iv-answer", children: answerOf(item) }),
  item.why ? /* @__PURE__ */ jsx("p", { className: "iv-why", children: item.why }) : null,
  item.source ? /* @__PURE__ */ jsx(SourceLine, { label: item.source.label, url: item.source.url }) : null
] });
const Read = ({ c }) => {
  var _a;
  const accounts = accountItems(c);
  const generic = genericItems(c);
  const reports = Array.isArray(c.notes) ? c.notes : [];
  return /* @__PURE__ */ jsxs(Fragment, { children: [
    c.hiring && (((_a = c.hiring.lines) == null ? void 0 : _a.length) || c.hiring.source) ? /* @__PURE__ */ jsxs("section", { className: "iv-block", children: [
      /* @__PURE__ */ jsx("h2", { children: "How they hire" }),
      /* @__PURE__ */ jsx("ul", { className: "iv-route", children: (c.hiring.lines || []).map((line) => /* @__PURE__ */ jsx("li", { children: line }, line)) }),
      c.hiring.source ? /* @__PURE__ */ jsx(SourceLine, { label: c.hiring.source.label, url: c.hiring.source.url }) : null
    ] }) : null,
    c.kind === "hospital" ? /* @__PURE__ */ jsxs("section", { className: "iv-block", children: [
      /* @__PURE__ */ jsx("h2", { children: "Reported from interviews" }),
      reports.map((r) => /* @__PURE__ */ jsxs("div", { className: "iv-report", children: [
        /* @__PURE__ */ jsx("p", { children: r.text }),
        r.source ? /* @__PURE__ */ jsx(SourceLine, { label: r.source.label, url: r.source.url }) : null
      ] }, r.text)),
      accounts.map((item, i) => /* @__PURE__ */ jsx(QuestionCard, { item, index: i }, item.id)),
      !accounts.length && !reports.length ? /* @__PURE__ */ jsx("p", { className: "iv-plain", children: "No published account of this hospital's interview was found, so nothing here is attributed to it." }) : null
    ] }) : null,
    generic.length ? /* @__PURE__ */ jsxs("section", { className: "iv-block", children: [
      /* @__PURE__ */ jsx("h2", { children: c.kind === "hospital" ? "General preparation for this job" : "The questions" }),
      c.kind === "hospital" ? /* @__PURE__ */ jsx("p", { className: "iv-tagline", children: "General clinical preparation for a nursing interview. Not this hospital's questions, and not claimed to be." }) : null,
      generic.map((item, i) => /* @__PURE__ */ jsx(QuestionCard, { item, index: i }, item.id))
    ] }) : null
  ] });
};
const Test = ({ c, go }) => {
  const items = useMemo(() => testable(c), [c]);
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState(null);
  const [right, setRight] = useState(0);
  const [done, setDone] = useState(false);
  const top = useRef(null);
  const reset = useCallback(() => {
    setAt(0);
    setPicked(null);
    setRight(0);
    setDone(false);
  }, []);
  const next = useCallback(() => {
    if (at + 1 >= items.length) {
      setDone(true);
      return;
    }
    setAt(at + 1);
    setPicked(null);
    if (top.current) top.current.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [at, items.length]);
  if (!items.length) {
    return /* @__PURE__ */ jsx("p", { className: "iv-plain", children: "This set has no questions with options to test yourself on yet. Read them instead." });
  }
  if (done) {
    const pct = Math.round(right / items.length * 100);
    return /* @__PURE__ */ jsxs("section", { className: "iv-result", children: [
      /* @__PURE__ */ jsxs("p", { className: "iv-score", children: [
        right,
        " / ",
        items.length
      ] }),
      /* @__PURE__ */ jsxs("p", { className: "iv-result-line", children: [
        pct,
        "% right. Every answer above is explained, so read the ones you missed."
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "iv-result-actions", children: [
        /* @__PURE__ */ jsx("button", { className: "btn s", onClick: reset, children: "Test again" }),
        /* @__PURE__ */ jsx("button", { className: "btn s ghost", onClick: () => go("interview", c.id, "read"), children: "Read the answers" })
      ] })
    ] });
  }
  const item = items[at];
  const answered = picked !== null;
  const ok = answered && picked === item.correct;
  return /* @__PURE__ */ jsxs("section", { className: "iv-test", ref: top, children: [
    /* @__PURE__ */ jsxs("div", { className: "iv-progress", children: [
      /* @__PURE__ */ jsxs("span", { children: [
        "Question ",
        at + 1,
        " of ",
        items.length
      ] }),
      /* @__PURE__ */ jsx("span", { className: "iv-bar", children: /* @__PURE__ */ jsx("i", { style: { width: `${(at + (answered ? 1 : 0)) / items.length * 100}%` } }) })
    ] }),
    /* @__PURE__ */ jsx("h2", { className: "iv-prompt is-test", children: item.prompt }),
    /* @__PURE__ */ jsx("div", { className: "iv-options", children: (item.options || []).map((opt, i) => {
      const state = !answered ? "" : i === item.correct ? " is-right" : i === picked ? " is-wrong" : " is-dim";
      return /* @__PURE__ */ jsxs(
        "button",
        {
          className: "iv-opt" + state,
          disabled: answered,
          onClick: () => {
            setPicked(i);
            if (i === item.correct) setRight((n) => n + 1);
          },
          children: [
            /* @__PURE__ */ jsx("span", { className: "iv-opt-mark", children: answered && i === item.correct ? /* @__PURE__ */ jsx(IconCheck, { size: 15, stroke: 2.4 }) : answered && i === picked ? /* @__PURE__ */ jsx(IconX, { size: 15, stroke: 2.4 }) : String.fromCharCode(65 + i) }),
            /* @__PURE__ */ jsx("span", { children: opt })
          ]
        },
        opt
      );
    }) }),
    answered ? /* @__PURE__ */ jsxs("div", { className: ok ? "iv-feedback is-ok" : "iv-feedback is-no", "aria-live": "polite", children: [
      /* @__PURE__ */ jsx("p", { className: "iv-verdict", children: ok ? "Correct" : `Not quite. The answer is: ${answerOf(item)}` }),
      item.why ? /* @__PURE__ */ jsx("p", { className: "iv-why", children: item.why }) : null,
      item.source ? /* @__PURE__ */ jsx(SourceLine, { label: item.source.label, url: item.source.url }) : null,
      /* @__PURE__ */ jsx("button", { className: "btn s", onClick: next, children: at + 1 >= items.length ? "See the result" : "Next question" })
    ] }) : null
  ] });
};
const CollectionPage = ({ c, go, mode }) => {
  const tab = mode === "test" ? "test" : "read";
  const n = itemsOf(c).length;
  return /* @__PURE__ */ jsxs("div", { className: "iv-wrap", children: [
    /* @__PURE__ */ jsxs("button", { className: "iv-back", onClick: () => go("interview"), children: [
      /* @__PURE__ */ jsx(IconArrowLeft, { size: 16, stroke: 2 }),
      " All hospitals"
    ] }),
    /* @__PURE__ */ jsxs("header", { className: "iv-hero", children: [
      /* @__PURE__ */ jsx(Tile, { c, big: true }),
      /* @__PURE__ */ jsxs("div", { className: "iv-hero-txt", children: [
        /* @__PURE__ */ jsx("h1", { children: c.name }),
        /* @__PURE__ */ jsx("p", { className: "iv-sub", children: [c.city, n ? `${n} questions` : "hiring route"].filter(Boolean).join(" · ") })
      ] })
    ] }),
    c.note ? /* @__PURE__ */ jsx("p", { className: "iv-note", children: c.note }) : null,
    c.listed ? /* @__PURE__ */ jsx("a", { className: "iv-badge", href: c.listed.url, target: "_blank", rel: "noopener noreferrer", children: c.listed.label }) : null,
    c.logo_source ? /* @__PURE__ */ jsxs("p", { className: "iv-credit", children: [
      "Logo from",
      " ",
      /* @__PURE__ */ jsx("a", { href: c.logo_source, target: "_blank", rel: "noopener noreferrer", children: hostOf(c.logo_source) })
    ] }) : null,
    n ? /* @__PURE__ */ jsxs("div", { className: "sec-tabs iv-tabs", role: "tablist", "aria-label": "How to use this set", children: [
      /* @__PURE__ */ jsxs(
        "button",
        {
          role: "tab",
          "aria-selected": tab === "read",
          className: tab === "read" ? "on" : "",
          onClick: () => go("interview", c.id, "read"),
          children: [
            /* @__PURE__ */ jsx(IconBook, { size: 16, stroke: 1.9 }),
            " Read"
          ]
        }
      ),
      /* @__PURE__ */ jsxs(
        "button",
        {
          role: "tab",
          "aria-selected": tab === "test",
          className: tab === "test" ? "on" : "",
          onClick: () => go("interview", c.id, "test"),
          children: [
            /* @__PURE__ */ jsx(IconTarget, { size: 16, stroke: 1.9 }),
            " Test yourself ",
            /* @__PURE__ */ jsx("b", { children: n })
          ]
        }
      )
    ] }) : null,
    c.photo ? /* @__PURE__ */ jsx("div", { className: "iv-photo-strip", children: /* @__PURE__ */ jsx(
      PhotoStrip,
      {
        photos: photoOf(c) ? [photoOf(c)] : [],
        name: c.name,
        credit: c.photo_source ? /* @__PURE__ */ jsxs("p", { className: "iv-credit", children: [
          "Photo from",
          " ",
          /* @__PURE__ */ jsx("a", { href: c.photo_source, target: "_blank", rel: "noopener noreferrer", children: hostOf(c.photo_source) })
        ] }) : null
      }
    ) }) : null,
    tab === "test" && n ? /* @__PURE__ */ jsx(Test, { c, go }) : /* @__PURE__ */ jsx(Read, { c })
  ] });
};
const Interview = ({
  initial,
  go,
  id,
  mode
}) => {
  const [state, setState] = useState(initial ? { kind: "ok", bank: initial } : { kind: "loading" });
  useEffect(() => {
    let alive = true;
    loadBank().then((next) => {
      if (!alive) return;
      if (next.kind === "ok" || !initial) setState(next);
    });
    return () => {
      alive = false;
    };
  }, [initial]);
  const bank = state.kind === "ok" ? state.bank : null;
  const list = useMemo(() => bank ? sortedCollections(bank) : [], [bank]);
  const current = id ? list.find((c) => c.id === id) : void 0;
  if (id && bank && !current) {
    return /* @__PURE__ */ jsxs("div", { className: "iv-wrap", children: [
      /* @__PURE__ */ jsxs("button", { className: "iv-back", onClick: () => go("interview"), children: [
        /* @__PURE__ */ jsx(IconArrowLeft, { size: 16, stroke: 2 }),
        " All hospitals"
      ] }),
      /* @__PURE__ */ jsx("p", { className: "iv-plain", children: "There is no hospital at that address." })
    ] });
  }
  if (current) return /* @__PURE__ */ jsx(CollectionPage, { c: current, go, mode });
  if (state.kind === "loading") {
    return /* @__PURE__ */ jsx("div", { className: "iv-wrap", children: /* @__PURE__ */ jsx("p", { className: "iv-plain", children: "Loading the bank…" }) });
  }
  if (state.kind === "missing") {
    return /* @__PURE__ */ jsx("div", { className: "iv-wrap", children: /* @__PURE__ */ jsx("p", { className: "iv-plain", children: "The bank has not been published yet." }) });
  }
  if (state.kind === "error") {
    return /* @__PURE__ */ jsxs("div", { className: "iv-wrap", children: [
      /* @__PURE__ */ jsxs("p", { className: "iv-plain", children: [
        /* @__PURE__ */ jsx(IconAlertTriangle, { size: 15, stroke: 1.9 }),
        " ",
        state.detail
      ] }),
      /* @__PURE__ */ jsxs("button", { className: "btn s", onClick: () => {
        setState({ kind: "loading" });
        loadBank().then(setState);
      }, children: [
        /* @__PURE__ */ jsx(IconRefresh, { size: 15, stroke: 2 }),
        " Try again"
      ] })
    ] });
  }
  const general = list.filter((c) => c.kind === "general");
  const hospitals = list.filter((c) => c.kind !== "general");
  const countries = Array.from(new Set(hospitals.map((c) => c.country || "Other"))).sort((a, b) => countryRank(a) - countryRank(b) || a.localeCompare(b));
  return /* @__PURE__ */ jsxs("div", { className: "iv-wrap", children: [
    /* @__PURE__ */ jsxs("header", { className: "iv-head", children: [
      /* @__PURE__ */ jsx("span", { className: "iv-kicker", children: "Interview bank" }),
      /* @__PURE__ */ jsx("h1", { children: "What each hospital asks at interview" }),
      /* @__PURE__ */ jsx("p", { className: "iv-lede", children: "A set per hospital: the questions with the reasoning behind the right answer, and the same set as a test you can take one question at a time. Every item says where it came from." })
    ] }),
    general.length ? /* @__PURE__ */ jsx("section", { className: "iv-country", children: /* @__PURE__ */ jsx("div", { className: "ui-grid", children: general.map((c) => /* @__PURE__ */ jsx(Card, { c, go }, c.id)) }) }) : null,
    countries.map((country) => /* @__PURE__ */ jsxs("section", { className: "iv-country", children: [
      /* @__PURE__ */ jsx("h2", { className: "iv-country-name", children: country }),
      /* @__PURE__ */ jsx("div", { className: "ui-grid", children: hospitals.filter((c) => (c.country || "Other") === country).map((c) => /* @__PURE__ */ jsx(Card, { c, go }, c.id)) })
    ] }, country))
  ] });
};
const Interview$1 = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  Interview
}, Symbol.toStringTag, { value: "Module" }));
const version = 1;
const updated = "2026-12-08";
const note = "One object per collection under collections. Adding a hospital is adding an object here and a logo file under logos/ - the app reads this file at runtime, so the live site picks it up without a rebuild. Every item carries origin ('account' when it comes from a published account of that hospital's interview, 'generic' when it is general preparation) and a source. See INTERVIEW-BANK.md.";
const collections = [
  {
    id: "general",
    kind: "general",
    name: "General interview questions",
    city: "",
    rank: 0,
    logo: null,
    listed: null,
    note: null,
    hiring: null,
    notes: [],
    items: [
      {
        id: "g01",
        origin: "generic",
        prompt: "You take handover for four patients. Which one do you see first?",
        options: [
          "A patient with new central chest pain, sweating and nausea",
          "A patient asking for a sleeping tablet",
          "A patient whose IV line needs re-siting later today",
          "A patient waiting for a discharge letter"
        ],
        correct: 0,
        why: "New chest pain with sweating and nausea is possible acute coronary syndrome and is time-critical: an ECG and a medical review within minutes change the outcome. The other three matter but none is deteriorating in front of you. Interviewers are listening for assess and escalate, not for the order the beds are numbered in.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g02",
        origin: "generic",
        prompt: "Your patient's respiratory rate has risen from 16 to 28, SpO2 has fallen from 97% to 91% on room air, and they are now confused. What is your first action?",
        options: [
          "Sit them up, give oxygen, and call the doctor or rapid response team",
          "Give paracetamol and recheck in an hour",
          "Record the observations and carry on with the round",
          "Wait for the next scheduled round to confirm the trend"
        ],
        correct: 0,
        why: "Three abnormal parameters plus new confusion is a recognised deterioration pattern, and the answer to a deteriorating patient is position, oxygen and escalation at the same time. Waiting for a trend spends the minutes that matter.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g03",
        origin: "generic",
        prompt: "You are about to give a drug and realise you have drawn up ten times the prescribed dose. What do you do?",
        options: [
          "Stop, do not give it, and report it as a near miss",
          "Give half and record the rest as omitted",
          "Give it and monitor the patient closely",
          "Ask a colleague to sign for the larger dose"
        ],
        correct: 0,
        why: "Nothing was given, so the patient is safe and the right action is to stop and report a near miss through the incident system. A near miss is not a confession, it is the data that stops the same trap catching the next nurse.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g04",
        origin: "generic",
        prompt: "You realise you have given a patient another patient's antibiotic. What is your first action?",
        options: [
          "Assess the patient, then inform the doctor and the nurse in charge",
          "Write the incident report first so the record is accurate",
          "Tell the patient's family before anyone else",
          "Wait to see whether the patient has a reaction"
        ],
        correct: 0,
        why: "Assessment and clinical escalation come first; the incident report follows, it does not lead. Reporting is not optional, but the first action is finding out whether the patient is harmed and getting a prescriber to them.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g05",
        origin: "generic",
        prompt: "Which handover gives the next nurse what they need to act?",
        options: [
          "Situation, background, your assessment, and what you recommend happens next",
          "A list of the tasks you did not finish",
          "The patient's diagnosis and the consultant's name",
          "Every observation recorded during your shift"
        ],
        correct: 0,
        why: "SBAR ends in a recommendation: what the next nurse should do and when to escalate. A list of tasks says what you did; SBAR says what the patient needs.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g06",
        origin: "generic",
        prompt: "A patient with capacity refuses their antihypertensive. What do you do?",
        options: [
          "Accept the refusal, explain the risk, document it and tell the prescriber",
          "Crush it into their food so the treatment continues",
          "Tell them they cannot refuse prescribed treatment",
          "Record it as uncooperative and move on"
        ],
        correct: 0,
        why: "A patient with capacity can refuse any treatment. Your job is to make sure the refusal is informed, to tell the prescriber, and to document what was said. Covert administration is a serious breach without a formal capacity assessment and the legal route.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g07",
        origin: "generic",
        prompt: "Ten minutes into a blood transfusion the patient has rigors, a temperature of 39C and back pain. What is your first action?",
        options: [
          "Stop the transfusion and keep the line open with sodium chloride through new tubing",
          "Slow the transfusion and give paracetamol",
          "Continue and recheck the temperature in 30 minutes",
          "Remove the cannula and send the patient back to the ward"
        ],
        correct: 0,
        why: "Fever, rigors and back pain are the classic picture of an acute haemolytic reaction. Stop the blood, keep access with saline through new tubing, assess and escalate, then return the unit and tubing to the blood bank. Slowing it down is the answer that harms patients.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g08",
        origin: "generic",
        prompt: "A patient becomes wheezy and hypotensive minutes after an IV antibiotic, with facial swelling. Which drug do you give first?",
        options: [
          "Intramuscular adrenaline into the anterolateral thigh",
          "Oral antihistamine",
          "Intravenous hydrocortisone",
          "Nebulised salbutamol"
        ],
        correct: 0,
        why: "IM adrenaline is the only first-line treatment for anaphylaxis and it must not wait for antihistamines or steroids. Adrenaline reverses the airway oedema and the hypotension; the others treat parts of the picture and follow it.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g09",
        origin: "generic",
        prompt: "Day one after major abdominal surgery: pulse 118, BP 96/60, 15 mL of urine in three hours, patient drowsy. What is your priority?",
        options: [
          "Assess for bleeding and hypovolaemia, and escalate for review and fluids",
          "Give a bolus of analgesia and recheck in an hour",
          "Record the output and continue four-hourly observations",
          "Encourage oral fluids and mobilisation"
        ],
        correct: 0,
        why: "Tachycardia, hypotension and oliguria after surgery are hypovolaemia until proven otherwise, most often bleeding or third-spacing. The nurse's job is to recognise the pattern, check the wound, drains and haemoglobin, and get a review and fluid order fast.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g10",
        origin: "generic",
        prompt: "A patient is immobile and cannot feel their heels. Which single measure does most to prevent a pressure injury?",
        options: [
          "Repositioning on a documented schedule and offloading the heels",
          "A rubber ring under the sacrum",
          "Massaging the reddened area",
          "Keeping the skin dry with talcum powder"
        ],
        correct: 0,
        why: "Prevention is about removing pressure and shear, and a documented turning schedule with heel offloading does that. Rings concentrate pressure at the edges, massage damages already ischaemic tissue, and talc dries and irritates skin.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g11",
        origin: "generic",
        prompt: "A patient with a recent fall and mild confusion tries to get out of bed alone. What do you do?",
        options: [
          "Stay with them, find out what they need, and use the least restrictive measure that keeps them safe",
          "Apply a restraint belt so they cannot get up",
          "Ask the family to sit with them and carry on",
          "Raise the bed rails and continue your round"
        ],
        correct: 0,
        why: "Most falls are a patient trying to reach the toilet, water or the door. Staying with them and meeting the need removes the reason. Restraint is a last resort with legal and clinical conditions attached, and raised rails are themselves an entrapment risk.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g12",
        origin: "generic",
        prompt: "You sustain a needlestick from a patient whose status is unknown. What is your immediate action?",
        options: [
          "Wash with soap and running water, then report at once for risk assessment and post-exposure prophylaxis",
          "Squeeze and suck the wound to remove blood",
          "Scrub the site with alcohol and finish the round",
          "Wait for the patient's blood results before reporting"
        ],
        correct: 0,
        why: "Wash with soap and water, do not scrub or suck, and report immediately: HIV post-exposure prophylaxis is time-critical and depends on the source and your vaccination history. Alcohol and bleach damage the tissue you are trying to save.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g13",
        origin: "generic",
        prompt: "A patient is on contact precautions for MRSA. Which is correct?",
        options: [
          "Gloves and apron for contact, hand hygiene before and after, and shared equipment cleaned between patients",
          "A mask and eye protection for every entry",
          "Gown and gloves only if the patient has diarrhoea",
          "Standard precautions only, because MRSA does not spread"
        ],
        correct: 0,
        why: "Contact precautions mean gloves and apron for contact, hand hygiene, and dedicated or decontaminated equipment. Masks and eye protection are for droplet or airborne precautions and splash risk, not for MRSA on intact skin.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g14",
        origin: "generic",
        prompt: "A relative is shouting at the desk because their mother waited four hours for analgesia. What is the best first response?",
        options: [
          "Acknowledge the wait, take them somewhere quieter, and say what you are doing about the pain now",
          "Explain that the department is short-staffed and they are not the only patient",
          "Ask them to leave until they calm down",
          "Promise that it will never happen again"
        ],
        correct: 0,
        why: "Anger at a desk is usually a need not met and a person not heard. Acknowledge, move to privacy, act. Blaming staffing reads as an excuse, removing them escalates, and a promise you cannot keep costs you the next conversation.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g15",
        origin: "generic",
        prompt: "A patient asks you to tell them their biopsy result. The doctor has not discussed it yet. What do you say?",
        options: [
          "The results are back, but the doctor needs to go through them with you. I will ask them to come now.",
          "I am not allowed to tell you anything.",
          "Read the result out of the notes to them",
          "It looks fine, do not worry."
        ],
        correct: 0,
        why: "You do not withhold that the result exists, and you do not deliver a diagnosis you are not responsible for. Say the honest thing, name who will discuss it, and act to get that person there. I am not allowed sounds like a secret, and it looks fine can be a lie.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g16",
        origin: "generic",
        prompt: "A female patient asks for a female nurse for catheter care. What is the best response?",
        options: [
          "Arrange a female colleague where possible, explain any unavoidable delay, and record the preference",
          "Tell her the ward is too busy to choose",
          "Explain that all nurses are trained the same and proceed",
          "Ask her family to do the catheter care"
        ],
        correct: 0,
        why: "In the Gulf this is a routine request, not an exception, and honouring it is part of the care. Say what you can do and how long it takes, record the preference so the next shift does not repeat the conversation, and never hand a procedure to a relative.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g17",
        origin: "generic",
        prompt: "A patient scheduled for a procedure is confused and refuses to sign. What do you do?",
        options: [
          "Stop, assess capacity, and escalate to the doctor and, if needed, the family and the legal process",
          "Get the next of kin to sign and continue",
          "Sign as a witness and proceed as planned",
          "Reassure them and proceed if they seem calm"
        ],
        correct: 0,
        why: "Consent from a patient who may lack capacity is not a form to be got round: it needs a capacity assessment, a best-interests decision with the right people, and the legal route the country uses. Proceeding on a relative's signature without that is an assault.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g18",
        origin: "generic",
        prompt: "Which task can you delegate to a nursing assistant?",
        options: [
          "Recording routine observations for a stable patient, reporting anything outside the range to you",
          "Assessing a new admission",
          "Deciding whether to escalate a deteriorating patient",
          "Administering a PRN analgesic"
        ],
        correct: 0,
        why: "Delegation follows competence and predictability: routine observations on a stable patient with a clear reporting instruction is delegable, while assessment, clinical judgement and medicines are yours. You still own the follow-up.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g19",
        origin: "generic",
        prompt: "You see a colleague skip hand hygiene before wound care. What is the best action?",
        options: [
          "Speak to them directly and privately, and escalate if it continues",
          "Report them to management without speaking to them",
          "Say nothing, it is not your patient",
          "Post a reminder in the staff group chat"
        ],
        correct: 0,
        why: "The first move is a quiet word, because most lapses are habit rather than intent and a public correction costs the team. If it continues, or a patient is at risk, it goes up the line: that is professional duty, not disloyalty.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g20",
        origin: "generic",
        prompt: "You forgot to record a set of observations until the end of the shift. What do you write?",
        options: [
          "The observations with the time they were taken, and a note that they were recorded later",
          "The observations with the current time",
          "Nothing, since nothing changed",
          "An entry backdated to when you took them"
        ],
        correct: 0,
        why: "A clinical record must be accurate and traceable: the time of the observation and the time of the entry are different facts and both belong in the note. Backdating is the one documentation error that turns a mistake into a fitness-to-practise matter.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g21",
        origin: "generic",
        prompt: "A patient with advanced dementia is grimacing and guarding after surgery but cannot rate their pain. What do you do?",
        options: [
          "Use a behavioural pain tool and treat the pain you can see",
          "Wait until they can give a number",
          "Give no analgesia until the doctor assesses",
          "Assume the behaviour is part of the dementia"
        ],
        correct: 0,
        why: "Pain in people who cannot self-report is assessed with a behavioural tool: facial expression, body movement, guarding, breathing, consolability. Untreated post-operative pain is a real harm, and cannot tell me is not the same as not in pain.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g22",
        origin: "generic",
        prompt: "A doctor asks you to perform a procedure you have never been trained or signed off for. What do you do?",
        options: [
          "Say you are not trained for it and ask for someone who is, or supervised training first",
          "Do it, because a doctor asked",
          "Do it but do not document it",
          "Ask a colleague to watch you try"
        ],
        correct: 0,
        why: "Accountability for a task sits with the nurse who performs it, whatever the instruction. Decline clearly, say what you can do, and ask for training and supervision: that answer protects the patient and you, and interviewers hear it as professional maturity.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g23",
        origin: "generic",
        prompt: "A conscious patient with diabetes is sweating, shaky and confused, and the capillary glucose is 3.1 mmol/L. What do you do first?",
        options: [
          "Give 15 to 20 g of fast-acting carbohydrate and recheck in 15 minutes",
          "Give their usual insulin dose",
          "Give a long-acting carbohydrate meal only",
          "Wait for the next scheduled glucose check"
        ],
        correct: 0,
        why: "This is hypoglycaemia in a patient who can swallow, so the first step is fast-acting oral carbohydrate and a recheck in 15 minutes, then longer-acting food. Insulin would deepen it and a meal alone acts too slowly.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      },
      {
        id: "g24",
        origin: "generic",
        prompt: "A patient with a urinary infection now has a temperature of 38.9C, a respiratory rate of 24, a pulse of 110 and new confusion. What does the first hour need?",
        options: [
          "Escalation for senior review, blood cultures and antibiotics within the hour, and fluids as prescribed",
          "Antipyretics and a repeat of the observations in four hours",
          "A urine sample sent with tomorrow's routine batch",
          "Oxygen only, and reassessment at the next round"
        ],
        correct: 0,
        why: "This is the sepsis picture, and the first hour decides the outcome: recognise and escalate, take cultures before antibiotics, get antibiotics in, and resuscitate as prescribed. Waiting for the next round is how a treatable infection becomes septic shock.",
        source: {
          label: "General preparation, not any hospital's questions",
          url: null
        }
      }
    ],
    country: "",
    finding: "General nursing interview questions with no hospital attached, marked as general on every item."
  },
  {
    id: "magdi-yacoub",
    kind: "hospital",
    name: "Aswan Heart Centre — Magdi Yacoub Foundation",
    short: "Magdi Yacoub Foundation",
    city: "Aswan",
    rank: 1,
    logo: "logos/magdi-yacoub.png",
    listed: {
      label: "Newsweek · Best Specialized Hospitals Middle East 2027",
      url: "https://rankings.newsweek.com/best-specialized-hospitals-middle-east-2027"
    },
    note: null,
    hiring: {
      source: {
        label: "Magdi Yacoub Heart Foundation careers page",
        url: "https://myfegypt.org/careers/"
      },
      lines: [
        "Registered Nurse is listed as an open position, Cairo or Aswan, full-time.",
        "Applications go through the careers page, which also invites a CV for future openings.",
        "The foundation's hotline is 19731."
      ]
    },
    notes: [],
    items: [
      {
        id: "myf-g1",
        origin: "generic",
        prompt: "Day one after coronary artery bypass surgery, which finding needs the doctor called now?",
        options: [
          "250 mL of blood in the chest drain in the last hour",
          "A temperature of 37.6C",
          "Incisional pain when the patient moves",
          "40 mL of urine in the last hour"
        ],
        correct: 0,
        why: "Drain output of more than about 100 mL an hour, or 200 mL in any hour, is the trigger for suspected post-operative bleeding and a medical review. Low-grade fever, pain on movement and adequate urine output are expected on day one.",
        source: {
          label: "General cardiac-surgery preparation",
          url: null
        }
      },
      {
        id: "myf-g2",
        origin: "generic",
        prompt: "A patient has a chest drain after cardiac surgery. Which is the priority in your care of it?",
        options: [
          "Keep the system below chest level, check that it swings with breathing, and never clamp it routinely",
          "Clamp it whenever the patient is moved",
          "Milk the tubing every hour to keep it clear",
          "Change the bottle every shift"
        ],
        correct: 0,
        why: "A chest drain works by gravity and a sealed system: below chest level, swinging with respiration, and no routine clamping, which risks a tension pneumothorax. Milking is only done on a specific order, and the unit is changed only when indicated.",
        source: {
          label: "General cardiac-surgery preparation",
          url: null
        }
      },
      {
        id: "myf-g3",
        origin: "generic",
        prompt: "A patient on the cardiac ward has a potassium of 3.0 mmol/L. Why does this matter, and what do you do?",
        options: [
          "Low potassium provokes arrhythmias: report it and give the replacement as prescribed, with monitoring",
          "Nothing, it is a normal post-operative finding",
          "Give a potassium-sparing diuretic and recheck tomorrow",
          "Restrict fluids and repeat the sample next week"
        ],
        correct: 0,
        why: "Hypokalaemia lowers the threshold for ventricular arrhythmias, and on a cardiac unit it is treated promptly: report, replace as prescribed, and watch the ECG and the magnesium. Waiting until tomorrow is how a treatable electrolyte becomes an arrest.",
        source: {
          label: "General cardiac preparation",
          url: null
        }
      },
      {
        id: "myf-g4",
        origin: "generic",
        prompt: "A patient with a new permanent pacemaker is on the ward. Which observation matters most in the first 24 hours?",
        options: [
          "The ECG rhythm and the insertion site, including the dressing and the limb's colour and warmth",
          "The patient's appetite",
          "The number of visitors",
          "The patient's weight"
        ],
        correct: 0,
        why: "The first day is about whether the device is capturing and pacing as set, and whether the pocket is bleeding or haematoma is forming. The ECG and the site are the two observations that catch both.",
        source: {
          label: "General cardiac preparation",
          url: null
        }
      }
    ],
    country: "Egypt",
    logo_source: "https://myf-egypt.org/img/logo.png",
    photo: "photos/magdi-yacoub.webp",
    photo_source: "https://myf-egypt.org/uploads/MainSlider/8newbannerdesktop.jpg",
    finding: "Official vacancies and an open recruitment day found. No published nursing interview account found in English or Arabic; the questions here are general preparation and say so.",
    photos: [
      {
        src: "photos/magdi-yacoub-g2.webp",
        caption: "The centre from the approach",
        alt: "Aswan Heart Centre from the approach",
        credit: "the hospital's own website",
        section: "Overview"
      }
    ]
  },
  {
    id: "al-nas",
    kind: "hospital",
    name: "Al Nas Hospital",
    short: "Al Nas",
    city: "Shubra El-Kheima",
    rank: 2,
    logo: "logos/al-nas.png",
    listed: null,
    note: "A non-profit charity hospital in Shubra El-Kheima, not a private group: cardiac and GI surgery, burns, liver transplant and critical care, with free care. It is not in the Newsweek ranking.",
    hiring: {
      source: {
        label: "Al Nas Hospital careers page and job ads",
        url: "https://www.alnas-hospital.com/careers"
      },
      lines: [
        "Applications go through the careers page form, which also takes a CV for future openings and asks whether a relative already works there.",
        "Job ads state their own requirements: the Staff Nurse, Burn Unit post asks for a BSc in nursing, a valid licence, and two years of burn or critical care experience preferred.",
        "Contact for applications: hotline 16441, info@aljoud-ngo.com."
      ]
    },
    notes: [
      {
        text: "The recruitment channel's post describes two rounds: a clinical round on the topics below, then a soft-skills round (introduce yourself, strengths and weaknesses, what you want to learn, your future plan, what you know about the hospital, which department and why).",
        source: {
          label: "Nursing recruitment channel (Telegram), Al Nas interview post",
          url: "https://t.me/nursingrecruitmentchannel/11497"
        }
      }
    ],
    items: [
      {
        id: "ans-a1",
        origin: "account",
        prompt: "A patient on the monitor shows ventricular fibrillation and is unresponsive. What is your first action?",
        options: [
          "Start CPR and defibrillate as soon as the defibrillator is charged",
          "Give adrenaline 1 mg IV before anything else",
          "Perform a 12-lead ECG to confirm the rhythm",
          "Give amiodarone 300 mg IV"
        ],
        correct: 0,
        why: "Ventricular fibrillation is a shockable rhythm and the only thing that reliably ends it is defibrillation, with CPR while the machine charges. Adrenaline and amiodarone come after the first shock in the arrest algorithm.",
        source: {
          label: "Nursing recruitment channel (Telegram), reported Al Nas interview topics",
          url: "https://t.me/nursingrecruitmentchannel/11497"
        }
      },
      {
        id: "ans-a2",
        origin: "account",
        prompt: "Which checks belong to the start of a blood transfusion?",
        options: [
          "Patient identity against the unit, the prescription, the unit's details and expiry, with a second checker",
          "The patient's blood pressure only",
          "The unit's colour, checked by you alone",
          "The patient's temperature, taken after the first 15 minutes"
        ],
        correct: 0,
        why: "The check at the bedside is the last barrier against a wrong-unit transfusion: two people, identity against the unit and the prescription, and the expiry. Observations come before, during and after, but they do not replace the identity check.",
        source: {
          label: "Nursing recruitment channel (Telegram), reported Al Nas interview topics",
          url: "https://t.me/nursingrecruitmentchannel/11497"
        }
      },
      {
        id: "ans-a3",
        origin: "account",
        prompt: "Which measure belongs in the ventilator-associated pneumonia bundle?",
        options: [
          "Head of the bed at 30 to 45 degrees, with daily sedation interruption and oral care",
          "Changing the ventilator circuit every shift",
          "Keeping the patient flat to protect the airway",
          "Routine antibiotics for every ventilated patient"
        ],
        correct: 0,
        why: "VAP prevention is a bundle: head up, sedation held daily so the patient can breathe and be assessed, oral care, and no unnecessary circuit changes. Routine circuit changes and prophylactic antibiotics increase harm rather than reduce it.",
        source: {
          label: "Nursing recruitment channel (Telegram), reported Al Nas interview topics",
          url: "https://t.me/nursingrecruitmentchannel/11497"
        }
      },
      {
        id: "ans-a4",
        origin: "account",
        prompt: "A ventilated patient's high-pressure alarm sounds. What do you check first?",
        options: [
          "The patient first: biting, coughing, secretions or a changed chest, then the circuit for kinks or water",
          "The ventilator settings, and increase the pressure limit",
          "The oxygen supply to the wall",
          "The alarm log, then call the engineer"
        ],
        correct: 0,
        why: "A high-pressure alarm means the ventilator cannot get gas in: the cause is usually the patient or the tube, not the machine. Look at the patient and the airway first, then the circuit, and never silence an alarm by widening the pressure limit.",
        source: {
          label: "Nursing recruitment channel (Telegram), reported Al Nas interview topics",
          url: "https://t.me/nursingrecruitmentchannel/11497"
        }
      },
      {
        id: "ans-a5",
        origin: "account",
        prompt: "A patient is agitated and pulling at their lines while you need to give an IV medication. What do you do?",
        options: [
          "Stop, work out why they are agitated, make the lines safe, and give the medication when it is safe to do so",
          "Give the medication quickly while a colleague holds their arm",
          "Skip the dose and record it as refused",
          "Ask for a restraint so the medication can be given"
        ],
        correct: 0,
        why: "Agitation is a symptom: pain, hypoxia, a full bladder, delirium, hypoglycaemia. Restraint or a rushed bolus risks infiltration, a dislodged line and an injury. Settle the cause, secure the access, then give the drug.",
        source: {
          label: "Nursing recruitment channel (Telegram), reported Al Nas second-round scenario",
          url: "https://t.me/nursingrecruitmentchannel/11497"
        }
      },
      {
        id: "ans-a6",
        origin: "account",
        prompt: "Which of these rhythms is shockable?",
        options: [
          "Pulseless ventricular tachycardia",
          "Asystole",
          "Atrial fibrillation with a normal ventricular rate",
          "Sinus bradycardia"
        ],
        correct: 0,
        why: "Pulseless VT and VF are the two shockable rhythms. Asystole and pulseless electrical activity are not shocked: they get CPR, adrenaline and a search for the reversible cause.",
        source: {
          label: "Nursing recruitment channel (Telegram), reported Al Nas interview topics",
          url: "https://t.me/nursingrecruitmentchannel/11497"
        }
      },
      {
        id: "ans-a7",
        origin: "account",
        prompt: "Which is the correct order for a structured handover?",
        options: [
          "Identify the patient and the situation, give the background, state your assessment, then recommend what happens next",
          "Give the history first, then the current numbers, then the name",
          "List every task you did, then the tasks left",
          "Read the notes aloud from the beginning"
        ],
        correct: 0,
        why: "ISBAR and SBAR put the identification and the situation first so the listener knows what they are hearing, and end in a recommendation so the next step is explicit. The order is the point: it makes the handover usable under pressure.",
        source: {
          label: "Nursing recruitment channel (Telegram), reported Al Nas interview topics",
          url: "https://t.me/nursingrecruitmentchannel/11497"
        }
      },
      {
        id: "ans-g1",
        origin: "generic",
        prompt: "A patient with 30% burns arrives in the first hour. Which measurement best guides fluid resuscitation?",
        options: [
          "Hourly urine output, kept at about 0.5 mL/kg per hour in an adult",
          "The patient's thirst",
          "Daily weight",
          "The dressing's condition"
        ],
        correct: 0,
        why: "Urine output is the bedside measure of whether resuscitation is working, targeted at about 0.5 mL/kg per hour in adults. Thirst, weight and dressings do not tell you about perfusion hour by hour.",
        source: {
          label: "General burn-care preparation",
          url: null
        }
      },
      {
        id: "ans-g2",
        origin: "generic",
        prompt: "A patient with facial burns is hoarse and has a harsh cough. What do you do?",
        options: [
          "Escalate immediately for airway assessment, and stay with the patient",
          "Document it and reassess at the next round",
          "Give oxygen by nasal cannula and continue",
          "Reassure the patient and offer a drink"
        ],
        correct: 0,
        why: "Hoarseness, a harsh cough, soot or singed nasal hair signal an inhalation injury that can close the airway as oedema develops. That is an immediate escalation, not an observation to record.",
        source: {
          label: "General burn-care preparation",
          url: null
        }
      },
      {
        id: "ans-g3",
        origin: "generic",
        prompt: "When is the best time to give analgesia before a burn dressing change?",
        options: [
          "Before the procedure, at the time the prescribed drug peaks, so the dressing can be done with the patient comfortable",
          "After the dressing, once the pain starts",
          "Only if the patient asks during the procedure",
          "At the routine drug round, whenever that falls"
        ],
        correct: 0,
        why: "Burn dressing changes are predictably painful, so analgesia is given ahead of time, at the drug's peak, not after the pain has started. Uncontrolled pain also makes the next dressing harder for everyone.",
        source: {
          label: "General burn-care preparation",
          url: null
        }
      },
      {
        id: "ans-g4",
        origin: "generic",
        prompt: "Which is correct for a burn wound at the first dressing?",
        options: [
          "Aseptic technique, no ice on the wound, and a dressing that keeps it covered and warm",
          "Ice packs to stop the burning process",
          "Leave it open to the air to dry",
          "Clean it with alcohol before covering"
        ],
        correct: 0,
        why: "Burns are managed with cooling under running water early, then a clean, non-adherent covering and analgesia. Ice causes vasoconstriction and deepens the injury, drying delays healing, and alcohol damages the tissue further.",
        source: {
          label: "General burn-care preparation",
          url: null
        }
      }
    ],
    country: "Egypt",
    logo_source: "https://alnas-hospital.com/storage/settings/01KDPWEBGCH01217J2DDVTJSF6.png",
    photo: "photos/al-nas.webp",
    photo_source: "https://alnas-hospital.com/storage/1131/01M5CQ3YHAZBFXWKNF1KSXX82H.jpg",
    finding: "7 questions reported from this hospital's interview, each with its source, plus 4 general. Hiring route from their own careers page.",
    photos: [
      {
        src: "photos/al-nas-g2.webp",
        caption: "Neonatal intensive care unit",
        alt: "Nurses caring for a baby in the neonatal unit",
        credit: "the hospital's own website",
        section: "The wards"
      },
      {
        src: "photos/al-nas-g3.webp",
        caption: "Operating theatre",
        alt: "The operating theatre in use",
        credit: "the hospital's own website",
        section: "The wards"
      },
      {
        src: "photos/al-nas-g4.webp",
        caption: "The nursing and medical team",
        alt: "The hospital team in the lobby",
        credit: "the hospital's own website",
        section: "Overview"
      }
    ]
  },
  {
    id: "saudi-german",
    kind: "hospital",
    name: "Saudi German Hospital — Cairo",
    short: "Saudi German",
    city: "Cairo",
    rank: 3,
    logo: "logos/saudi-german.png",
    listed: {
      label: "Newsweek · Best Specialized Hospitals Middle East 2027",
      url: "https://rankings.newsweek.com/best-specialized-hospitals-middle-east-2027"
    },
    note: null,
    hiring: {
      source: {
        label: "Saudi German Health careers, nursing opportunities",
        url: "https://career.saudigermanhealth.com/departments/nursing-opportunities"
      },
      lines: [
        "Nursing has its own opportunities page on the group's careers site.",
        "Applications are made through the group's Taleo recruitment portal, where the nursing job field can be filtered.",
        "The group also runs recruitment days and posts them on its careers LinkedIn page."
      ]
    },
    notes: [
      {
        text: "A registered nurse reported a first interview with the head of department and then the director of nursing, either the same day or on a second visit, with CV-based and situational nursing questions. The report is for the group, not specifically the Cairo branch.",
        source: {
          label: "Glassdoor, Saudi German Hospitals Group interview reports",
          url: "https://www.glassdoor.co.uk/Interview/Saudi-German-Hospitals-Group-Interview-Questions-E393226.htm"
        }
      }
    ],
    items: [
      {
        id: "sgh-a1",
        origin: "account",
        prompt: "A patient with diabetic ketoacidosis is admitted. Which set of actions comes first?",
        options: [
          "IV fluid resuscitation, an insulin infusion, and potassium monitoring with replacement as prescribed",
          "A long-acting insulin dose and a light diet",
          "Oral rehydration and a repeat glucose in four hours",
          "Bicarbonate and a diuretic"
        ],
        correct: 0,
        why: "DKA is treated with fluids first, then a fixed-rate insulin infusion, with potassium checked and replaced because insulin drives potassium into the cells. Bicarbonate is reserved for specific severe cases and is not routine.",
        source: {
          label: "Published account of the Saudi German interview (LinkedIn post), DKA question",
          url: "https://www.linkedin.com/posts/ibrahim-jamal-a1823439a_%D8%A3%D8%B4%D9%87%D9%80%D9%80%D9%80%D8%B1-%D8%A7%D8%B3%D8%A6%D9%84%D9%87-%D8%A7%D9%84%D8%A7%D9%86%D8%AA%D8%B1%D9%81%D9%8A%D9%88%D9%88%D9%88%D9%88-%D9%85%D8%B3%D8%AA%D8%B4%D9%81%D9%89-%D8%A7%D9%84%D8%B3%D8%B9%D9%88%D8%AF%D9%8A-activity-7520178086181498880-2Ah7"
        }
      },
      {
        id: "sgh-a2",
        origin: "account",
        prompt: "When should the rapid response team be called?",
        options: [
          "When a patient meets the deterioration criteria, before an arrest rather than after one",
          "Only after a cardiac arrest has started",
          "When the ward is short of staff",
          "Only when a doctor asks you to"
        ],
        correct: 0,
        why: "The rapid response team exists to be called early, on the triggers: a rising respiratory rate, falling saturation, new confusion, a falling blood pressure. Calling it after an arrest defeats the whole point of having it.",
        source: {
          label: "Published account of the Saudi German interview (LinkedIn post), RRT question",
          url: "https://www.linkedin.com/posts/ibrahim-jamal-a1823439a_%D8%A3%D8%B4%D9%87%D9%80%D9%80%D9%80%D8%B1-%D8%A7%D8%B3%D8%A6%D9%84%D9%87-%D8%A7%D9%84%D8%A7%D9%86%D8%AA%D8%B1%D9%81%D9%8A%D9%88%D9%88%D9%88%D9%88-%D9%85%D8%B3%D8%AA%D8%B4%D9%81%D9%89-%D8%A7%D9%84%D8%B3%D8%B9%D9%88%D8%AF%D9%8A-activity-7520178086181498880-2Ah7"
        }
      },
      {
        id: "sgh-g1",
        origin: "generic",
        prompt: "A patient with COPD has an SpO2 of 99% on 4 litres of oxygen. What do you do?",
        options: [
          "Review the prescription and the target range, and reduce the oxygen towards the prescribed target",
          "Leave it, a high saturation is always good",
          "Increase the oxygen to keep it above 98%",
          "Stop the oxygen completely and recheck in an hour"
        ],
        correct: 0,
        why: "In COPD the target range is usually 88 to 92%, and too much oxygen can raise the carbon dioxide. The safe action is to work to the prescribed target and reassess, not to chase a normal saturation or to stop oxygen abruptly.",
        source: {
          label: "General medical-ward preparation",
          url: null
        }
      },
      {
        id: "sgh-g2",
        origin: "generic",
        prompt: "An older patient becomes suddenly confused on day two of admission. What is your first move?",
        options: [
          "Assess for a cause: hypoxia, infection, pain, constipation, drugs and hypoglycaemia, and escalate",
          "Ask for a sedative so they stay in bed",
          "Move them nearer the nurses' station and continue",
          "Record it as part of their dementia"
        ],
        correct: 0,
        why: "New confusion is a symptom with a cause, and in an older inpatient the common ones are infection, hypoxia, pain, constipation, a new drug and low glucose. Sedation hides the symptom and increases falls and delirium.",
        source: {
          label: "General medical-ward preparation",
          url: null
        }
      },
      {
        id: "sgh-g3",
        origin: "generic",
        prompt: "A patient with acute kidney injury has had 200 mL of urine in 12 hours. What is your priority?",
        options: [
          "Report the falling output, check the fluid balance and weight, and review the drugs that are renally cleared",
          "Encourage more oral fluids and recheck tomorrow",
          "Give a diuretic to make more urine",
          "Record it and wait for the morning round"
        ],
        correct: 0,
        why: "Oliguria in AKI needs prompt review: the fluid balance, the weight, the bloods, and the drugs that accumulate when the kidneys are failing. A diuretic makes urine without improving the kidney, and waiting loses time.",
        source: {
          label: "General medical-ward preparation",
          url: null
        }
      },
      {
        id: "sgh-g4",
        origin: "generic",
        prompt: "Which patient should be seen first in a busy medical ward?",
        options: [
          "A patient with a new systolic murmur, fever and a raised respiratory rate",
          "A patient requesting a shower",
          "A patient whose family is waiting to speak to the doctor",
          "A patient asking for their discharge summary"
        ],
        correct: 0,
        why: "New murmur with fever and tachypnoea suggests endocarditis or sepsis and needs assessment now. The others are requests that can be scheduled; the clinical picture cannot.",
        source: {
          label: "General medical-ward preparation",
          url: null
        }
      }
    ],
    country: "Egypt",
    logo_source: "https://sgheg.com/images/logos/SGH-cairo-logo-02-min.webp",
    photo: "photos/saudi-german.webp",
    photo_source: "https://sgheg.com/images/about/Cairo-min_result.webp",
    finding: "2 questions reported from this hospital's interview, each with its source, plus 4 general. Hiring route from their own careers site.",
    photos: [
      {
        src: "photos/saudi-german-g2.webp",
        caption: "The group’s Alexandria branch",
        alt: "Saudi German Hospital Alexandria branch",
        credit: "the hospital's own website",
        section: "Overview"
      }
    ]
  },
  {
    id: "dar-al-fouad",
    kind: "hospital",
    name: "Dar Al Fouad Hospital",
    short: "Dar Al Fouad",
    city: "Nasr City · 6th of October",
    rank: 4,
    logo: "logos/dar-al-fouad.png",
    listed: {
      label: "Newsweek · Best Specialized Hospitals Middle East 2027",
      url: "https://rankings.newsweek.com/best-specialized-hospitals-middle-east-2027"
    },
    note: null,
    hiring: {
      source: {
        label: "Alameda Healthcare careers page (Dar Al Fouad's group)",
        url: "https://alameda-hc.com/careers/"
      },
      lines: [
        "Applications go through the group's careers page, by form or by phone.",
        "The page sets out the training and development offer, benefits and internal promotion route rather than a list of steps.",
        "The hospital advertises nursing vacancies through the group and through recruitment posts."
      ]
    },
    notes: [
      {
        text: "A candidate reported applying in person or by email, a reply in about three weeks, and an interview with the deputy medical director.",
        source: {
          label: "Glassdoor, Dar Al Fouad Hospital interview reports",
          url: "https://www.glassdoor.co.uk/Interview/Dar-Al-Fouad-Hospital-Interview-Questions-E258329.htm"
        }
      }
    ],
    items: [
      {
        id: "daf-a1",
        origin: "account",
        prompt: "Which of these is one of the International Patient Safety Goals?",
        options: [
          "Identify patients correctly",
          "Reduce the cost of consumables",
          "Shorten the discharge paperwork",
          "Increase the number of beds per nurse"
        ],
        correct: 0,
        why: "The International Patient Safety Goals are about correct identification, effective communication, safe high-alert medications, safe surgery, infection control and falls risk. They are clinical safety aims, not operational targets.",
        source: {
          label: "Nursing recruitment channel (Telegram), reported Dar Al Fouad interview topics",
          url: "https://t.me/nursingrecruitmentchannel/11496"
        }
      },
      {
        id: "daf-a2",
        origin: "account",
        prompt: "Which of these is one of the WHO's five moments for hand hygiene?",
        options: [
          "Before touching a patient",
          "Before writing in the notes",
          "After answering the phone",
          "Before entering the building"
        ],
        correct: 0,
        why: "The five moments are before touching a patient, before a clean procedure, after body fluid exposure risk, after touching a patient, and after touching the patient's surroundings. Notes, phones and corridors are not the moments.",
        source: {
          label: "Nursing recruitment channel (Telegram), reported Dar Al Fouad interview topics",
          url: "https://t.me/nursingrecruitmentchannel/11496"
        }
      },
      {
        id: "daf-a3",
        origin: "account",
        prompt: "What is GAHAR?",
        options: [
          "Egypt's General Authority for Healthcare Accreditation and Regulation",
          "A Saudi classification system for nurses",
          "A type of central venous catheter",
          "An international hand-hygiene campaign"
        ],
        correct: 0,
        why: "GAHAR is the Egyptian authority that accredits and regulates healthcare facilities, and its standards are what an Egyptian hospital is surveyed against. Knowing the local accreditor is part of knowing the ward you are applying to.",
        source: {
          label: "Nursing recruitment channel (Telegram), reported Dar Al Fouad interview topics",
          url: "https://t.me/nursingrecruitmentchannel/11496"
        }
      },
      {
        id: "daf-a4",
        origin: "account",
        prompt: "A patient arrives with sudden weakness on one side and slurred speech. Which statement is correct?",
        options: [
          "Imaging comes first, because clot-busting treatment is for ischaemic stroke and is dangerous in haemorrhage",
          "Thrombolysis is safe in every stroke",
          "Stroke care starts after the 24-hour observation period",
          "The type of stroke does not change the treatment"
        ],
        correct: 0,
        why: "Ischaemic and haemorrhagic stroke look the same at the bedside and are treated in opposite ways, so imaging decides the path. Time still matters: the assessment and the scan are done urgently, not after a day of observation.",
        source: {
          label: "Nursing recruitment channel (Telegram), reported Dar Al Fouad interview topics",
          url: "https://t.me/nursingrecruitmentchannel/11496"
        }
      },
      {
        id: "daf-a5",
        origin: "account",
        prompt: "Which of these is a high-alert medication that needs an independent second check?",
        options: [
          "Insulin",
          "Paracetamol",
          "Saline 0.9% flush",
          "A multivitamin tablet"
        ],
        correct: 0,
        why: "High-alert medicines carry a heightened risk of serious harm when they go wrong: insulin, heparin, concentrated potassium, opioids, chemotherapy. They are the ones with an independent double check and clear labelling.",
        source: {
          label: "Nursing recruitment channel (Telegram), reported Dar Al Fouad interview topics",
          url: "https://t.me/nursingrecruitmentchannel/11496"
        }
      },
      {
        id: "daf-a6",
        origin: "account",
        prompt: "A red area over the sacrum does not blanch when pressed, and the skin is intact. Which pressure injury stage is this?",
        options: [
          "Stage 1",
          "Stage 2",
          "Stage 3",
          "Deep tissue injury with full-thickness loss"
        ],
        correct: 0,
        why: "Non-blanching redness with intact skin is a stage 1 pressure injury: the tissue is damaged but the skin has not broken. Stage 2 is partial-thickness loss, and stages 3 and 4 involve full-thickness loss.",
        source: {
          label: "Nursing recruitment channel (Telegram), reported Dar Al Fouad interview topics",
          url: "https://t.me/nursingrecruitmentchannel/11496"
        }
      },
      {
        id: "daf-g1",
        origin: "generic",
        prompt: "Which solution needs a central line rather than a peripheral cannula?",
        options: [
          "Total parenteral nutrition",
          "0.9% sodium chloride",
          "A single dose of IV paracetamol",
          "5% glucose over four hours"
        ],
        correct: 0,
        why: "TPN is hyperosmolar and irritant, so it goes through a central line where the flow dilutes it. Given peripherally it causes phlebitis and tissue damage. Isotonic fluids and a single small dose are fine peripherally.",
        source: {
          label: "General ward preparation",
          url: null
        }
      },
      {
        id: "daf-g2",
        origin: "generic",
        prompt: "Which practice reduces central line associated bloodstream infection?",
        options: [
          "Hand hygiene, full barrier precautions at insertion, chlorhexidine skin prep, and daily review of whether the line is still needed",
          "Changing the dressing every day regardless of condition",
          "Routine replacement of the line every 72 hours",
          "Flushing with antibiotics at the end of each shift"
        ],
        correct: 0,
        why: "The CLABSI bundle is insertion care plus daily necessity review. Routine line replacement and antibiotic flushes do not prevent infection and add their own risks; dressings change when soiled or loose, not on a fixed daily rule.",
        source: {
          label: "General ward preparation",
          url: null
        }
      },
      {
        id: "daf-g3",
        origin: "generic",
        prompt: "A post-operative patient has a temperature of 38.5C on day three with a cough. What is your priority?",
        options: [
          "Assess the chest and the wound, take the observations in full, and escalate for review and cultures",
          "Give paracetamol and record the temperature as normal",
          "Wait for the routine daily bloods",
          "Remove the dressing to let air at the wound"
        ],
        correct: 0,
        why: "Day-three fever after surgery points at the chest, the wound or a line, and the assessment is what tells them apart. Paracetamol hides the fever without treating the cause, and opening a clean dressing invites infection in.",
        source: {
          label: "General ward preparation",
          url: null
        }
      },
      {
        id: "daf-g4",
        origin: "generic",
        prompt: "What is the correct action when a patient's IV site is red, swollen and painful?",
        options: [
          "Stop the infusion, remove the cannula, elevate the limb and document and report it",
          "Slow the infusion and keep using the site",
          "Flush the cannula to check it still works",
          "Apply a warm compress and continue the infusion"
        ],
        correct: 0,
        why: "Redness, swelling and pain at the site is phlebitis or infiltration: the infusion stops, the cannula comes out, the limb is elevated and the event is documented and reported. Flushing or continuing pushes fluid into the tissue.",
        source: {
          label: "General ward preparation",
          url: null
        }
      }
    ],
    country: "Egypt",
    logo_source: "https://daralfouadnasrcity.alameda-hc.com/wp-content/uploads/sites/3/2025/02/dar-logo.png",
    photo: "photos/dar-al-fouad.webp",
    photo_source: "https://daralfouadnasrcity.alameda-hc.com/wp-content/uploads/sites/3/2024/02/DSC_3077-1-scaled.jpg",
    finding: "6 questions reported from this hospital's interview, each with its source, plus 4 general. Hiring route through the group's careers page.",
    photos: [
      {
        src: "photos/dar-al-fouad-g2.webp",
        caption: "Operating theatre",
        alt: "Operating theatre",
        credit: "the hospital's own website",
        section: "The wards"
      },
      {
        src: "photos/dar-al-fouad-g3.webp",
        caption: "MRI suite",
        alt: "MRI scanner room",
        credit: "the hospital's own website",
        section: "The wards"
      },
      {
        src: "photos/dar-al-fouad-g4.webp",
        caption: "CT scanner room",
        alt: "CT scanner room",
        credit: "the hospital's own website",
        section: "The wards"
      }
    ]
  },
  {
    id: "cleopatra",
    kind: "hospital",
    name: "Cleopatra Hospital — Heliopolis",
    short: "Cleopatra",
    city: "Cairo · Heliopolis",
    rank: 5,
    logo: "logos/cleopatra.png",
    listed: {
      label: "Newsweek · Best Specialized Hospitals Middle East 2027",
      url: "https://rankings.newsweek.com/best-specialized-hospitals-middle-east-2027"
    },
    note: null,
    hiring: {
      source: {
        label: "Cleopatra Hospitals Group careers page",
        url: "https://www.cleopatrahospitals.com/en/careers/"
      },
      lines: [
        "The careers page sets out recruitment, training and development, performance review, benefits and rewards.",
        "It describes an internship programme for medical and non-medical graduates rather than a published step-by-step hiring route.",
        "Vacancies are advertised by the group; the careers page itself does not publish a live list."
      ]
    },
    notes: [],
    items: [
      {
        id: "clp-g1",
        origin: "generic",
        prompt: "Four patients arrive at the same time. Which one do you see first?",
        options: [
          "An adult with severe difficulty breathing and a silent chest",
          "An adult with a sprained ankle",
          "A child with a rash and no fever",
          "An adult asking for a sick-leave certificate"
        ],
        correct: 0,
        why: "A silent chest with severe respiratory distress is imminent respiratory failure and outranks everything else in the queue. Triage is about the threat to the airway, breathing and circulation, not about who arrived first.",
        source: {
          label: "General emergency preparation",
          url: null
        }
      },
      {
        id: "clp-g2",
        origin: "generic",
        prompt: "A patient with a suspected fracture has a pale, cold, pulseless foot. What is your priority?",
        options: [
          "Escalate immediately as a vascular emergency and keep the limb still and at the level ordered",
          "Give analgesia and wait for the X-ray",
          "Ask the patient to wiggle their toes to check",
          "Apply a tight bandage to support the fracture"
        ],
        correct: 0,
        why: "A pale, cold, pulseless limb is a threatened limb: the blood supply is compromised and the clock is running. It needs the orthopaedic or vascular team now, not an X-ray queue, and never a tighter bandage.",
        source: {
          label: "General emergency preparation",
          url: null
        }
      },
      {
        id: "clp-g3",
        origin: "generic",
        prompt: "Which is the correct sequence when a patient collapses in the corridor?",
        options: [
          "Check safety and response, call for help and the arrest team, open the airway and check breathing, then start CPR",
          "Start CPR immediately without checking anything",
          "Move the patient to a bed first",
          "Find the patient's notes before starting"
        ],
        correct: 0,
        why: "The order is safety, response, help, airway and breathing, then compressions. Calling for help early is what brings the team and the defibrillator; moving the patient or hunting for notes wastes the first minute.",
        source: {
          label: "General emergency preparation",
          url: null
        }
      },
      {
        id: "clp-g4",
        origin: "generic",
        prompt: "A patient is brought in after a road traffic collision and is drowsy. Which observation do you record first?",
        options: [
          "Airway, breathing and circulation, with the level of consciousness",
          "Weight and height",
          "The full past medical history",
          "The insurance details"
        ],
        correct: 0,
        why: "In a trauma arrival the primary survey comes before any history: airway with cervical spine control, breathing, circulation, disability and exposure. Paperwork and history follow once the patient is safe.",
        source: {
          label: "General emergency preparation",
          url: null
        }
      }
    ],
    country: "Egypt",
    logo_source: "https://cleopatrahospitals.com/themekit/media/logos/logo_en.png",
    finding: "Official careers page found, no live vacancy list and no published interview account. The questions here are general preparation and say so."
  },
  {
    id: "kfshrc",
    kind: "hospital",
    name: "King Faisal Specialist Hospital & Research Centre",
    short: "KFSH&RC",
    city: "Riyadh · Jeddah · Madinah",
    country: "Saudi Arabia",
    rank: 1,
    logo: "logos/kfshrc.svg",
    logo_source: "https://www.kfshrc.edu.sa/-/media/project/kfshrc-new/header/logo.svg",
    listed: {
      label: "KFSH&RC careers portal",
      url: "https://services.kfshrc.edu.sa/en/home/careers"
    },
    note: "One of the two Saudi referral centres nurses most often ask about. No published nursing interview question set exists for it, so this card carries the hiring route, the shape of the interview and general preparation, not a question list presented as theirs.",
    hiring: {
      source: {
        label: "KFSH&RC recruitment process (official)",
        url: "https://services.kfshrc.edu.sa/en/home/careers/recruitmentprocess"
      },
      lines: [
        "Applications go through the KFSH&RC careers portal, which lists nursing posts across Riyadh, Jeddah and Madinah.",
        "The portal publishes the recruitment process step by step, from screening to the panel interview and the offer.",
        "Expect the interview in English for clinical posts: the panel assesses clinical reasoning and communication in English, not just your CV."
      ]
    },
    notes: [
      {
        text: "The interview is usually a panel of two to four people, held in person or remotely, and it weighs problem solving and handling pressure heavily alongside communication and knowledge of hospital policy. Reported for KFSH&RC by a Saudi careers site, not by the hospital.",
        source: {
          label: "abdullah9vi.com, KFSH&RC interview guide, read 8 Dec 2026",
          url: "https://www.abdullah9vi.com/2026/05/kfshrc-interview-guide-2026.html"
        }
      }
    ],
    items: [
      {
        id: "kfsh-g1",
        origin: "generic",
        prompt: "A patient's family asks you a question about the diagnosis that the doctor has not yet discussed with them. What do you say?",
        options: [
          "Answer it, since they have a right to know",
          "Explain that the doctor will discuss the plan, offer to arrange that conversation, and stay with them",
          "Say you are not allowed to talk to families",
          "Refer them to the hospital website"
        ],
        correct: 1,
        why: "Explaining the diagnosis is the treating doctor's job. Your job is to keep the family informed about nursing care, arrange the conversation they need, and not leave them feeling dismissed.",
        source: {
          label: "General preparation, not this hospital's question"
        }
      },
      {
        id: "kfsh-g2",
        origin: "generic",
        prompt: "Two of your patients need attention at the same moment. How do you decide who first?",
        options: [
          "Whichever room is closer",
          "The one whose observation is most abnormal, using an ABCDE assessment, and call for help for the other",
          "The one who called first",
          "The one whose family is present"
        ],
        correct: 1,
        why: "Priority follows physiology, not order of asking. Assess both briefly with ABCDE, start on the more unstable patient, and escalate for a second nurse rather than trying to be in two places.",
        source: {
          label: "General preparation, not this hospital's question"
        }
      },
      {
        id: "kfsh-g3",
        origin: "generic",
        prompt: "You realise you gave a medication an hour early. What do you do first?",
        options: [
          "Record it as given at the correct time",
          "Assess the patient and tell the nurse in charge and the prescriber",
          "Wait to see whether anything happens",
          "Write an incident report and tell nobody"
        ],
        correct: 1,
        why: "Patient safety comes before paperwork or reputation. Assess, escalate, monitor, then document honestly and file the incident report.",
        source: {
          label: "General preparation, not this hospital's question"
        }
      },
      {
        id: "kfsh-g4",
        origin: "generic",
        prompt: "Why do you want to work at a referral centre rather than a general hospital?",
        options: [
          "Because the salary is higher",
          "Because the cases are more complex and the standards and teaching are stronger, and say what you bring to that",
          "Because it is closer to home",
          "Because it is easier work"
        ],
        correct: 1,
        why: "Referral centres select for nurses who want complex cases and continuous learning. Name the specific area you want to grow in and what you already do well.",
        source: {
          label: "General preparation, not this hospital's question"
        }
      }
    ],
    finding: "Official careers portal and recruitment process found. No published nursing question set from the hospital or its candidates was found; the preparation here is general and says so."
  },
  {
    id: "kfmc",
    kind: "hospital",
    name: "King Fahad Medical City",
    short: "KFMC",
    city: "Riyadh",
    country: "Saudi Arabia",
    rank: 2,
    logo: "logos/kfmc.png",
    logo_source: "https://www.kfmc.med.sa/_catalogs/masterpage/Responsive/images/logo-01.png",
    photo: "photos/kfmc.webp",
    photo_source: "https://www.kfmc.med.sa/EN/HomeSlider/12.jpg",
    listed: {
      label: "KFMC careers portal",
      url: "https://vacancy.kfmc.med.sa/EN/Vacancies.aspx"
    },
    note: "A large Ministry of Health medical city in Riyadh. It publishes its recruitment journey but no nursing interview questions, so this card gives you the route, what the process looks like and general preparation rather than a question list under its name.",
    hiring: {
      source: {
        label: "KFMC Recruitment Journey (official)",
        url: "https://www.kfmc.med.sa/EN/JoinUs/Pages/Recruitment.aspx"
      },
      lines: [
        "Search the vacancies portal for the post, then apply online: you must register a username and password before you can submit a CV.",
        "Name exactly as written in your passport, current contact numbers, and the highest degree you hold with the programme dates in month and year.",
        "List each role separately if you held more than one job in the same organisation, and account for any gap in employment."
      ]
    },
    items: [
      {
        id: "kfmc-g1",
        origin: "generic",
        prompt: "How would you prepare a patient for a procedure they are anxious about?",
        options: [
          "Tell them not to worry and get on with it",
          "Explain what will happen step by step, check what they understood, answer questions and get consent",
          "Give them the leaflet and leave them to read it",
          "Ask the doctor to explain everything"
        ],
        correct: 1,
        why: "Anxiety drops when the patient knows the sequence and has had a chance to ask. Explaining, checking understanding and confirming consent is the nursing part; the leaflet alone is not.",
        source: {
          label: "General preparation, not this hospital's question"
        }
      },
      {
        id: "kfmc-g2",
        origin: "generic",
        prompt: "A colleague asks you to witness a controlled drug check while they are clearly rushed. What do you do?",
        options: [
          "Sign quickly to keep the ward moving",
          "Do the check properly, count together and confirm the entry before signing",
          "Refuse to witness at all",
          "Sign and report it later"
        ],
        correct: 1,
        why: "The signature is a legal record that the count happened. Doing it properly takes seconds; doing it fast is how discrepancies and harm begin.",
        source: {
          label: "General preparation, not this hospital's question"
        }
      },
      {
        id: "kfmc-g3",
        origin: "generic",
        prompt: "You suspect a patient is being harmed at home. What are your first steps?",
        options: [
          "Ask the family directly and accept their answer",
          "Assess and document objectively, follow the hospital safeguarding policy and escalate to the named safeguarding lead",
          "Do nothing without proof",
          "Tell the patient to call the police"
        ],
        correct: 1,
        why: "Suspicion is enough to escalate. Document what you observed in the patient's own words, follow the safeguarding pathway, and do not investigate alone.",
        source: {
          label: "General preparation, not this hospital's question"
        }
      },
      {
        id: "kfmc-g4",
        origin: "generic",
        prompt: "What would you do in your first month here to become safe on the ward?",
        options: [
          "Wait to be told what to do",
          "Learn the ward's policies, the emergency trolley, the escalation numbers and who to ask, and ask for a preceptor",
          "Only do tasks you already know",
          "Work extra shifts to learn faster"
        ],
        correct: 1,
        why: "Safety comes from knowing the local system: policies, equipment location, escalation route and a named person to check with. Say that plainly.",
        source: {
          label: "General preparation, not this hospital's question"
        }
      }
    ],
    finding: "Official recruitment route and process found. No published nursing interview questions from this hospital or its candidates were found, so the questions here are general preparation and say so.",
    photos: [
      {
        src: "photos/kfmc-g2.webp",
        caption: "Main entrance",
        alt: "Main entrance with the flag line",
        credit: "the hospital's own website",
        section: "Overview"
      },
      {
        src: "photos/kfmc-g3.webp",
        caption: "The campus from the road",
        alt: "The campus seen from the road",
        credit: "the hospital's own website",
        section: "Overview"
      },
      {
        src: "photos/kfmc-g4.webp",
        caption: "Buildings and grounds",
        alt: "Hospital buildings and landscaped grounds",
        credit: "the hospital's own website",
        section: "Overview"
      },
      {
        src: "photos/kfmc-g5.webp",
        caption: "The medical city in Riyadh",
        alt: "The medical city in its Riyadh setting",
        credit: "the hospital's own website",
        section: "Overview"
      }
    ]
  },
  {
    id: "al-salam",
    kind: "hospital",
    name: "As-Salam International Hospital",
    short: "As-Salam",
    city: "Maadi, Cairo",
    country: "Egypt",
    rank: 4,
    logo: "logos/al-salam.png",
    logo_source: "https://assalammaadi.alameda-hc.com/wp-content/uploads/sites/11/2024/07/logo-assih-updated.-ENG-1.png",
    photo: "photos/al-salam.webp",
    photo_source: "https://assalammaadi.alameda-hc.com/wp-content/uploads/sites/11/2024/03/760.jpg",
    photos: [
      {
        src: "photos/al-salam-g2.webp",
        caption: "Operating theatre",
        alt: "Operating theatre",
        credit: "the hospital's own website",
        section: "The wards"
      },
      {
        src: "photos/al-salam-g3.webp",
        caption: "Imaging suite",
        alt: "Imaging suite",
        credit: "the hospital's own website",
        section: "The wards"
      },
      {
        src: "photos/al-salam-g4.webp",
        caption: "Patient room",
        alt: "Patient room",
        credit: "the hospital's own website",
        section: "The wards"
      },
      {
        src: "photos/al-salam-g5.webp",
        caption: "Intensive care bed space",
        alt: "Intensive care bed space",
        credit: "the hospital's own website",
        section: "The wards"
      }
    ],
    profile: "A private hospital in Maadi, Cairo, part of the Alameda Healthcare group. It is organised around centres of excellence rather than loose departments: cancer care, cardiac sciences, orthopaedics, spine and joints, minimally invasive and robotic surgery, renal sciences, respiratory disease, neurosciences, and gastrointestinal and liver transplants.",
    profile_source: {
      label: "As-Salam International Hospital, own site",
      url: "https://assalammaadi.alameda-hc.com/"
    },
    accreditation: {
      label: "JCI (Joint Commission International)",
      source: {
        label: "As-Salam International Hospital, accreditations page, read 8 Dec 2026",
        url: "https://assalammaadi.alameda-hc.com/accreditations/"
      }
    },
    listed: {
      label: "As-Salam careers page",
      url: "https://assalammaadi.alameda-hc.com/careers-2/"
    },
    note: "A heavy Cairo name and JCI accredited. No published nursing interview account exists for it that I could find, so this card gives the hiring route, the profile, the accreditations and general preparation, and says so.",
    hiring: {
      source: {
        label: "As-Salam International Hospital careers page (official)",
        url: "https://assalammaadi.alameda-hc.com/careers-2/"
      },
      lines: [
        "Vacancies are posted on the hospital's own careers page, grouped by the role, with the job summary and the qualifications for each.",
        "The page lists the posts open at the time of reading; nursing posts appear there when they are open, so check it rather than sending a CV blind.",
        "The group hotline for enquiries is 19885."
      ]
    },
    framing: {
      labelled: "General preparation. As-Salam does not publish its nursing interview format and no candidate account was found, so this is guidance rather than a report of their interview.",
      parts: [
        "Most private-hospital nursing interviews in Egypt run in two passes: a short screening conversation with HR, then a technical panel with nursing management from the department you applied to.",
        "Expect the technical pass to stay in your specialty. If you applied to ICU, they will ask ICU. If you applied to oncology, they will ask oncology.",
        "Expect at least one question about a situation you handled, and one about a policy you follow: hand hygiene, medication safety, or patient identification."
      ],
      say: [
        "Answer in the order you would act: assess, escalate, then document.",
        "Name the policy you would follow by what it does, not by its number.",
        "Say what you have not done yet, and how you would learn it."
      ],
      avoid: [
        "Do not claim experience you cannot describe in detail; the next question will find it.",
        "Do not criticise a previous employer or manager.",
        "Do not answer a clinical question with a guess. Say how you would find the answer and who you would ask."
      ]
    },
    items: [
      {
        id: "asl-g1",
        origin: "generic",
        prompt: "A patient on your ward becomes suddenly short of breath and their oxygen saturation is falling. What do you do first?",
        options: [
          "Wait for the doctor's round",
          "Sit them upright, give oxygen per protocol, call for help and start an ABCDE assessment",
          "Document the observation and recheck in an hour",
          "Send them to radiology yourself"
        ],
        correct: 1,
        why: "Position and oxygen buy time while help arrives, and ABCDE tells you and the team what is actually failing. Documenting and waiting are the two ways this goes wrong.",
        source: {
          label: "General preparation, not this hospital's question"
        }
      },
      {
        id: "asl-g2",
        origin: "generic",
        prompt: "You are asked to give a drug you have not given before. What do you do?",
        options: [
          "Give it, the prescription is signed",
          "Check the prescription against the policy, look up the drug and confirm with a senior nurse or pharmacist before giving it",
          "Refuse and ask for another patient",
          "Give half the dose"
        ],
        correct: 1,
        why: "A signature is not the same as your competence. Checking the prescription, the reference and a senior colleague is the safe route and is expected of a new nurse.",
        source: {
          label: "General preparation, not this hospital's question"
        }
      },
      {
        id: "asl-g3",
        origin: "generic",
        prompt: "A patient's family is angry about a delay in treatment. What do you do?",
        options: [
          "Explain that the hospital is busy",
          "Listen, acknowledge what happened, tell them what you can do now and who will speak to them next",
          "Ask security to step in",
          "Tell them to complain formally"
        ],
        correct: 1,
        why: "Anger usually drops when someone listens and gives a concrete next step. Explaining the workload sounds like an excuse; escalation without listening escalates the anger.",
        source: {
          label: "General preparation, not this hospital's question"
        }
      },
      {
        id: "asl-g4",
        origin: "generic",
        prompt: "Why this hospital, and what do you want from the next two years here?",
        options: [
          "Any hospital is fine",
          "Name what this hospital is known for in your specialty, and the skill you want to build here",
          "Say you need the salary",
          "Say you want to be a manager"
        ],
        correct: 1,
        why: "It shows you looked at the place and know what you want to learn. A specific skill and a specific centre is the answer that lands.",
        source: {
          label: "General preparation, not this hospital's question"
        }
      }
    ],
    finding: "Official careers page, a sourced profile and JCI accreditation found. No published nursing interview account found, so the framing and the questions are labelled general preparation."
  }
];
const INTERVIEW_BANK = {
  version,
  updated,
  note,
  collections
};
const CATS = [
  { key: "critical", label: "ICU & critical care" },
  { key: "med-surg", label: "Medical-surgical" },
  { key: "pharmacology", label: "Pharmacology & medication" },
  { key: "paediatrics", label: "Paediatrics" },
  { key: "obstetrics", label: "Obstetrics & newborn" },
  { key: "emergency", label: "Emergency" },
  { key: "mental health", label: "Mental health" },
  { key: "community", label: "Community & public health" },
  { key: "fundamentals", label: "Fundamentals & skills" },
  { key: "anatomy", label: "Anatomy & physiology" },
  { key: "leadership", label: "Leadership" },
  { key: "research", label: "Research" },
  { key: "informatics", label: "Digital health" }
];
const BOOKS = [
  { slug: "nscc_medlang", file: "nscc_medlang.pdf", title: "Anatomy, Physiology and Medical Language", publisher: "Nova Scotia Community College Pressbooks", authors: "NSCC School of Health and Human Services", edition: 1, year: 2023, licence: "CC BY 4.0", source: "https://pressbooks.nscc.ca/medicallanguage/", categories: ["anatomy", "fundamentals"], purpose: "Anatomy and physiology paired with the medical language used to describe each body system.", pages: 669, mb: 159.8, download: "https://pressbooks.nscc.ca/medicallanguage/open/download?type=pdf" },
  { slug: "osx_clinicalskills", file: "osx_clinicalskills.pdf", title: "Clinical Nursing Skills", publisher: "OpenStax, Rice University", authors: "Christy Bowen, Chamberlain University, and contributing authors", edition: 1, year: 2026, licence: "CC BY-NC-SA 4.0", source: "https://openstax.org/details/books/clinical-nursing-skills", categories: ["fundamentals"], purpose: "OpenStax's skills text: procedure steps with clinical judgement prompts and NCLEX-style application.", pages: 1347, mb: 91.3, download: "https://assets.openstax.org/oscms-prodcms/media/documents/Clinical-Nursing-Skills-WEB.pdf" },
  { slug: "osx_fundamentals", file: "osx_fundamentals.pdf", title: "Fundamentals of Nursing", publisher: "OpenStax, Rice University", authors: "Christy Bowen; Lindsay Draper; Heather Moore", edition: 1, year: 2026, licence: "CC BY-NC-SA 4.0", source: "https://openstax.org/details/books/fundamentals-nursing", categories: ["fundamentals"], purpose: "The full fundamentals course built around the clinical judgement measurement model.", pages: 1961, mb: 92.1, download: "https://assets.openstax.org/oscms-prodcms/media/documents/Fundamentals_of_Nursing_-_WEB.pdf" },
  { slug: "healthalts", file: "healthalts.pdf", title: "Health Alterations", publisher: "WisTech Open / Open RN, Chippewa Valley Technical College", authors: "Kimberly Ernstmeyer; Elizabeth Christman (editors)", edition: 1, year: 2025, licence: "CC BY 4.0", source: "https://wtcs.pressbooks.pub/healthalts/", categories: ["med-surg", "critical"], purpose: "Medical-surgical conditions with the assessment findings, interventions and complications a nurse has to anticipate.", pages: 1816, mb: 52.1, download: "https://wtcs.pressbooks.pub/healthalts/open/download?type=pdf" },
  { slug: "tmu_communication", file: "tmu_communication.pdf", title: "Introduction to Communication in Nursing", publisher: "Toronto Metropolitan University Pressbooks", authors: "Jennifer Lapum; Oona St-Amant; Michelle Hughes; Joy Garmaise-Yee (editors)", edition: 1, year: 2020, licence: "CC BY-NC 4.0", source: "https://pressbooks.library.torontomu.ca/communicationnursing/", categories: ["fundamentals"], purpose: "Therapeutic communication, interviewing and interprofessional communication, with worked examples.", pages: 182, mb: 2.5, download: "https://pressbooks.library.torontomu.ca/communicationnursing/open/download?type=pdf" },
  { slug: "uwf_leadership", file: "uwf_leadership.pdf", title: "Leading Change in Health Systems: Strategies for RN-BSN Students", publisher: "University of West Florida Pressbooks", authors: "Kathy Andresen, DNP, MPH, RN, CNE; Charli Swanson", edition: 1, year: 2023, licence: "CC BY 4.0", source: "https://pressbooks.uwf.edu/nursingleadership/", categories: ["leadership"], purpose: "Change management, quality improvement and evidence-informed leadership for practising nurses.", pages: 242, mb: 1.9, download: "https://pressbooks.uwf.edu/nursingleadership/open/download?type=pdf" },
  { slug: "rebus_litreview", file: "rebus_litreview.pdf", title: "Literature Reviews for Education and Nursing Graduate Students", publisher: "Rebus Community", authors: "Linda Frederiksen; Sue F. Phelps", edition: 1, year: 2017, licence: "CC BY 4.0", source: "https://press.rebus.community/literaturereviewsedunursing/", categories: ["research"], purpose: "How to search, appraise and write a literature review, written for nursing graduate students.", pages: 142, mb: 6, download: "https://press.rebus.community/literaturereviewsedunursing/open/download?type=pdf" },
  { slug: "osx_maternal", file: "osx_maternal.pdf", title: "Maternal-Newborn Nursing", publisher: "OpenStax, Rice University", authors: "Amy Giles; Regina Prusinski; Laura Wallace", edition: 1, year: 2026, licence: "CC BY-NC-SA 4.0", source: "https://openstax.org/details/books/maternal-newborn-nursing", categories: ["obstetrics"], purpose: "Pregnancy, birth, postpartum and newborn care, including the high-risk conditions examiners test.", pages: 1241, mb: 58, download: "https://assets.openstax.org/oscms-prodcms/media/documents/Maternal-Newborn_Nursing-WEB.pdf" },
  { slug: "wtcs_medterm", file: "wtcs_medterm.pdf", title: "Medical Terminology 2e", publisher: "WisTech Open / Open RN, Chippewa Valley Technical College", authors: "Kimberly Ernstmeyer; Elizabeth Christman (editors)", edition: 2, year: 2024, licence: "CC BY 4.0", source: "https://wtcs.pressbooks.pub/medterm/", categories: ["fundamentals", "anatomy"], purpose: "Word roots, prefixes and suffixes, with the anatomy and clinical terms built from them.", pages: 1060, mb: 55.9, download: "https://wtcs.pressbooks.pub/medterm/open/download?type=pdf" },
  { slug: "uwf_medterm", file: "uwf_medterm.pdf", title: "Medical Terminology for Healthcare Professions", publisher: "University of West Florida Libraries", authors: "Andrea Nelson; Katherine Greene", edition: 1, year: 2020, licence: "CC BY 4.0", source: "https://pressbooks.uwf.edu/medicalterminology/", categories: ["fundamentals", "anatomy"], purpose: "A full medical terminology course with exercises, organised by body system.", pages: 525, mb: 82.5, download: "https://pressbooks.uwf.edu/medicalterminology/open/download?type=pdf" },
  { slug: "louis_medterm", file: "louis_medterm.pdf", title: "Medical Terminology: An Interactive Approach", publisher: "LOUIS Pressbooks (Louisiana Open Textbook Network)", authors: "Louisiana academic contributors", edition: 1, year: 2022, licence: "CC BY 4.0", source: "https://louis.pressbooks.pub/medicalterminology/", categories: ["fundamentals", "anatomy"], purpose: "Interactive medical terminology with self-checks, organised by body system.", pages: 392, mb: 30.7, download: "https://louis.pressbooks.pub/medicalterminology/open/download?type=pdf" },
  { slug: "osx_medsurg", file: "osx_medsurg.pdf", title: "Medical-Surgical Nursing", publisher: "OpenStax, Rice University", authors: "Christy Bowen; Bridget Carey; Jessica Palozie; Maren Reinholdt", edition: 1, year: 2026, licence: "CC BY-NC-SA 4.0", source: "https://openstax.org/details/books/medical-surgical-nursing", categories: ["med-surg", "critical"], purpose: "The largest OpenStax nursing text: every major medical-surgical condition with nursing care.", pages: 1557, mb: 69.4, download: "https://assets.openstax.org/oscms-prodcms/media/documents/Medical-Surgical_Nursing-WEB.pdf" },
  { slug: "uwf_mhverb2e", file: "uwf_mhverb2e.pdf", title: "Mental Health is a Verb: A Pocket Guide to Mental Health for Nursing Students (2nd edition)", publisher: "University of West Florida Pressbooks", authors: "Jake Bush, PhD, RN, CNE; Jill Van Der Like, DNP, MSN, RNC", edition: 2, year: 2023, licence: "CC BY-NC-SA 4.0", source: "https://pressbooks.uwf.edu/uwfmentalhealthnursing2e/", categories: ["mental health"], purpose: "A condensed clinical companion: mental status assessment, common disorders and what to do on shift.", pages: 246, mb: 6.2, download: "https://pressbooks.uwf.edu/uwfmentalhealthnursing2e/open/download?type=pdf" },
  { slug: "nursingadvancedskills", file: "nursingadvancedskills.pdf", title: "Nursing Advanced Skills", publisher: "WisTech Open / Open RN, Chippewa Valley Technical College", authors: "Kimberly Ernstmeyer; Elizabeth Christman (editors)", edition: 1, year: 2023, licence: "CC BY 4.0", source: "https://wtcs.pressbooks.pub/nursingadvancedskills/", categories: ["fundamentals", "critical"], purpose: "The advanced procedures: IV therapy, central lines, tracheostomy care, chest tubes and blood administration.", pages: 460, mb: 17.5, download: "https://wtcs.pressbooks.pub/nursingadvancedskills/open/download?type=pdf" },
  { slug: "nurseassist", file: "nurseassist.pdf", title: "Nursing Assistant", publisher: "WisTech Open / Open RN, Chippewa Valley Technical College", authors: "Myra Sandquist Reuter, MA, BSN, RN", edition: 1, year: 2023, licence: "CC BY 4.0", source: "https://wtcs.pressbooks.pub/nurseassist/", categories: ["fundamentals"], purpose: "The nursing assistant curriculum: personal care, mobility, safety, observation and reporting.", pages: 687, mb: 51.2, download: "https://wtcs.pressbooks.pub/nurseassist/open/download?type=pdf" },
  { slug: "nursingfundamentals", file: "nursingfundamentals.pdf", title: "Nursing Fundamentals 2e", publisher: "WisTech Open / Open RN, Chippewa Valley Technical College", authors: "Kimberly Ernstmeyer, MSN, RN, CNE, CHSE, APNP-BC; Elizabeth Christman, DNP, RN, CNE (editors)", edition: 2, year: 2024, licence: "CC BY 4.0", source: "https://wtcs.pressbooks.pub/nursingfundamentals/", categories: ["fundamentals", "med-surg"], purpose: "The core prelicensure fundamentals text: nursing process, assessment, safety, and the reasoning behind every basic skill.", pages: 1499, mb: 42.8, download: "https://wtcs.pressbooks.pub/nursingfundamentals/open/download?type=pdf" },
  { slug: "healthpromo", file: "healthpromo.pdf", title: "Nursing Health Promotion", publisher: "WisTech Open / Open RN, Chippewa Valley Technical College", authors: "Kimberly Ernstmeyer; Elizabeth Christman (editors)", edition: 1, year: 2025, licence: "CC BY 4.0", source: "https://wtcs.pressbooks.pub/healthpromo/", categories: ["community", "obstetrics", "paediatrics"], purpose: "Health promotion across the lifespan, with full units on antepartum care, labour and delivery, postpartum and newborn care.", pages: 2836, mb: 73.9, download: "https://wtcs.pressbooks.pub/healthpromo/open/download?type=pdf" },
  { slug: "nursingmpc", file: "nursingmpc.pdf", title: "Nursing Management and Professional Concepts 2e", publisher: "WisTech Open / Open RN, Chippewa Valley Technical College", authors: "Kimberly Ernstmeyer; Elizabeth Christman (editors)", edition: 2, year: 2024, licence: "CC BY 4.0", source: "https://wtcs.pressbooks.pub/nursingmpc/", categories: ["leadership"], purpose: "Leadership, delegation, prioritisation and the professional issues that make up the management part of an exam.", pages: 726, mb: 10.7, download: "https://wtcs.pressbooks.pub/nursingmpc/open/download?type=pdf" },
  { slug: "pharmacology2e", file: "pharmacology2e.pdf", title: "Nursing Pharmacology 2e", publisher: "WisTech Open / Open RN, Chippewa Valley Technical College", authors: "Kimberly Ernstmeyer; Elizabeth Christman (editors)", edition: 2, year: 2023, licence: "CC BY 4.0", source: "https://wtcs.pressbooks.pub/pharmacology/", categories: ["pharmacology"], purpose: "Drug classes, mechanisms, nursing considerations and patient teaching, organised by body system.", pages: 1041, mb: 126.5, download: "https://wtcs.pressbooks.pub/pharmacology/open/download?type=pdf" },
  { slug: "nursingskills", file: "nursingskills.pdf", title: "Nursing Skills 2e", publisher: "WisTech Open / Open RN, Chippewa Valley Technical College", authors: "Kimberly Ernstmeyer; Elizabeth Christman (editors)", edition: 2, year: 2023, licence: "CC BY 4.0", source: "https://wtcs.pressbooks.pub/nursingskills/", categories: ["fundamentals"], purpose: "Step-by-step procedure checklists for every core nursing skill, from hand hygiene to catheterisation and sterile technique.", pages: 1568, mb: 137.3, download: "https://wtcs.pressbooks.pub/nursingskills/open/download?type=pdf" },
  { slug: "nursingmhcc", file: "nursingmhcc.pdf", title: "Nursing: Mental Health and Community Concepts 2e", publisher: "WisTech Open / Open RN, Chippewa Valley Technical College", authors: "Kimberly Ernstmeyer; Elizabeth Christman (editors)", edition: 2, year: 2025, licence: "CC BY 4.0", source: "https://wtcs.pressbooks.pub/nursingmhcc/", categories: ["mental health", "community"], purpose: "Mental health nursing and community health in one text: therapeutic communication, disorders, and care of populations.", pages: 1470, mb: 33.5, download: "https://wtcs.pressbooks.pub/nursingmhcc/open/download?type=pdf" },
  { slug: "osx_nutrition", file: "osx_nutrition.pdf", title: "Nutrition for Nurses", publisher: "OpenStax, Rice University", authors: "Emerald Charity Bilbrew; Jody Vogelzang; Kelli Whittington", edition: 1, year: 2026, licence: "CC BY-NC-SA 4.0", source: "https://openstax.org/details/books/nutrition", categories: ["fundamentals", "community"], purpose: "Nutrition across the lifespan and therapeutic diets, written for nursing practice.", pages: 513, mb: 30.1, download: "https://assets.openstax.org/oscms-prodcms/media/documents/Nutrition_for_Nurses-WEB.pdf" },
  { slug: "osx_pharmacology", file: "osx_pharmacology.pdf", title: "Pharmacology for Nurses", publisher: "OpenStax, Rice University", authors: "Tina Barbour-Taylor; Leah Mueller (Sabato); Donna Paris; Dorie Weaver", edition: 1, year: 2026, licence: "CC BY-NC-SA 4.0", source: "https://openstax.org/details/books/pharmacology", categories: ["pharmacology"], purpose: "Pharmacology with a nursing process frame: indications, adverse effects, interactions and teaching.", pages: 1229, mb: 45, download: "https://assets.openstax.org/oscms-prodcms/media/documents/Pharmacology-WEB.pdf" },
  { slug: "osx_pophealth", file: "osx_pophealth.pdf", title: "Population Health for Nurses", publisher: "OpenStax, Rice University", authors: "Jessica Ochs; Sherry L. Roper; Susan M. Schwartz", edition: 1, year: 2026, licence: "CC BY-NC-SA 4.0", source: "https://openstax.org/details/books/population-health", categories: ["community"], purpose: "Population health, epidemiology and public health nursing for the community sub-area.", pages: 1213, mb: 58, download: "https://assets.openstax.org/oscms-prodcms/media/documents/Population_Health_for_Nurses_-_WEB.pdf" },
  { slug: "osx_psychiatric", file: "osx_psychiatric.pdf", title: "Psychiatric-Mental Health Nursing", publisher: "OpenStax, Rice University", authors: "Rebecca Puchkors; Jeanne Saunders; David Sharp", edition: 1, year: 2026, licence: "CC BY-NC-SA 4.0", source: "https://openstax.org/details/books/psychiatric-mental-health", categories: ["mental health"], purpose: "Psychiatric disorders, therapeutic communication and psychopharmacology, with unfolding cases.", pages: 1015, mb: 27.4, download: "https://assets.openstax.org/oscms-prodcms/media/documents/Psychiatric-Mental_Health_Nursing-WEB.pdf" },
  { slug: "digitalliteracy", file: "digitalliteracy.pdf", title: "Using Computers in Healthcare", publisher: "WisTech Open / Open RN, Chippewa Valley Technical College", authors: "Brigitte Niedzwiecki, MSN, RN, RMA", edition: 1, year: 2024, licence: "CC BY 4.0", source: "https://wtcs.pressbooks.pub/digitalliteracy/", categories: ["informatics"], purpose: "The electronic health record, digital documentation, privacy and the informatics skills nurses are now tested on.", pages: 597, mb: 19, download: "https://wtcs.pressbooks.pub/digitalliteracy/open/download?type=pdf" },
  { slug: "tmu_vitalsign", file: "tmu_vitalsign.pdf", title: "Vital Sign Measurement Across the Lifespan (1st Canadian edition)", publisher: "Toronto Metropolitan University (Ryerson) Pressbooks", authors: "Jennifer L. Lapum; Margaret Verkuyl; Wendy Garcia; Oona St-Amant; Andy Tan", edition: 1, year: 2018, licence: "CC BY 4.0", source: "https://pressbooks.library.torontomu.ca/vitalsign/", categories: ["fundamentals"], purpose: "How to take and interpret every vital sign, with normal ranges across age groups.", pages: 228, mb: 2.9, download: "https://pressbooks.library.torontomu.ca/vitalsign/open/download?type=pdf" }
];
BOOKS.reduce((s, b) => s + b.mb, 0);
function BookCard({ b }) {
  const tags = b.categories.map((c) => {
    var _a;
    return (_a = CATS.find((x) => x.key === c)) == null ? void 0 : _a.label;
  }).filter(Boolean);
  return /* @__PURE__ */ jsxs("article", { className: "books-card", children: [
    /* @__PURE__ */ jsx("h3", { className: "books-title", children: b.title }),
    /* @__PURE__ */ jsx("p", { className: "books-pub", children: b.publisher }),
    /* @__PURE__ */ jsxs("p", { className: "books-meta", children: [
      "Edition ",
      b.edition,
      " · ",
      b.year,
      " · ",
      b.pages.toLocaleString("en-GB"),
      " pages"
    ] }),
    /* @__PURE__ */ jsx("p", { className: "books-authors", children: b.authors }),
    /* @__PURE__ */ jsx("p", { className: "books-purpose", children: b.purpose }),
    /* @__PURE__ */ jsxs("div", { className: "books-facts", children: [
      /* @__PURE__ */ jsxs("span", { className: "books-size", children: [
        b.mb.toFixed(1),
        " MB"
      ] }),
      /* @__PURE__ */ jsx("span", { className: "books-lic" + (b.licence.includes("NC") ? " nc" : ""), children: b.licence }),
      tags.map((t) => /* @__PURE__ */ jsx("span", { className: "tag", children: t }, t))
    ] }),
    /* @__PURE__ */ jsxs("a", { className: "btn p books-dl", href: b.download, children: [
      /* @__PURE__ */ jsx(IconDownload, { size: 16, stroke: 2 }),
      "Download PDF"
    ] })
  ] });
}
function Books() {
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return BOOKS.filter((b) => cat === "all" || b.categories.includes(cat)).filter((b) => !needle || `${b.title} ${b.publisher} ${b.authors}`.toLowerCase().includes(needle));
  }, [cat, q]);
  const mb = Math.round(shown.reduce((s, b) => s + b.mb, 0));
  return /* @__PURE__ */ jsxs("section", { className: "books", children: [
    /* @__PURE__ */ jsxs("div", { className: "ui-head", children: [
      /* @__PURE__ */ jsx("h1", { className: "ui-title", children: "Open Nursing Library" }),
      /* @__PURE__ */ jsx("p", { className: "ui-lede", children: "Complete nursing books, free to download, one click, no account. Every title is openly licensed and its licence is on the card. Publisher textbooks are not here, because they cannot be redistributed." })
    ] }),
    /* @__PURE__ */ jsx("div", { className: "jobs-meta", children: /* @__PURE__ */ jsx("span", { className: "tag teal", children: shown.length === BOOKS.length ? `${BOOKS.length} books · ${mb.toLocaleString("en-GB")} MB` : `${shown.length} of ${BOOKS.length} books · ${mb.toLocaleString("en-GB")} MB` }) }),
    /* @__PURE__ */ jsxs("div", { className: "books-filters", children: [
      /* @__PURE__ */ jsxs("label", { className: "jobs-field jobs-field-kw", children: [
        /* @__PURE__ */ jsx(IconSearch, { size: 16, stroke: 1.9 }),
        /* @__PURE__ */ jsx(
          "input",
          {
            value: q,
            onChange: (e) => setQ(e.target.value),
            placeholder: "Search by title, author or publisher",
            "aria-label": "Search books"
          }
        ),
        q && /* @__PURE__ */ jsx("button", { className: "jobs-clear", onClick: () => setQ(""), "aria-label": "Clear search", children: /* @__PURE__ */ jsx(IconX, { size: 14, stroke: 2.2 }) })
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "books-chips", role: "group", "aria-label": "Category", children: [
        /* @__PURE__ */ jsx("button", { className: "fund-pill full" + (cat === "all" ? " on" : ""), onClick: () => setCat("all"), children: "All books" }),
        CATS.map((c) => /* @__PURE__ */ jsx(
          "button",
          {
            className: "fund-pill" + (cat === c.key ? " on" : ""),
            onClick: () => setCat(c.key),
            "aria-pressed": cat === c.key,
            children: c.label
          },
          c.key
        ))
      ] })
    ] }),
    /* @__PURE__ */ jsx("div", { className: "books-grid", children: shown.map((b) => /* @__PURE__ */ jsx(BookCard, { b }, b.slug)) }),
    !shown.length && /* @__PURE__ */ jsxs("p", { className: "ui-note", role: "status", children: [
      "No book matches that. Clear the search or choose All books to see the other ",
      BOOKS.length - 1,
      "."
    ] }),
    /* @__PURE__ */ jsx("p", { className: "ui-note books-foot", children: "CC BY lets you reuse and adapt with credit. CC BY-NC and CC BY-NC-SA add a non-commercial condition, so those books are offered for personal study and teaching. Files are served unmodified, with the publisher’s own text and attribution intact." })
  ] });
}
const Books$1 = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  Books
}, Symbol.toStringTag, { value: "Module" }));
const noop = () => {
};
const BASE = "/nursegulf/";
const LABELS = {
  egypt: "The Egyptian paperwork",
  snle: "Saudi SNLE",
  nclex: "US NCLEX-RN",
  india: "Sitting the NCLEX in India"
};
function staticNav(current) {
  const link = (href, label, id) => /* @__PURE__ */ jsx("a", { href, "aria-current": id === current ? "page" : void 0, children: label }, id);
  return renderToStaticMarkup(
    /* @__PURE__ */ jsxs("nav", { className: "pw-snav", "aria-label": "Pathways", children: [
      /* @__PURE__ */ jsx("a", { className: "pw-snav-brand", href: BASE, children: "NurseGulf" }),
      /* @__PURE__ */ jsxs("span", { className: "pw-snav-links", children: [
        link(`${BASE}pathways/`, "Pathways", "pathways"),
        PATHWAY_PAGES.map((p) => link(`${BASE}pathway/${p.id}/`, LABELS[p.id] || p.id, p.id)),
        link(`${BASE}forms/`, "Official forms", "forms")
      ] })
    ] })
  );
}
function home(summary) {
  const bank = { items: [], cases: [], loaded: [], errors: [], counts: summary == null ? void 0 : summary.counts, topics: summary == null ? void 0 : summary.topics, types: summary == null ? void 0 : summary.types, totals: summary == null ? void 0 : summary.totals, summary: summary == null ? void 0 : summary.summary };
  const track = "gulf";
  return renderToStaticMarkup(
    /* @__PURE__ */ jsx(Home, { bank, track, setTrack: noop, go: noop, counts: sectionCounts(bank, track), store: {} })
  );
}
const FEED_PAGES = {
  jobs: "Jobs",
  scholarships: "Scholarships",
  courses: "Courses",
  events: "Events"
};
const FOOT = renderToStaticMarkup(/* @__PURE__ */ jsx(SiteFooter, {}));
function appRouteBlock(id) {
  if (id === "books") return renderToStaticMarkup(/* @__PURE__ */ jsx(Books, {}));
  return null;
}
function renderRoute(id, summary) {
  const body = routeBody(id, summary);
  return body === null ? null : body + FOOT;
}
function routeBody(id, summary) {
  if (id === "home") return home(summary);
  if (FEED_PAGES[id]) {
    return staticNav(id) + renderToStaticMarkup(
      /* @__PURE__ */ jsx("main", { className: "wrap", children: /* @__PURE__ */ jsx("section", { className: "sec", children: /* @__PURE__ */ jsx("div", { className: "sec-head", children: /* @__PURE__ */ jsx("h1", { children: FEED_PAGES[id] }) }) }) })
    );
  }
  if (id === "pathways") return staticNav("pathways") + renderToStaticMarkup(/* @__PURE__ */ jsx(PathwaysHub, { go: noop }));
  if (id === "documents") return staticNav("documents") + renderToStaticMarkup(/* @__PURE__ */ jsx(Documents, {}));
  if (id === "interview") return staticNav("interview") + renderToStaticMarkup(/* @__PURE__ */ jsx(Interview, { initial: INTERVIEW_BANK, go: noop }));
  if (id.startsWith("interview/")) {
    const one = INTERVIEW_BANK.collections.find((c) => c.id === id.slice("interview/".length));
    if (!one) return null;
    return staticNav("interview") + renderToStaticMarkup(
      /* @__PURE__ */ jsx(Interview, { initial: INTERVIEW_BANK, id: one.id, go: noop })
    );
  }
  const page = PATHWAY_PAGES.find((p) => p.id === id);
  if (!page) return null;
  return staticNav(id) + renderToStaticMarkup(/* @__PURE__ */ jsx(PathwayPage, { page, go: noop }));
}
function pageFacts(jobs) {
  const countries = Array.isArray(jobs == null ? void 0 : jobs.countries) ? jobs.countries : [];
  const postings = countries.reduce((n, c) => n + (Number(c == null ? void 0 : c.count) || 0), 0);
  const withPostings = countries.filter((c) => (Number(c == null ? void 0 : c.count) || 0) > 0).length;
  return {
    cv: { destinations: DESTINATIONS.length, postings, countries: withPostings },
    sim: { items: ITEMS.length, categories: CATEGORIES.length, scenarios: SCENARIOS.length },
    credits: {
      entries: ENTRIES.map((e) => ({ what: e.what, who: e.who, licence: e.licence }))
    }
  };
}
function sectionFacts(summary) {
  const bank = { items: [], counts: summary == null ? void 0 : summary.counts, topics: summary == null ? void 0 : summary.topics, types: summary == null ? void 0 : summary.types, totals: summary == null ? void 0 : summary.totals, summary: summary == null ? void 0 : summary.summary };
  const byTrack = {
    gulf: sectionCounts(bank, "gulf"),
    nclex: sectionCounts(bank, "nclex")
  };
  return SECTIONS.map((s) => {
    var _a;
    return {
      id: s.id,
      track: s.track,
      name: s.name,
      blurb: s.blurb,
      weight: typeof s.weight === "number" ? s.weight : null,
      range: Array.isArray(s.range) ? [s.range[0], s.range[1]] : null,
      items: ((_a = byTrack[s.track]) == null ? void 0 : _a.get(s.id)) ?? 0
    };
  });
}
const APP_PATHS = [
  "practice",
  /* /practice/all/ is the address the app used to push for "all sections" and the one a bookmark
     may still hold. It is the same screen as /practice/ and canonicalises to it, but it has to answer
     with a page of its own: a path that exists only as a client-side route gets the host's 404 on a
     direct GET, which is what a shared link and a crawler see. */
  "practice/all",
  "mock",
  "learn",
  "study",
  "mistakes",
  "progress",
  "exam",
  "diplomas",
  "cases",
  "cv",
  "credits",
  "sim",
  "books",
  ...SECTIONS.map((s) => `practice/${s.id}`),
  ...SECTIONS.map((s) => `learn/${s.id}`)
];
const PRERENDER_ROUTES = [
  { id: "home", path: "" },
  { id: "pathways", path: "pathways" },
  { id: "documents", path: "documents" },
  { id: "interview", path: "interview" },
  /* One page per hospital: someone searching "Magdi Yacoub interview questions" should land on
     that hospital, not on a hub they have to click through. */
  ...INTERVIEW_BANK.collections.filter((c) => c.kind === "hospital").map((c) => ({ id: `interview/${c.id}`, path: `interview/${c.id}` })),
  ...Object.keys(FEED_PAGES).map((id) => ({ id, path: id })),
  ...PATHWAY_PAGES.map((p) => ({ id: p.id, path: `pathway/${p.id}` }))
];
export {
  APP_PATHS,
  Bar as B,
  Counter as C,
  DESTINATIONS as D,
  PRERENDER_ROUTES,
  SPECS as S,
  matrixRows as a,
  appPathMeta,
  appRouteBlock,
  matrixColumns as b,
  bowtieBuckets as c,
  bowtieColumns as d,
  SA_REQUIREMENTS as e,
  SA_NOTES as f,
  detectTier as g,
  isCorrect as i,
  markSeen as m,
  prefersReducedMotion as p,
  pageFacts,
  reducedMotion as r,
  renderRoute,
  sectionMeta as s,
  sectionFacts,
  webglAvailable as w
};
