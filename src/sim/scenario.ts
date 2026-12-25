/* ==========================================================================
   ICU simulator · scenario.ts

   A scenario changes the patient, never the shelf. The shelf is the same full
   cabinet in every case, because choosing from everything is the skill being
   taught; a shelf that only holds the right drugs answers the question for you.

   Each scenario is an opening state plus a timeline. The timeline is not the
   answer key: it is what the patient does on their own while the learner
   decides, which is the pressure a real shift applies.
   ========================================================================== */

import { Physio, Sim } from './engine';

/* The case's own limits: the MAP and saturation it is aiming at, and the heart rate above
   which the monitor is meant to alarm. hrHi is an alarm threshold, not a physiological
   bound - the patient is allowed to run past it, and a compensatory tachycardia that crosses
   it is the alarm doing its job. It was called hrMax, which read like a ceiling the engine
   was supposed to respect, and a reader had no way to tell the difference. */
export type Target = { map: number; spo2: number; hrHi: number };

export type Scenario = {
  id: string;
  title: string;
  short: string;
  age: number;
  sex: 'M' | 'F';
  weightKg: number;
  /** for predicted body weight, which is how ventilator volumes are dosed */
  heightCm: number;
  history: string;
  presentation: string;
  openingLine: string;
  /** what the nurse would say handing over, and what the chart shows */
  chart: { label: string; value: string }[];
  targets: Target;
  initial: Physio;
  timeline: { id: string; at: number; text: string; apply?: (s: Physio, sim: Sim) => void }[];
  /** the process that runs while nobody acts, if this case has one (see deterioration.ts) */
  decline?: 'sepsis';
  /** the reference pathway, shown only when the learner opens the guide */
  guide: { step: string; why: string; source?: string }[];
};

const base: Physio = {
  vol: 1, svr: 9, contractility: 1, hrSet: 75, block: 0, shunt: 0.05, secretions: 0.1,
  rhythm: 'sinus', arrest: 0,
  fio2: 0.21, vco2: 200, temp: 37, lactate: 1.0, leak: 0, bleeding: 0,
};

