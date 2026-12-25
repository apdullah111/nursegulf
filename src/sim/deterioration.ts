import type { Sim } from './engine';

/*
  Untreated sepsis, as a process that lives outside the engine.

  The engine already models everything this needs to show: vascular tone drives pressure, the
  baroreflex answers a falling pressure with a rising rate, lactate clears in proportion to
  perfusion, and two thresholds (pressure, saturation) end in fibrillation. What it does not
  have is a reason for a patient who is left alone to get worse. That reason belongs to the
  scenario, and it is written here rather than in engine.ts so that the model stays one file
  and the trajectory stays a property of the case.

  The process: vasodilation that progresses while the patient is under-resuscitated, and
  vascular tone that recovers as the fluid deficit closes. Adequacy is volume against a
  weight-based target, not contact with the patient - a token bolus slows the decline and does
  not stop it, which is the lesson. A vasopressor raises the pressure without closing the
  deficit, so it buys time and does not buy survival on its own.

  Every constant below is a dial chosen so the case behaves like a teaching case, not a
  measurement, and none of them carries a citation.
*/

/** Sepsis-induced hypoperfusion: 30 mL/kg of crystalloid within the first three hours.
    Surviving Sepsis Campaign 2021, "Guidelines on the Management of Sepsis and Septic Shock". */
export const RESUS_ML_PER_KG = 30;

/** tone lost per second while nothing has been given: this is the dial that sets how long a
    learner may do nothing before the patient is in trouble, and it is the one number in the
    case that had to be argued rather than chosen. 0.03 put the arrest at three minutes of
    untreated time, which teaches a tempo that is not true: an untreated patient at MAP 54
    with lactate 3.8 goes over tens of minutes to hours. 0.01 puts the first pressure alarm at
    about three minutes and the arrest at about nine, measured, so the ordering a student
    learns (neglect kills, fluid buys time in proportion to how much, a pressor alone does not
    save) is carried by a clock that is compressed rather than wrong. The brief says so in
    words a student reads. */
const TONE_LOSS_PER_SEC = 0.01;
/** tone recovered per second once resuscitation is adequate, slower than the loss */
const TONE_RECOVERY_PER_SEC = 0.02;
/** lactate rises while the patient is under-resuscitated and falls once he is not */
const LACTATE_RISE_PER_SEC = 0.002;
const LACTATE_FALL_PER_SEC = 0.0008;
/** the engine clamps tone at 2.5 anyway; this floor keeps the drift from running past it */
const TONE_FLOOR = 1.0;

export type Decline = {
  /** the volume that counts as adequate for this patient, in mL */
  targetMl: number;
  /** 0 nothing given, 1 the weight-based target has been reached */
  adequacy: (s: Sim) => number;
  /** advance the process by however much sim time the engine just advanced */
  step: (s: Sim) => void;
  /** how much tone has been taken away since the case opened, for the debrief */
  toneLost: () => number;
};

export function septicDecline(weightKg: number): Decline {
  const targetMl = Math.round(weightKg * RESUS_ML_PER_KG);
  let baseline: number | null = null;
  let lastT = 0;
  let lost = 0;

  const adequacy = (s: Sim) => Math.min(1, Math.max(0, s.fluidMl / targetMl));

  const step = (s: Sim) => {
    /* the engine advances its own clock by dt x speed and clamps it; reading its clock rather
       than being handed a dt keeps this exactly in step with the model, including at 4x */
    const dt = Math.max(0, Math.min(0.25, s.t - lastT));
    lastT = s.t;
    if (!dt) return;
    if (baseline === null) baseline = s.st.svr;
    const frac = adequacy(s);
    const next = s.st.svr - TONE_LOSS_PER_SEC * (1 - frac) * dt + TONE_RECOVERY_PER_SEC * frac * dt;
    const clamped = Math.max(TONE_FLOOR, Math.min(baseline, next));
    lost += Math.max(0, s.st.svr - clamped);
    s.st.svr = clamped;
    /* the insult's intensity is handed to the engine rather than mutating lactate here: the
       engine owns the two-term balance, so one place decides the number */
    s.sepsisLoad = Math.max(0, 1 - frac);
  };

  return { targetMl, adequacy, step, toneLost: () => +lost.toFixed(2) };
}