export const SEPTIC: Scenario = {
  id: 'septic',
  decline: 'sepsis',
  title: 'Septic shock from pneumonia',
  short: 'Septic shock',
  age: 64,
  sex: 'M',
  weightKg: 78,
  heightCm: 175,
  history: 'Day 2 of community-acquired pneumonia. Type 2 diabetes. No cardiac history.',
  presentation:
    'Hot, clammy, confused. Breathing fast and shallow, speaking in short phrases. Blood pressure has fallen over the last hour.',
  openingLine: 'Handover: 64-year-old, pneumonia, pressure dropping and working hard to breathe.',
  chart: [
    { label: 'Temp', value: '38.9 °C' },
    { label: 'Lactate', value: '3.8 mmol/L' },
    { label: 'Urine', value: '15 mL in 2 h' },
    { label: 'O₂', value: 'Nasal cannula 4 L/min' },
    /* The monitor's MAP is the arterial line's, and its cell now says so, so the case has to
       carry the line: a label that names a device the chart never mentions would be the same
       defect it was written to fix. This is the only addition - the pressure it reads is the
       model's own, and nothing here is drawn on screen, because the three traces are ECG, pleth
       and a respiratory sine (Monitor.tsx 44-48, 74); there is no arterial waveform. */
    { label: 'Art line', value: 'Radial, in situ' },
  ],
  targets: { map: 65, spo2: 92, hrHi: 130 },
  initial: {
    ...base,
    vol: 0.80,          // vasodilated and under-filled: the septic circulation
    svr: 7.6,           // low tone, which is why the pressure is low
    contractility: 0.95, // sepsis depresses the myocardium a little
    hrSet: 98,
    shunt: 0.33,        // consolidation: over a quarter of the output crosses unventilated lung
    fio2: 0.28,         // 4 L/min by nasal cannula
    vco2: 235,          // fever raises CO2 production
    temp: 38.9,
    lactate: 3.8,
    leak: 0.0015,       // capillary leak, volume per minute (about 290 mL/h)
  },
  timeline: [
    /* The first thing a student sees change. At 1x nothing in this case moved until the leak at
       75 s, so a minute and a quarter of a running scenario looked frozen and the page looked
       broken. This is the repeat reading a nurse would take, and it reports the pressure the
       model is already producing at 45 s rather than a number written to fill the silence: the
       engine opens this case at MAP 54.6 and is at 52.4 by 45 s, which is the drift, not a cue.
       scripts/check-sim-events.mjs measures that value from the engine and fails the build if
       this line ever stops matching it.

       The event now takes the reading as well as announcing it (apply, below). It used to only
       announce one: the NIBP cell kept the 62/41 taken at 0:00 for the whole run, so the line
       told a student a blood pressure had been re-measured when no measurement had happened. The
       number it reports is the engine's own systolic and diastolic at this second (60.9/40.6,
       which rounds to 61/41), not a value chosen to agree with the line. The MAP in the sentence
       is the arterial line's, and the sentence now says so: a cuff of 61/41 and a line MAP of 52
       are the same patient, and the arithmetic a student does on a cuff pair does not have to
       land on the line's number. */
    {
      id: 'cuff45', at: 45,
      text: 'Repeat reading: MAP 52 on the line, down from 54 at handover. Nothing has been given yet.',
      apply: (_s, sim) => { sim.takeCuffReading(); },
    },
    {
      id: 'leak', at: 75,
      text: 'Capillary leak continues — the pressure is drifting down again.',
      apply: (s) => { s.leak = 0.008; },
    },
    {
      id: 'fatigue', at: 210,
      text: 'Respiratory fatigue: tidal volume is falling and CO₂ is climbing.',
      apply: (s) => { s.contractility = Math.max(0.8, s.contractility - 0.05); s.shunt = Math.min(0.34, s.shunt + 0.04); },
    },
    /* The untreated course. A septic circulation that is never filled and never supported
       does not sit at 46 mmHg for ever: tone keeps falling, the leak keeps running, and the
       pressure eventually stops being able to carry the organs. These are the case's own
       numbers, not a cue, and the engine's existing arrest rule (MAP under 25 for 20 s) is
       what ends it. */
    /* These four used to set the tone outright, which made the collapse a script: a correctly
       resuscitated patient still got svr 4.0 at 290 s, because the timeline wrote it. Tone is
       the decline process's to move (deterioration.ts): it falls while the patient is
       under-resuscitated and recovers once the weight-based target is in, so what the nurse
       does decides it. These events now carry only the pathology that fluid cannot undo - the
       leak, the failing myocardium, the lung. */
    { id: 'fail1', at: 90, text: 'The pressure is falling again, and this time it does not come back.', apply: (s) => { s.leak = 0.012; } },
    { id: 'fail2', at: 160, text: 'Cool and mottled to the knees. The circulation is losing.', apply: (s) => { s.contractility = 0.75; } },
    { id: 'fail3', at: 230, text: 'The trace is narrowing. This is the end of the compensation.', apply: (s) => { s.leak = 0.02; } },
    { id: 'fail4', at: 290, text: 'The pressure no longer holds between beats.', apply: (s) => { s.contractility = 0.62; } },
  ],
  guide: [
    { step: 'Look at the whole picture, not one number', why: 'Pressure, oxygen, lactate and urine together say whether tissue is being perfused. A normal pressure with a rising lactate is not a rescued patient.' },
    { step: 'Give oxygen to keep SpO₂ at target', why: 'This patient is at 89% on 4 L. Oxygen is the fastest thing on the shelf and it costs nothing.', source: 'Target saturation for most acutely ill adults is 94–98%.' },
    { step: 'Give crystalloid — at least 30 mL/kg in the first 3 hours', why: 'The septic circulation is vasodilated and under-filled. Volume first, then tone.', source: 'Surviving Sepsis Campaign 2021, PMC8486643' },
    { step: 'Start noradrenaline and titrate to MAP ≥ 65', why: 'Noradrenaline is first-line in septic shock. Titrate to the target rather than to a fixed rate.', source: 'Surviving Sepsis Campaign 2021; norepinephrine label' },
    { step: 'Reassess: pressure, oxygen, lactate, urine', why: 'The point is perfusion. If the pressure is up but the lactate is still climbing, the fix was cosmetic.' },
    { step: 'Expect the CO₂ to rise, and treat it with the rate before the volume', why: 'Low-tidal-volume ventilation of a patient who was hyperventilating brings the PaCO₂ up while the oxygen improves. That is permissive hypercapnia, and the protocol sets the order: below a pH of 7.30 the rate goes up first, and only below 7.15 does volume start coming back. The volume is the part that damages the lung.', source: 'ARDSNet ventilation protocol: pH goal 7.30-7.45, acidosis ladder' },
    { step: 'Adrenaline buys heart rate before it buys pressure', why: 'At low rates it raises the heart rate and the pressure can fall; higher rates raise both. That is why noradrenaline is first-line in septic shock, and why a pressure that sits still on adrenaline is the drug doing what its label says, not the simulator failing. The model grades the mechanism, not the name.', source: 'Adrenaline label; Surviving Sepsis Campaign 2021' },
  ],
};

export const BLEED: Scenario = {
  id: 'bleed',
  title: 'Post-operative haemorrhage',
  short: 'Bleeding',
  age: 52,
  sex: 'M',
  weightKg: 82,
  heightCm: 172,
  history: 'Day 1 after an open laparotomy. No cardiac history. Drains in place.',
  presentation:
    'Pale, cold, clammy. Drain has filled 600 mL in the last hour. Pulse is fast and thready, pressure is falling, breathing is fast but the chest is clear.',
  openingLine: 'Handover: 52-year-old, day 1 laparotomy, drain filling, pressure falling and he looks cold.',
  chart: [
    { label: 'Temp', value: '36.2 °C' },
    { label: 'Lactate', value: '4.2 mmol/L' },
    { label: 'Drain', value: '600 mL / h' },
    { label: 'O₂', value: 'Nasal cannula 2 L/min' },
    { label: 'Art line', value: 'Radial, in situ' },
  ],
  targets: { map: 65, spo2: 92, hrHi: 130 },
  initial: {
    ...base,
    vol: 0.52,          // blood loss: the tank is empty, the pipes are tight
    svr: 13.5,          // vasoconstricted to defend the pressure
    contractility: 1.05,
    hrSet: 108,
    shunt: 0.05,
    fio2: 0.24,
    vco2: 205,
    temp: 36.2,
    lactate: 4.2,
    bleeding: 0.011,
  },
  timeline: [
    {
      id: 'bleed2', at: 90,
      text: 'The drain is filling faster — ongoing blood loss.',
      apply: (s) => { s.bleeding = 0.016; },
    },
    {
      id: 'cold', at: 200,
      text: 'Cold and acidotic: the circulation is shutting down peripherally.',
      apply: (s) => { s.contractility = Math.max(0.78, s.contractility - 0.06); s.svr = Math.min(17, s.svr + 1.2); },
    },
  ],
  guide: [
    { step: 'This is a volume problem, not a tone problem', why: 'The vessels are already clamped down. Squeezing them harder raises the number on the monitor and lowers the flow to the organs.' },
    { step: 'Give crystalloid while blood is organised', why: 'Crystalloid buys time; it does not replace red cells. In real practice this patient needs blood and a surgeon.', source: 'Surviving Sepsis Campaign 2021 (30 mL/kg) applies to sepsis; haemorrhage needs blood products.' },
    { step: 'Watch what a vasopressor does here', why: 'Noradrenaline will move the MAP, and the lactate will keep climbing. That is the model telling you the mechanism was wrong for the case.' },
    { step: 'Reassess: pressure, lactate, and whether the drain is still filling', why: 'If the bleeding has not stopped, no amount of fluid will hold the pressure.' },
  ],
};

export const BRADY: Scenario = {
  id: 'brady',
  title: 'Complete heart block after an inferior infarct',
  short: 'Heart block',
  age: 71,
  sex: 'F',
  weightKg: 66,
  heightCm: 160,
  history: 'Inferior myocardial infarction two days ago. No pacemaker. On the ward, not in a coronary care unit.',
  presentation:
    'Grey and clammy, drowsy but rousable. Pulse is slow and regular at about 40, pressure is low, and the monitor shows a rate that is drifting down.',
  openingLine: 'Handover: 71-year-old, inferior infarct, rate in the forties and drifting, pressure soft.',
  chart: [
    { label: 'Temp', value: '36.4 °C' },
    { label: 'Lactate', value: '1.8 mmol/L' },
    { label: 'Rhythm', value: 'Complete heart block' },
    { label: 'O₂', value: 'Nasal cannula 2 L/min' },
    { label: 'Art line', value: 'Radial, in situ' },
  ],
  targets: { map: 65, spo2: 92, hrHi: 130 },
  initial: {
    ...base,
    vol: 0.95,
    svr: 11.5,
    contractility: 1.0,
    hrSet: 44,
    block: 1,
    shunt: 0.05,
    fio2: 0.24,
    vco2: 190,
    temp: 36.4,
    lactate: 1.8,
  },
  timeline: [
    {
      id: 'slow1', at: 60,
      text: 'The rate is drifting down: 38 and still regular.',
      apply: (s) => { s.hrSet = 38; },
    },
    {
      id: 'slow2', at: 110,
      text: 'Thirty-two, and the pressure is following it down.',
      apply: (s) => { s.hrSet = 32; s.contractility = Math.max(0.92, s.contractility - 0.05); },
    },
    {
      id: 'slow3', at: 165,
      text: 'Twenty-six. This patient is running out of time.',
      apply: (s) => { s.hrSet = 27; },
    },
  ],
  guide: [
    { step: 'A slow heart with a falling pressure is a perfusion problem now, not later', why: 'Cardiac output is rate times stroke volume, and the stroke volume cannot rise enough to cover a rate of 26.' },
    { step: 'Atropine first, 0.5 mg, and titrate against the rate', why: 'It takes the vagal brake off a heart that can still beat. The label says titrate to heart rate, PR interval, blood pressure and symptoms.', source: 'Atropine sulfate injection label, DailyMed.' },
    { step: 'Past 3 mg the answer is pacing, not more atropine', why: 'Atropine will not rescue a block with no escape rhythm. If the rate does not come up, this patient needs transcutaneous pacing.' },
    { step: 'Watch the pressure, not only the rate', why: 'A rate that comes up without a pressure is a number, not a resuscitation.' },
  ],
};

export const SCENARIOS: Scenario[] = [SEPTIC, BLEED, BRADY];
export const scenarioById = (id: string) => SCENARIOS.find((s) => s.id === id) || SEPTIC;
