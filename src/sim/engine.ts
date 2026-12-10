/* ==========================================================================
   ICU simulator · engine.ts

   The patient is a state machine, not a script. It holds volume status,
   vascular tone, contractility, oxygenation and perfusion; every drug moves one
   or more of those with its own onset, plateau and decay, and the monitor reads
   the state. Nothing here knows which drug the learner "should" pick. That is
   the point: any drug that moves the right variable in the right direction, at
   the right time, helps this patient, whichever one it is.

   The monitor is derived, never authored:
     MAP  = CO x SVR + CVP
     CO   = HR x SV / 1000
     SV   = f(preload, contractility, afterload)      Frank-Starling, saturating
     HR   = intrinsic rate + baroreflex error + hypoxic drive
     PaCO2= 0.863 x VCO2 / alveolar ventilation       alveolar gas equation
     PAO2 = FiO2 x (Patm - 47) - PaCO2 / 0.8
     PaO2 = shunt equation, then SaO2 by the Severinghaus curve
     SpO2 = SaO2 after the oximeter's own lag

   Every constant a source can settle is in pharmacology.ts or scenario.ts with
   its citation. The rest are physiology, and they are named.
   ========================================================================== */

import { Drug, DRUGS, fmtRate, perMinute } from './pharmacology';
import { Scenario } from './scenario';

export type Vitals = {
  hr: number; sbp: number; dbp: number; map: number;
  spo2: number; rr: number; temp: number;
  co: number; sv: number; svr: number; etco2: number;
  lactate: number; perfusion: number; fio2: number; pao2: number; paco2: number; sao2: number;
  /** the beds the bedside reads: each is driven by its own terms, not by the systemic number */
  cutaneous: number; renal: number; cerebral: number;
  /** sympathetic tone: the baroreflex and the catecholamines in the line, 0 to 1 */
  tone: number;
  /** airway pressures, only meaningful when the ventilator is running */
  peak: number; plateau: number;
  /** the rhythm the monitor is showing: organised, or fibrillating */
  rhythm: 'sinus' | 'vf';
  /** depth of sedation, 0 awake and 1 with no respiratory drive of its own */
  sedation: number;
  /** the last cuff reading, carried on the vitals so a draw function can print it without
      reaching back into the engine mid-frame */
  nibp?: { sbp: number; dbp: number; at: number } | null;
};

export type Pump = {
  drugId: string;
  rate: number;          // label unit (mcg/min or mcg/kg/min)
  running: boolean;
  /** plasma concentration, in the same unit as rate; at steady state it equals rate */
  c: number;
  /** effect-site concentration */
  ce: number;
  /** when the rate was last set, in sim seconds: the label's interval is measured from it */
  lastChange: number | null;
  startedAt: number | null;
  totalGiven: number;    // label unit x minutes
};

/* `act` is what the action WAS, not what its sentence happened to start with: the debrief used
   to derive "what you did" from the first word of each log line, so a siting logged as a toast
   and a fluid logged as "Crystalloid hanging" both came back as "you never did that". */
/** One sample of the state terms that actually moved the numbers, every five seconds. The
    debrief reads this recording instead of reconstructing a story from the log's prose: prose
    written after the fact drifts from the model, a recording cannot. */
export type Trace = {
  t: number; map: number; hr: number; spo2: number; lac: number;
  vol: number; svr: number; contr: number; sed: number;
  norad: number; adr: number; infMlH: number;
};

export type LogEntry = { t: number; kind: 'act' | 'event' | 'alarm' | 'note'; text: string; act?: string };
export type Alarm = { id: string; text: string; tone: 'danger' | 'warn'; since: number; why?: string };

/** The raw physiological state. Nothing here is a vital sign; vitals are computed. */
export type Physio = {
  vol: number;           // effective circulating volume, 1 = euvolemic for this patient
  svr: number;           // systemic vascular resistance, mmHg·min/L, at the patient's own tone
  contractility: number; // 1 = normal for this patient
  hrSet: number;         // intrinsic SA-node rate before reflex
  /** 0..1, complete AV block. A reflex that speeds the sinus node cannot conduct through a
      blocked AV node, so the baroreflex contribution is scaled by (1 - block). */
  block: number;
  shunt: number;         // fraction of cardiac output bypassing ventilated lung
  secretions: number;    // 0..1, what has collected in the tube and the larger airways
  rhythm: 'sinus' | 'vf';
  arrest: number;        // seconds spent in VF, which is what a shock has to beat
  fio2: number;
  vco2: number;          // mL/min of CO2 production
  temp: number;
  lactate: number;
  leak: number;          // capillary leak, volume lost per minute (sepsis)
  bleeding: number;      // volume lost per minute (haemorrhage)
};

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** Deterministic noise, so a run can be replayed and tested. */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

/** Severinghaus: saturation from oxygen partial pressure. */
export function satFromPo2(po2: number): number {
  const p3 = po2 * po2 * po2;
  return clamp(1 / (1 + 23400 / (p3 + 150 * po2)), 0, 1);
}

/** Inverse of the Severinghaus curve, by bisection. Oxygen content needs it. */
export function po2FromSat(sat: number): number {
  let lo = 5, hi = 600;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (satFromPo2(mid) < sat) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

export class Sim {
  scenario: Scenario;
  t = 0;
  st: Physio;
  pumps: Record<string, Pump> = {};
  log: LogEntry[] = [];
  /** how hard the septic insult is pressing, 0..1, written by the case's decline each frame.
      Lactate production reads it, so the number climbs because the patient is still septic and
      not because a timer said so. */
  sepsisLoad = 0;
  /** the state terms per five seconds, for the debrief to read back */
  trace: Trace[] = [];
  private lastSampleAt = -1;
  alarms: Alarm[] = [];

  /* ---- monitor controls -------------------------------------------------
     Limits are the nurse's, not the scenario's: they start at the scenario's
     targets and the nurse can move them, and an alarm fires at the value that
     was actually set. Silence silences and then re-arms by itself. NIBP is a
     real cycle: it takes thirty seconds and then reports what it measured. */
  limits: { mapLo: number; spo2Lo: number; hrHi: number; rrHi: number };
  silencedUntil = 0;
  private nibpDoneAt = 0;
  private nibpStartedAt = 0;
  lastNibp: { sbp: number; dbp: number; at: number } | null = null;
  fluidMl = 0;
  /* ---- circulatory death -------------------------------------------------
     VF is not the only way a patient dies. This one loses the circulation with an organised
     rhythm still on the monitor: the pressure falls until nothing is being perfused and there
     is no rhythm change to announce it. Without a state for that the case could not end at all
     - a student could watch the patient die while the simulator went on asking for the next
     action. Ninety seconds below a MAP of 20 is the threshold: long enough that a transient
     trough does not kill, short enough that a patient who is not being perfused is not left
     running. It is model behaviour with no citation implied; the VF ending keeps its own rule. */
  circulatoryDeathAt: number | null = null;
  private lowOutputFor = 0;
  /* ---- the ventilator ---------------------------------------------------
     A device, like the pumps: settings the nurse sets, and the physiology reads them.
     FiO2 drives alveolar oxygen (already modelled), PEEP recruits collapsed lung and
     lowers shunt, and the set volume and rate take over ventilation. Every number the
     panel shows is derived here; nothing is a display-only value. */
  vent = { on: false, mode: 'VC' as 'VC' | 'PS', fio2: 0.4, peep: 5, vt: 450, rate: 16, circuit: true };

  /* ---- the arrest --------------------------------------------------------
     Nothing here is scripted. Ventricular fibrillation arrives when the patient's own
     numbers have been unsurvivable for long enough, and the defibrillator is a device:
     the nurse picks the energy, charges it and delivers it, and the shock either works
     or it does not. */
  cpr = false;
  shocks = 0;
  /** until when a dose of adrenaline is still doing something, in sim seconds */
  private adrenalineUntil = 0;
  private amiodaroneGiven = false;
  private amiodaroneDoses = 0;
  private lowMapFor = 0;   // minutes the pressure has been too low to perfuse
  private lowSatFor = 0;   // minutes the saturation has been too low

  /** last computed vitals, so the reflex terms read them without recursing */
  v!: Vitals;
  private rand = rng(0x5eed);
  private spo2Lag = 0.97;
  /** the last step's dt, so the oximeter lag is a time constant and not a frame count */
  private dtLast = 1 / 60;
  /** gas held in the lung when the circuit is open: alveolar oxygen and CO2 as they were,
      carried forward at the rate a body actually uses them up */
  private heldPao2 = 100;
  private heldPaco2 = 40;
  private pendingFluid: { ml: number; left: number }[] = [];
  // A hung bag is a running infusion, not a bolus: it gives at a rate and it
  // stops when the bag comes down. Wide-open gravity is ~999 mL/h.
  infusionMlH = 0;
  bagMl = 0;
  private fired = new Set<string>();
  private lastAlarmKey = '';
  private alarmSaid = new Map<string, number>();
  /** which side of the MAP target the patient was on at the last check */
  private onTarget: boolean | null = null;
  /** when the last target-crossing line was written, so a pressure sitting on the line
      cannot fill the log with a crossing every few seconds */
  private lastCrossAt = -999;
  /** a side of the target that is waiting to hold long enough to be worth writing */
  private pendingSide: boolean | null = null;
  private pendingSince = 0;
  paused = false;
  speed = 1;

  constructor(scenario: Scenario) {
    this.limits = {
      mapLo: scenario.targets.map,
      spo2Lo: scenario.targets.spo2,
      hrHi: scenario.targets.hrHi,
      rrHi: 30,
    };
    this.scenario = scenario;
    this.st = { ...scenario.initial };
    for (const d of DRUGS) {
      this.pumps[d.id] = { drugId: d.id, rate: (d.start ?? d.bolus!).lo, running: false, c: 0, ce: 0, startedAt: null, totalGiven: 0, lastChange: null };
    }
    /* Two passes: the first settles the respiratory and oxygenation state, the
       second runs with the oximeter already tracking it. Seeding the lag with 0
       makes the first pass look hypoxic and poisons everything downstream. */
    this.spo2Lag = 0.95;
    this.v = this.compute();
    this.spo2Lag = this.v.sao2;
    this.v = this.compute();
    this.push('note', scenario.openingLine);
  }

  /** an action with a stable name, so nothing has to parse the sentence to know what happened */
  logAct(text: string, act: string) { this.push('act', text, act); }

  private push(kind: LogEntry['kind'], text: string, act?: string) {
    this.log.push({ t: this.t, kind, text, act });
    if (this.log.length > 120) this.log.shift();
  }

  /** Effect-site fraction for one drug, 0..1, from its own PD curve. */
  private effect(drug: Drug): number {
    const p = this.pumps[drug.id];
    const ce = Math.max(0, p.ce);
    const e = Math.pow(ce, drug.pd.gamma) / (Math.pow(drug.pd.ec50, drug.pd.gamma) + Math.pow(ce, drug.pd.gamma));
    return Number.isFinite(e) ? e : 0;
  }

  /** Weight-adjusted rate in mcg/min, because adrenaline is dosed per kg. */
  /** the rate a pump is actually delivering: zero unless it is running */
  private infusing(id: string): number {
    const p = this.pumps[id];
    return p && p.running ? p.rate : 0;
  }

  private mcgMin(drug: Drug): number {
    const p = this.pumps[drug.id];
    return perMinute(drug.unit, p.rate, this.scenario.weightKg);
  }

  private compute(): Vitals {
    const s = this.st;

    /* No organised beat, no output. VF is not a low pressure on the monitor: there is no
       stroke volume at all, the saturation falls as the blood stops moving, and the only
       pressure on the screen is the one a pair of hands makes. */
    if (s.rhythm === 'vf') {
      const kOxiVf = clamp(this.dtLast / 20, 0, 0.5);
      this.spo2Lag = lerp(this.spo2Lag, 0.55, kOxiVf);
      const cprMap = this.cpr ? 38 + (this.t < this.adrenalineUntil ? 12 : 0) : 0;
      return {
        hr: 0, sbp: cprMap, dbp: cprMap * 0.35, map: cprMap,
        spo2: clamp(this.spo2Lag * 100, 45, 100), rr: 0, temp: s.temp,
        co: this.cpr ? 1.6 : 0.2, sv: 0, svr: 9, etco2: this.cpr ? 12 : 4,
        lactate: s.lactate, perfusion: this.cpr ? 0.35 : 0.12,
        cutaneous: this.cpr ? 0.12 : 0.04, renal: this.cpr ? 0.08 : 0.02,
        cerebral: this.cpr ? 0.10 : 0.02, tone: 1, nibp: this.lastNibp,
        fio2: this.vent.on ? this.vent.fio2 : s.fio2,
        pao2: 40, paco2: 60, sao2: 0.55,
        peak: this.vent.on && this.vent.circuit ? this.vent.peep + 20 : 0,
        plateau: this.vent.on && this.vent.circuit ? this.vent.peep + 15 : 0,
        rhythm: 'vf',
        sedation: clamp(DRUGS.reduce((acc, d) => acc + (d.pd.sedation || 0) * this.effect(d), 0), 0, 1),
      };
    }

    // ---- drug effects on the state -------------------------------------
    let svrFactor = 1, contractFactor = 1, hrAdd = 0, shuntFactor = 1;
    let sedFactor = 0, preloadDrag = 0, reflexScale = 1;
    for (const d of DRUGS) {
      const e = this.effect(d);
      const p = this.pumps[d.id];
      if (!p.c && !p.ce) continue;
      for (const term of d.pd.svr) {
        const et = Math.pow(Math.max(0, p.ce), term.gamma) /
          (Math.pow(term.ec50, term.gamma) + Math.pow(Math.max(0, p.ce), term.gamma));
        svrFactor += term.mag * (Number.isFinite(et) ? et : 0);
      }
      contractFactor += d.pd.contractility * e;
      hrAdd += d.pd.hr * e;
      shuntFactor *= 1 + d.pd.shunt * e;
      sedFactor += (d.pd.sedation || 0) * e;
      preloadDrag += (d.pd.preload || 0) * e;
      if (d.pd.reflex !== undefined) reflexScale = Math.min(reflexScale, 1 - (1 - d.pd.reflex) * e);
    }
    const svr = Math.max(2.5, s.svr * svrFactor);

    // ---- preload and stroke volume --------------------------------------
    // Frank-Starling: saturating, so extra volume stops helping once full.
    /* Starling curve, anchored so an under-filled patient sits on its steep
       part: with the old 1.6 the curve was already three-quarters saturated at
       vol 0.8, so a litre of fluid could not move stroke volume enough to be
       visible. Half the coefficient and a matching gain on the constant keeps
       every baseline unchanged and gives volume somewhere to work. */
    /* PEEP is pressure inside the chest, and pressure inside the chest is preload
       taken away: the higher the PEEP, the less blood comes back to the right heart,
       and the same filled patient with the same contractility moves less per beat.
       Modelled, not sourced: 0.035 L of preload lost per cmH2O above 5. The number is
       chosen so the effect is visible and reversible, and it carries no citation. */
    const peepDrag = this.vent.on && this.vent.circuit ? 0.035 * Math.max(0, this.vent.peep - 5) : 0;
    const preload = 1 - Math.exp(-0.8 * Math.max(0.05, s.vol - peepDrag - preloadDrag));
    // afterload costs stroke volume: a clamped circulation empties less well
    const afterload = 1 / (1 + 0.035 * Math.max(0, svr - 9));
    const sv = 109.6 * preload * (s.contractility * contractFactor) * afterload;

    // ---- rate: intrinsic + baroreflex + hypoxic drive --------------------
    const mapPrev = this.v ? this.v.map : 65;
    const spo2Prev = this.v ? this.v.spo2 : 95;
    /* The baroreflex is a feedback loop: rate sets pressure and pressure sets
       rate. Iterating frame to frame makes that loop ring when stroke volume is
       high, so it is solved algebraically instead:
         map = ((A - g*map) * sv/1000) * svr + cvp   =>   map = (A*k + cvp)/(1 + g*k) */
    const hypoxic = Math.max(0, 94 - spo2Prev) * 1.6;
    const g = 1.15, cvp = 3, setPoint = 85;
    /* the AV block takes the reflex away in complete heart block; a drug can take part of it
       away too, which is how a direct alpha-2 bradycardia is kept from summoning a reflex
       tachycardia the drug never causes */
    const reflex = (1 - clamp(s.block, 0, 1)) * reflexScale;
    const A = s.hrSet + hrAdd + hypoxic * reflex + g * setPoint * reflex;
    const k = (sv * svr) / 1000;
    let map = (A * k + cvp) / (1 + g * reflex * k);
    let hr = A - g * reflex * map;
    if (hr > 190) { hr = 190; map = (hr * sv / 1000) * svr + cvp; }
    const floor = 35 - 15 * clamp(s.block, 0, 1);
    if (hr < floor) { hr = floor; map = (hr * sv / 1000) * svr + cvp; }
    const co = Math.max(0.6, (hr * sv) / 1000);
    void mapPrev;
    // pulse pressure: a vasoconstricted circulation gives a narrower one
    const pp = clamp(0.42 * map * Math.pow(svr / 9, 0.35), 18, 90);
    const sbp = map + pp * 0.42;
    const dbp = map - pp * 0.58;

    // ---- breathing -------------------------------------------------------
    const vco2 = s.vco2 * (1 + (s.temp - 37) * 0.13);
    const acidDrive = Math.max(0, s.lactate - 1.5) * 0.26;
    const co2Drive = Math.max(0, (this.v ? this.v.paco2 : 40) - 40) * 0.05;
    const hypoxDrive = Math.max(0, 94 - spo2Prev) * 0.22;
    const sedation = clamp(sedFactor, 0, 1);
    const drive = clamp((1 + acidDrive + co2Drive + hypoxDrive) * (1 - 0.85 * sedation), 0.05, 3.2);
    /* Volume control takes the rate and the volume away from the patient's own drive;
       pressure support leaves the drive in charge and only holds the airway open. */
    /* A circuit that has come apart is not a display state: no pressure reaches the
       patient and no breath reaches the lung, so the pressures read near zero, the CO2
       climbs and the saturation falls while the ventilator goes on cycling happily. */
    const disconnected = this.vent.on && !this.vent.circuit;
    const vc = this.vent.on && this.vent.mode === 'VC';
    const rr = vc ? clamp(this.vent.rate, 6, 40) : clamp(14 * drive, 6, 44);
    const vt = vc ? clamp(this.vent.vt, 200, 850) : clamp(450 / (0.85 + 0.15 * drive), 120, 700);
    const dead = 130 * (s.shunt > 0.15 ? 1.1 : 1);
    const va = disconnected ? 0.35 : Math.max(0.35, (rr * Math.max(30, vt - dead)) / 1000); // L/min
    let paco2 = clamp((0.863 * vco2) / va, 18, 95);

    // ---- oxygenation ------------------------------------------------------
    const fio2 = this.vent.on ? this.vent.fio2 : s.fio2;
    /* With the circuit open nothing is exchanged, so the alveolar gas is not at equilibrium:
       the oxygen already in the lung is used up over about a minute and the CO2 the body is
       still making goes into it at roughly 6 mmHg a minute, which is what apnoea looks like
       on a monitor. Instantaneous equilibrium here would desaturate a patient in seconds. */
    let pao2Alv = Math.max(20, fio2 * (760 - 47) - paco2 / 0.8);
    if (disconnected) {
      this.heldPao2 = Math.max(25, this.heldPao2 - (this.heldPao2 - 25) * Math.min(0.5, this.dtLast / 45));
      this.heldPaco2 = Math.min(95, this.heldPaco2 + 6 * (this.dtLast / 60));
      pao2Alv = this.heldPao2;
      paco2 = this.heldPaco2;
    } else {
      this.heldPao2 = pao2Alv;
      this.heldPaco2 = paco2;
    }
    /* PEEP recruits collapsed lung: the effect saturates, because the units that will
       open have opened and more pressure only overdistends the rest. Five cmH2O is the
       floor the ARDSNet protocol uses, so recruitment is measured from there. */
    const recruit = this.vent.on && !disconnected ? 1 - Math.exp(-Math.max(0, this.vent.peep - 5) / 6) : 0;
    const shunt = clamp(s.shunt * shuntFactor * (1 - 0.5 * recruit), 0, 0.6);
    const hb = 11.5;
    const cc = 1.34 * hb * satFromPo2(pao2Alv) + 0.003 * pao2Alv;
    const cv = 1.34 * hb * 0.70 + 0.003 * 40;
    const ca = (1 - shunt) * cc + shunt * cv;
    const sao2 = clamp((ca - 0.003 * 40) / (1.34 * hb), 0.3, 0.995);
    const pao2 = po2FromSat(sao2);

    /* The oximeter is not the blood. Its own averaging is 4-16 s depending on the setting
       (ISO 80601-2-61, as the Nihon Kohden digest sets it out), and the lag a nurse sees on
       a patient is longer still because the blood has to travel: MacLeod measured 130 s
       (normothermia) to 215 s (mild hypothermia) for a finger probe to register a
       desaturation challenge. Twenty seconds is a time constant inside that range, so a
       step in FiO2 is followed by the number arriving over about a minute, not instantly. */
    const kOxi = clamp(this.dtLast / 20, 0, 0.5);
    this.spo2Lag = lerp(this.spo2Lag, sao2, kOxi);
    const noise = (this.rand() - 0.5) * 0.6;
    const spo2 = clamp(this.spo2Lag * 100 + noise, 45, 100);

    // ---- perfusion ---------------------------------------------------------
    /* Perfusion is flow reaching tissue, and flow needs a pressure head to reach it: a warm
       septic circulation can run a high cardiac output and still under-perfuse because the
       pressure is too low to drive it. Modelling it as flow alone made the bedside report a
       shocked patient as well perfused - 1 s cap refill and 90 mL of urine at a MAP of 54 -
       which teaches a learner to believe the monitor over the patient.

       This one is the systemic number and it stays systemic, because it drives lactate
       clearance, which is whole-body. The bedside does not read it. Six findings off one
       scalar cannot disagree with each other, and their disagreement is the reason to look at
       the patient at all, so each bed below carries its own terms. */
    const pressureHead = clamp((map - 40) / 32, 0, 1.25);
    const perfusion = clamp((co / 5.2) * pressureHead, 0.05, 1.4);

    /* Renal bed. Autoregulated across 80-180 mmHg, where renal blood flow and GFR are held
       flat against perfusion pressure, and capped at the top rather than rising: a plateau
       that rewards a higher pressure turns the model into an argument for over-pressurising,
       which is the opposite of what the room should teach. Below 80 the head falls in
       proportion to pressure, which is how the fall is described below the lower limit of
       autoregulation ("renal autoregulation only operates at a renal perfusion pressure of
       greater than 65-75 mm Hg, and renal blood flow decreases in proportion to renal
       perfusion pressure below this critical threshold", Gastroenterology 2007, Figure 1A,
       doi:10.1053/j.gastro.2007.10.055; the 80-180 plateau is stated in the abstract of
       Physiological Reviews 2013, "Renal Autoregulation in Health and Disease",
       doi:10.1152/physrev.00042.2012).

       The extrapolation below 65 mmHg is the model's own. The source describes the fall as
       proportional and prints no zero point, so this runs proportional to zero rather than
       inventing an intercept: a labelled extrapolation, not a measured curve.

       What the plateau's start means for the case is not an accident: at the MAP 65 this
       scenario targets, renal perfusion is already off the plateau and falling. That is why a
       nurse watches the urine rather than trusting a MAP of 65. */
    const renalHead = map >= 80 ? 1 : Math.max(0, map) / 80;
    const renalPerfusion = clamp((co / 5.2) * renalHead, 0.02, 1.4);

    /* Cutaneous bed. Skin flow is not autoregulated: it is sympathetic, and the baroreflex and
       the circulating catecholamines cut it early and hard as a compensatory response, which
       is why a patient can be mottled to the knees with a MAP of 65 (adrenergic control of the
       human cutaneous circulation, doi:10.1139/H09-076; mottling as heterogeneous cutaneous
       vasoconstriction in septic shock, Ait-Oufella, Intensive Care Med 2011,
       doi:10.1007/s00134-011-2163-y). The weights are model behaviour and carry no citation:
       they set how fast the skin shuts down against a pressure deficit, the septic load and
       the vasopressor in the line. */
    const noradRate = this.infusing('noradrenaline');
    const adrRate = this.infusing('adrenaline');
    /* The baroreflex term carries the compensation and the septic load only nudges it: at the
       start of warm septic shock the skin is warm and flushed with a low pressure, because the
       tone has not come up yet. Weighting the load heavily pinned the tone at 1 from the first
       second and mottled a patient who should look warm. */
    const tone = clamp(0.55 * (90 - map) / 40 + 0.12 * this.sepsisLoad + 0.35 * (noradRate + adrRate), 0, 1);
    const cutaneousPerfusion = clamp((co / 5.2) * (1 - 0.8 * tone), 0.04, 1.4);

    /* Cerebral bed. Flat across 60-160 mmHg, falling below 60 in proportion to pressure.
       Lassen's curve is the usual reference and its limits are an extrapolation rather than a
       measured curve, which Physiological Reviews 2020 says plainly
       (doi:10.1152/physrev.00022.2020). Glucose is not a state in this model, so mentation
       carries cerebral flow and sedation and nothing else. */
    const cerebralHead = map >= 60 ? 1 : Math.max(0, map) / 60;
    const cerebralPerfusion = clamp((co / 5.2) * cerebralHead, 0.02, 1.4);

    /* Airway pressures. Compliance falls as shunt rises (a stiff, consolidated lung) and
       as the chest fills with volume; the peak carries a resistive term on top of the
       plateau, which is what separates an airway problem from a lung problem. */
    const compliance = clamp(58 - 70 * shunt - Math.max(0, s.vol - 1) * 10, 10, 90);
    const plateau = this.vent.on && !disconnected ? this.vent.peep + vt / compliance : 0;
    /* Secretions add resistance and nothing else: they raise the peak while the plateau
       stays where it was, which is exactly the split the alarm teaches. */
    const peak = this.vent.on && !disconnected ? plateau + 6 * (vt / 450) + 14 * s.secretions : 0;

    return {
      hr, sbp, dbp, map, spo2, rr, temp: s.temp,
      co, sv, svr, etco2: paco2,
      peak, plateau,
      rhythm: s.rhythm,
      sedation,
      lactate: s.lactate, perfusion, fio2, pao2, paco2, sao2,
      cutaneous: cutaneousPerfusion, renal: renalPerfusion, cerebral: cerebralPerfusion, tone,
      nibp: this.lastNibp,
    };
  }

  /** advance the model */
  step(dtRaw: number) {
    if (this.paused) return;
    const dt = clamp(dtRaw * this.speed, 0, 0.25); // capped so a tab switch cannot explode it
    this.dtLast = dt;
    this.t += dt;
    const s = this.st;
    const dm = dt / 60; // minutes

    // ---- drug pharmacokinetics ------------------------------------------
    for (const d of DRUGS) {
      const p = this.pumps[d.id];
      /* One effect-site compartment, lagging the rate with two time constants:
         the label gives an onset and an offset, and they are not the same
         number, so the model has to carry both. Concentration is kept in the
         drug's own label unit (mcg/min, or mcg/kg/min for adrenaline), so EC50
         is comparable and a steady state reads back as the rate set. */
      const input = p.running ? p.rate : 0;
      const tau = p.running ? d.pd.tauOn : d.pd.tauOff;
      const k = Math.min(0.9, dm / tau);
      p.ce += (input - p.ce) * k;
      p.c = p.ce;
      if (p.running) p.totalGiven += this.mcgMin(d) * dm;
    }

    /* What collects in the tube: slow, and the reason a peak pressure creeps up on a
       patient who has not changed otherwise. */
    s.secretions = Math.min(1, s.secretions + 0.15 * dm);

    // ---- the arrest -------------------------------------------------------
    /* Two ways in, both of them the patient's own numbers rather than a cue: a pressure
       that has been too low to perfuse for twenty seconds, or a saturation that has been
       too low for forty-five. Whichever comes first, the heart fibrillates. */
    if (s.rhythm === 'vf') {
      s.arrest += dt;
      s.lactate = Math.min(20, s.lactate + 0.35 * dm);
    } else if (this.v) {
      if (this.v.map < 25) this.lowMapFor += dm; else this.lowMapFor = Math.max(0, this.lowMapFor - dm * 0.5);
      if (this.v.spo2 < 60) this.lowSatFor += dm; else this.lowSatFor = Math.max(0, this.lowSatFor - dm * 0.5);
      if (this.lowMapFor > 0.33) this.enterVf('the pressure had been too low to perfuse for long enough');
      else if (this.lowSatFor > 0.75) this.enterVf('the saturation had been too low for too long');
    }

    // ---- volume ----------------------------------------------------------
    s.vol -= (s.leak + s.bleeding) * dm;
    for (const b of this.pendingFluid) {
      const give = Math.min(b.left, 250 * dm); // 250 mL/min, a pressure bag
      b.left -= give;
      // one unit of vol is roughly 55 mL/kg of distributable volume, so 500 mL
      // in an 80 kg adult is +0.11: helpful, partial, and not a fix on its own
      s.vol += give / (this.scenario.weightKg * 30);
      this.fluidMl += give;
    }
    this.pendingFluid = this.pendingFluid.filter((b) => b.left > 0.5);

    // ---- infusion from the hung bag --------------------------------------
    if (this.infusionMlH > 0 && this.bagMl > 0) {
      const give = Math.min(this.bagMl, (this.infusionMlH / 60) * dm);
      this.bagMl -= give;
      s.vol += give / (this.scenario.weightKg * 30);
      this.fluidMl += give;
      if (this.bagMl <= 0.5) { this.bagMl = 0; this.infusionMlH = 0; this.push('act', 'Bag empty'); }
    }

    if (!this.lastNibp) this.lastNibp = { sbp: Math.round(this.v.sbp), dbp: Math.round(this.v.dbp), at: 0 };

    // ---- NIBP: a cycle finishes and reports what it measured -------------
    if (this.nibpStartedAt && this.t >= this.nibpDoneAt && (!this.lastNibp || this.lastNibp.at < this.nibpStartedAt)) {
      this.lastNibp = { sbp: Math.round(this.v.sbp), dbp: Math.round(this.v.dbp), at: this.t };
      this.push('note', 'NIBP ' + this.lastNibp.sbp + '/' + this.lastNibp.dbp + ' mmHg');
    }

    // ---- slow drifts ------------------------------------------------------
    /* Two mechanisms pull on one number, which is the teaching point: production from the
       insult and from the catecholamine load, clearance from perfusion. Production is
       accelerated glycolysis and regional hypoperfusion; the catecholamine term is why a
       vasopressor can hold the pressure while the lactate keeps climbing. */
    /* Clearance turns positive at a perfusion a treated patient can actually reach: the gate
       used to be 0.55, which needed a MAP of about 62 before any lactate cleared at all, so the
       number could not fall in the very state the treatment was aiming for. */
    const clearance = clamp((this.v.perfusion - 0.40) * 0.90, -0.05, 0.30);
    /* A pump that is loaded but not running is not delivering anything. Reading `rate` alone
       counted the label's starting rate as if it were in the line: a noradrenaline syringe set
       up at 8 mcg/min and left stopped added the catecholamine term to lactate production and
       to sympathetic tone from the first second of the scenario. */
    const noradR = this.infusing('noradrenaline');
    const adrR = this.infusing('adrenaline');
    /* The catecholamine terms are deliberately small: a patient who is being treated properly
       must be able to clear more than the drug adds, or the marker rises while the treatment
       works, which teaches a learner to distrust the one number everybody uses. Model
       behaviour, no citation implied. */
    const productionPerMin = 0.16 * this.sepsisLoad + 0.02 * clamp(noradR, 0, 2) + 0.03 * clamp(adrR, 0, 2);
    s.lactate = clamp(s.lactate + (productionPerMin - clearance) * dm, 0.4, 15);
    s.temp = lerp(s.temp, 37.4, 0.004 * dm);

    this.lactateTrace.push({ t: this.t, v: s.lactate });
    if (this.lactateTrace.length > 400) this.lactateTrace.shift();
    this.v = this.compute();
    if (this.v.rhythm !== 'vf') {
      if (this.v.map < 20) this.lowOutputFor += dt;
      else this.lowOutputFor = 0;
      if (this.circulatoryDeathAt === null && this.lowOutputFor >= 90) this.circulatoryDeathAt = this.t;
    }
    if (this.t - this.lastSampleAt >= 5) {
      this.lastSampleAt = this.t;
      this.trace.push({
        t: Math.round(this.t), map: this.v.map, hr: this.v.hr, spo2: this.v.spo2, lac: s.lactate,
        vol: s.vol, svr: s.svr, contr: s.contractility, sed: this.v.sedation,
        norad: this.pumps['noradrenaline']?.rate || 0, adr: this.pumps['adrenaline']?.rate || 0,
        infMlH: this.infusionMlH,
      });
      if (this.trace.length > 360) this.trace.shift();
    }
    this.checkAlarms();
    this.fireTimeline();
  }

  private fireTimeline() {
    for (const ev of this.scenario.timeline) {
      if (this.fired.has(ev.id) || this.t < ev.at) continue;
      this.fired.add(ev.id);
      if (ev.apply) ev.apply(this.st, this);
      this.push('event', ev.text);
    }
  }

  /** What a nurse finds by looking at the patient rather than at the monitor. Every finding is
      derived from the same state the numbers come from, which is the point: two patients can
      share a MAP and need opposite things, and only the bedside tells them apart. `why` is the
      state behind the finding, for the debrief to read rather than guess. */
  assess(kind: 'capRefill' | 'mentation' | 'mottling' | 'urine' | 'chest' | 'skin'):
    { label: string; value: string; why: string } {
    const v = this.v, s = this.st;
    const cap = clamp(4.5 - v.cutaneous * 4, 1, 6);
    switch (kind) {
      case 'capRefill':
        return { label: 'Capillary refill', value: cap.toFixed(0) + ' s', why: 'skin flow ' + v.cutaneous.toFixed(2) };
      case 'mentation': {
        const drowsy = v.sedation > 0.5;
        const confused = !drowsy && v.cerebral < 0.55;
        return { label: 'Mentation',
          value: drowsy ? 'Rousable only to a shout' : confused ? 'Confused, slow to answer' : 'Alert and orientated',
          why: 'sedation ' + v.sedation.toFixed(2) + ', cerebral flow ' + v.cerebral.toFixed(2) };
      }
      case 'mottling': {
        /* mottling is a skin finding, and skin flow is the body's own compensatory response,
           so this reads the cutaneous term rather than the systemic one: a patient on a
           vasopressor can be mottled to the knees with a MAP of 65, and that is the patient
           this panel exists to show. */
        const mottled = v.cutaneous < 0.35;
        return { label: 'Skin', value: mottled ? 'Mottled to the knees' : 'No mottling',
          why: 'skin flow ' + v.cutaneous.toFixed(2) + ', SVR ' + s.svr.toFixed(1) };
      }
      case 'urine': {
        /* renal flow, then the hormonal response: hypoperfusion concentrates the urine through
           ADH and the renin-angiotensin-aldosterone axis, so the same renal flow makes less
           urine in a squeezed patient than in a warm one (urine output in critical illness,
           PMC3224471). The 0.35 is model behaviour, not a measured number. */
        const mlh = Math.round(clamp((v.renal - 0.35) * 90 * (1 - 0.35 * v.tone), 0, 90));
        return { label: 'Urine', value: mlh < 5 ? 'Nothing in the bag this hour' : mlh + ' mL in the last hour',
          why: 'renal flow ' + v.renal.toFixed(2) + ', tone ' + v.tone.toFixed(2) };
      }
      case 'chest': {
        const wet = s.vol > 0.95;
        return { label: 'Chest', value: wet ? 'Fine crackles at both bases' : 'Clear, equal both sides',
          why: 'volume ' + s.vol.toFixed(2) + ' L' };
      }
      case 'skin': {
        const cold = v.cutaneous < 0.35, flushed = v.cutaneous > 0.9;
        return { label: 'Skin temperature',
          value: cold ? 'Cool to the elbow' : flushed ? 'Warm, flushed' : 'Warm peripherally',
          why: 'skin flow ' + v.cutaneous.toFixed(2) + ', SVR ' + s.svr.toFixed(1) };
      }
    }
  }

  /** move a limit; the alarm that follows uses the new value immediately */
  setLimit(id: 'mapLo' | 'spo2Lo' | 'hrHi' | 'rrHi', value: number) {
    const before = this.limits[id];
    if (before === value) return;
    this.limits[id] = value;
    const label = id === 'mapLo' ? 'MAP low limit' : id === 'spo2Lo' ? 'SpO₂ low limit' : id === 'hrHi' ? 'Rate high limit' : 'Respiratory rate high limit';
    this.push('act', label + ' set to ' + value);
  }

  /** silence the alarm sound for a while; it re-arms on its own */
  silenceAlarms(seconds = 120) {
    this.silencedUntil = this.t + seconds;
    this.push('act', 'Alarms silenced for ' + Math.round(seconds) + ' s');
  }

  get silenced() { return this.t < this.silencedUntil; }

  /** start a blood pressure measurement; it reports when the cycle finishes */
  startNibp() {
    if (this.nibpStartedAt && this.t < this.nibpDoneAt) return false;
    this.nibpStartedAt = this.t;
    this.nibpDoneAt = this.t + 30;
    this.push('act', 'NIBP cycling');
    return true;
  }

  get nibpRunning() { return this.nibpStartedAt > 0 && this.t < this.nibpDoneAt; }

  /** Take a cuff reading now, from the model as it stands at this second.
      The scenario's own readings go through here instead of being written into the sentence,
      so the number on the NIBP cell is the engine's number at the second the line is
      announced. The alternative is what shipped this morning: a line that announced a
      re-measurement while the cell held a reading taken at 0:00, because a scripted event
      has no way to reach the cuff. A reading is a snapshot, so it stays on the cell until
      the next one, which is what a cuff does. No reading is taken in VF: a cuff on a patient
      with no output measures the hand on the chest, not a pressure. */
  takeCuffReading() {
    if (this.st.rhythm === 'vf') return null;
    const sbp = Math.round(this.v.sbp), dbp = Math.round(this.v.dbp);
    this.lastNibp = { sbp, dbp, at: this.t };
    this.push('note', 'NIBP ' + sbp + '/' + dbp + ' mmHg');
    return this.lastNibp;
  }

  /** MAP alarm state, with hysteresis: on below 65 held for 8 s, off at 67. The pair is this
      simulation's choice, not a published monitoring standard, and the guide says so. */
  private mapAlarmOn = false;
  private mapBelowSince = -1;
  /** the hold guards a re-fire after a clear; it must not silence a patient who is already
      below target when the case opens */
  private mapAlarmFired = false;

  /* The evaluation the next frame would run anyway, exposed so the first paint can show the
     alarms the patient arrives with instead of an empty bar for one frame. */
  syncAlarms() { this.checkAlarms(); }

  private checkAlarms() {
    const v = this.v;
    const g = this.limits;
    const list: Alarm[] = [];
    /* The alarm means "below target", so it fires 2 mmHg under the target and stops the
       moment the target is reached - the way a nurse sets it. Hysteresis only keeps it from
       chattering: it fires after 8 s continuously below 63 and clears at 65, so a two-second
       dip does not fire it and the dose that reaches target does silence it. */
    const mapFire = g.mapLo - 2;
    if (v.map < mapFire) { if (this.mapBelowSince < 0) this.mapBelowSince = this.t; }
    else this.mapBelowSince = -1;
    if (!this.mapAlarmOn && this.mapBelowSince >= 0 && (!this.mapAlarmFired || this.t - this.mapBelowSince >= 8)) {
      this.mapAlarmOn = true;
      this.mapAlarmFired = true;
    }
    if (this.mapAlarmOn && v.map >= g.mapLo) this.mapAlarmOn = false;
    if (this.mapAlarmOn) {
      list.push({ id: 'map', text: 'MAP below target', tone: v.map < g.mapLo - 6 ? 'danger' : 'warn', since: this.t });
    }
    if (v.spo2 < g.spo2Lo - 4) list.push({ id: 'spo2', text: 'SpO₂ low', tone: 'danger', since: this.t });
    else if (v.spo2 < g.spo2Lo) list.push({ id: 'spo2', text: 'SpO₂ below target', tone: 'warn', since: this.t });
    if (v.hr > g.hrHi) list.push({ id: 'hr', text: 'Tachycardia', tone: 'warn', since: this.t });
    if (v.rr > g.rrHi) list.push({ id: 'rr', text: 'Tachypnoea', tone: 'warn', since: this.t });
    /* The ventilator's own alarm, and the one a nurse is examined on. The peak alone says
       something is wrong; the plateau beside it says where. High peak with a high plateau
       is the lung or the chest wall; high peak with a plateau that is normal is the airway.
       The reason travels with the alarm into the log, because the number is the easy part. */
    if (v.rhythm === 'vf') {
      list.push({ id: 'vf', text: 'Ventricular fibrillation', tone: 'danger', since: this.t,
        why: 'no pulse — start compressions and charge the defibrillator: 150 J or more, one shock, then two minutes on the chest' });
    }
    if (this.vent.on && !this.vent.circuit) {
      list.push({ id: 'lowpeak', text: 'Low pressure', tone: 'danger', since: this.t,
        why: 'peak ' + Math.round(v.peak) + ' — the circuit has come apart or the tube is out: look at the patient before the machine' });
    } else if (this.vent.on && v.peak >= 35) {
      const why = v.plateau >= 30
        ? 'plateau ' + Math.round(v.plateau) + ' — the lung or the chest wall: oedema, collapse, a pneumothorax, or a tube in too far'
        : 'plateau ' + Math.round(v.plateau) + ' — the airway: secretions, a blocked or kinked tube, bronchospasm, biting';
      list.push({ id: 'peak', text: 'Peak pressure high', tone: v.peak >= 40 ? 'danger' : 'warn', since: this.t, why });
    }
    const key = list.map((a) => a.id + a.tone).join(',');
    if (key !== this.lastAlarmKey) {
      for (const a of list) {
        const said = this.alarmSaid.get(a.id) ?? -999;
        if (!this.silenced && this.t - said > 45) {
          this.alarmSaid.set(a.id, this.t);
          this.push('alarm', a.text + (a.why ? ' · ' + a.why : '') + ' — ' + (a.tone === 'danger' ? 'high priority' : 'advisory'));
        }
      }
      this.lastAlarmKey = key;
    }
    this.alarms = list.map((a) => {
      const prev = this.alarms.find((x) => x.id === a.id);
      return { ...a, since: prev ? prev.since : this.t };
    });

    /* The log records what the pressure did, not only what was given. A line each time
       the MAP crosses its target, naming whatever was running at the time, is what makes
       a drug's effect readable afterwards: it went up on noradrenaline, and it came back
       down when the noradrenaline came off. */
    /* What the pressure did, not only what was given. A crossing has to hold for 8 s
       before it is written, and a band of 0.5 mmHg plus a 20 s guard keeps a MAP sitting
       on the target from filling the log with a crossing every few seconds. */
    const atTarget = v.map >= g.mapLo;
    if (this.onTarget === null) this.onTarget = atTarget;
    else {
      const side = this.onTarget === false ? v.map >= g.mapLo + 0.5 : v.map >= g.mapLo - 0.5;
      if (side === this.onTarget) this.pendingSide = null;
      else if (this.pendingSide !== side) { this.pendingSide = side; this.pendingSince = this.t; }
      else if (this.t - this.pendingSince >= 8 && this.t - this.lastCrossAt > 20) {
        this.onTarget = side;
        this.lastCrossAt = this.t;
        this.pendingSide = null;
        const running = DRUGS.filter((d) => this.pumps[d.id].running).map((d) => d.name);
        const on = running.length ? ' on ' + running.join(' + ') : '';
        this.push('event', 'MAP ' + Math.round(v.map) + (side ? ' — target reached' : ' — back below target') + on);
      }
    }
  }

  /** Predicted body weight (ARDSNet): male 50 + 0.91 x (height cm - 152.4). */
  get pbwKg() {
    const h = this.scenario.heightCm - 152.4;
    return this.scenario.sex === 'M' ? 50 + 0.91 * h : 45.5 + 0.91 * h;
  }

  /** What the panel shows for the set volume: mL, and the mL/kg PBW it works out to. */
  get vtPerKg() { return this.vent.vt / this.pbwKg; }

  // ---- actions -----------------------------------------------------------
  startPump(drugId: string, rate: number) {
    const d = DRUGS.find((x) => x.id === drugId);
    if (!d) return;
    const p = this.pumps[drugId];
    if (!d.pumpRange) return; // a push drug has no rate to set
    p.rate = clamp(rate, d.pumpRange[0], d.pumpRange[1]);
    p.running = true;
    p.startedAt = this.t;
    p.lastChange = this.t;
    this.push('act', d.name + ' started at ' + this.rateLabel(d, p.rate), 'drug');
  }

  /** A push: the dose lands in the effect-site compartment at once and comes off with the
   *  drug's own offset, so a bolus behaves like a bolus and not like a slow infusion. */
  pushBolus(drugId: string, dose: number) {
    const d = DRUGS.find((x) => x.id === drugId);
    if (!d || !d.bolus) return false;
    const p = this.pumps[drugId];
    /* a record in mg/kg is dosed per kilo, and the compartment stays in the record's own unit
       so its PD curve still reads; only the absolute milligram figure - the ceiling and the log
       line - needs the patient's weight */
    const perKg = d.unit === 'mg/kg';
    const amount = clamp(dose, d.bolus.lo, d.bolus.hi);
    const amountMg = perKg ? amount * this.scenario.weightKg : amount;
    /* the label's own ceiling for this indication: past 3 mg the answer is pacing, not more drug */
    if (!perKg && p.totalGiven + amountMg > 3 + 1e-9) {
      this.push('note', 'Atropine ' + p.totalGiven + ' mg has gone in. The maximum for this indication is 3 mg: the next step is pacing, not another milligram.');
      return false;
    }
    p.c += amount;
    p.ce += amount;
    p.totalGiven += amountMg;
    p.lastChange = this.t;
    this.push('act', d.name + ' ' + (Math.round(amountMg * 100) / 100) + ' mg IV' + (perKg ? ' (' + amount + ' mg/kg)' : ''));
    return true;
  }

  setRate(drugId: string, rate: number) {
    const d = DRUGS.find((x) => x.id === drugId);
    if (!d) return;
    const p = this.pumps[drugId];
    if (!d.pumpRange) return; // a push drug has no rate to set
    const next = clamp(rate, d.pumpRange[0], d.pumpRange[1]);
    if (Math.abs(next - p.rate) < 1e-9) return;
    const early = this.adjustHold(drugId);
    p.rate = next;
    p.lastChange = this.t;
    this.push('act', d.name + (p.running ? ' titrated to ' : ' set to ') + this.rateLabel(d, next));
    /* a rule the learner can break is a lesson, provided the record says what was broken */
    if (early > 0 && d.adjustMin) {
      this.push('note', d.name + ' adjusted ' + Math.floor(early / 60) + ' min ' + String(Math.round(early % 60)).padStart(2, '0') + ' s inside the ' + d.adjustMin.minutes + '-minute interval the label asks for: the effect site has not caught up, so the rate now reads higher than the effect');
    }
  }

  /** seconds still to wait before this drug may be adjusted again; 0 when it may */
  adjustHold(drugId: string): number {
    const d = DRUGS.find((x) => x.id === drugId);
    const p = this.pumps[drugId];
    if (!d || !p || !d.adjustMin || p.lastChange == null) return 0;
    return Math.max(0, p.lastChange + d.adjustMin.minutes * 60 - this.t);
  }

  stopPump(drugId: string) {
    const d = DRUGS.find((x) => x.id === drugId);
    if (!d) return;
    const p = this.pumps[drugId];
    if (!p.running) return;
    p.running = false;
    this.push('act', d.name + ' stopped');
  }

  /* The ventilator, as a device: every setter writes a log line, because what was set and
     when is part of the record. Nothing here is a display value. */
  setVent(patch: Partial<{ on: boolean; mode: 'VC' | 'PS'; fio2: number; peep: number; vt: number; rate: number; circuit: boolean }>) {
    const before = { ...this.vent };
    Object.assign(this.vent, patch);
    const v = this.vent;
    if (patch.on === true && !before.on) this.push('act', 'Ventilator on: ' + (v.mode === 'VC' ? 'volume control' : 'pressure support') + ', FiO2 ' + Math.round(v.fio2 * 100) + '%, PEEP ' + v.peep + ' cmH2O');
    else if (patch.on === false && before.on) this.push('act', 'Ventilator off, back on the mask');
    if (patch.mode && patch.mode !== before.mode) this.push('act', 'Mode: ' + (v.mode === 'VC' ? 'volume control' : 'pressure support'));
    if (patch.fio2 !== undefined && patch.fio2 !== before.fio2) this.push('act', 'FiO2 set to ' + Math.round(v.fio2 * 100) + '%');
    if (patch.peep !== undefined && patch.peep !== before.peep) this.push('act', 'PEEP set to ' + v.peep + ' cmH2O');
    if (patch.vt !== undefined && patch.vt !== before.vt) this.push('act', 'Tidal volume set to ' + Math.round(v.vt) + ' mL (' + this.vtPerKg.toFixed(1) + ' mL/kg predicted)');
    if (patch.rate !== undefined && patch.rate !== before.rate) this.push('act', 'Rate set to ' + v.rate + '/min');
    if (patch.circuit === false && before.circuit) this.push('event', 'The circuit has come apart at the patient end');
    if (patch.circuit === true && !before.circuit) this.push('event', 'Circuit reconnected');
  }

  private enterVf(why: string) {
    const s = this.st;
    s.rhythm = 'vf';
    s.arrest = 0;
    /* the counters that got the patient here are spent: they re-arm from whatever the
       pressure does after this, so a converted patient is not dragged straight back in */
    this.lowMapFor = 0;
    this.lowSatFor = 0;
    this.push('event', 'Ventricular fibrillation — ' + why);
  }

  /** Chest compressions: they buy time and a little pressure, and they do not fix the rhythm. */
  compress(on: boolean) {
    if (this.cpr === on) return;
    this.cpr = on;
    this.push('act', on ? 'Compressions started, 100-120 a minute, depth 5-6 cm' : 'Compressions stopped');
  }

  /** Defibrillation. Energy and first-shock efficacy come from ERC 2021 Adult ALS:
   *  a single biphasic shock of at least 150 J, then two minutes of compressions, and
   *  first-shock efficacy at 150-200 J is reported at 86-98%. Success falls the longer
   *  the heart has been fibrillating, so the same shock is worth less at two minutes
   *  than at twenty seconds. Below 150 J is below the lowest energy the guideline gives. */
  shock(joules: number) {
    const s = this.st;
    if (s.rhythm !== 'vf') {
      this.push('note', 'Nothing to shock: the rhythm on the monitor is organised');
      return { fired: false, converted: false, p: 0 };
    }
    this.shocks += 1;
    const base = joules >= 150 ? 0.92 : joules >= 120 ? 0.78 : 0.45;
    /* The two arrest drugs are modelled, not sourced: the guideline gives the dose and the
       timing, not a probability, so what they buy here is a visible lift in the pressure
       compressions generate and a better chance that the next shock holds. */
    const boost = (this.t < this.adrenalineUntil ? 0.08 : 0) + (this.amiodaroneGiven ? 0.1 : 0);
    const p = clamp(base - 0.0012 * s.arrest + boost, 0.2, 0.97);
    const converted = this.rand() < p;
    if (converted) {
      s.rhythm = 'sinus';
      s.arrest = 0;
      this.lowMapFor = 0;
      this.lowSatFor = 0;
      this.push('act', 'Shock ' + Math.round(joules) + ' J — organised rhythm on the monitor, check for a pulse');
    } else {
      this.push('act', 'Shock ' + Math.round(joules) + ' J — still in VF, back on the chest');
    }
    return { fired: true, converted, p };
  }

  /** Adrenaline 1 mg IV in arrest: after the third shock, then every 3-5 minutes
   *  (ERC 2021 Adult ALS). The mechanism the guideline gives it is coronary and cerebral
   *  perfusion pressure during compressions, so that is what it lifts here. */
  pushAdrenaline() {
    const s = this.st;
    if (s.rhythm !== 'vf') { this.push('note', 'Adrenaline in arrest is for a patient with no pulse'); return false; }
    if (this.shocks < 3) { this.push('note', 'Not yet: in a shockable rhythm adrenaline follows the third shock'); return false; }
    if (this.t < this.adrenalineUntil - 180) { this.push('note', 'Too soon: adrenaline is every 3 to 5 minutes'); return false; }
    this.adrenalineUntil = this.t + 240;
    this.push('act', 'Adrenaline 1 mg IV — the pressure compressions generate should come up');
    return true;
  }

  /** Amiodarone 300 mg IV after three shocks for VF that has not converted, then 150 mg
   *  after the fifth (ERC 2021 Adult ALS). */
  pushAmiodarone() {
    const s = this.st;
    if (s.rhythm !== 'vf') { this.push('note', 'Amiodarone in arrest is for a shockable rhythm that has not converted'); return false; }
    if (this.shocks < 3) { this.push('note', 'Not yet: amiodarone follows the third shock'); return false; }
    if (this.amiodaroneGiven) {
      if (this.shocks < 5) { this.push('note', '300 mg has already gone in; the next dose is 150 mg after the fifth shock'); return false; }
      if (this.amiodaroneDoses >= 2) { this.push('note', 'Both amiodarone doses have been given: 300 mg and 150 mg'); return false; }
      this.amiodaroneDoses = 2;
      this.push('act', 'Amiodarone 150 mg IV — the second dose, after the fifth shock');
      return true;
    }
    this.amiodaroneGiven = true;
    this.amiodaroneDoses = 1;
    this.push('act', 'Amiodarone 300 mg IV — for VF that has not converted after three shocks');
    return true;
  }

  /** Suction: the mechanical fix for the airway branch of a high peak pressure. */
  suction() {
    const had = this.st.secretions;
    this.st.secretions = 0.05;
    if (had < 0.12) this.push('act', 'Suctioned: the tube was clear, and suctioning a clear tube costs a little oxygen');
    else this.push('act', 'Tube suctioned - thick secretions came up, and the peak pressure comes down');
  }

  startFluid(mlH: number, bagMl = 1000) {
    this.bagMl = bagMl;
    this.infusionMlH = mlH;
    this.push('act', 'Crystalloid: pressure bag wide open, about 500 mL in two minutes (' + Math.round(mlH / 1000) + ' L/h)', 'fluid');
  }

  setFluidRate(mlH: number) {
    if (this.infusionMlH === 0 && mlH > 0) { this.push('act', 'Infusion restarted at ' + mlH + ' mL/h'); }
    else if (mlH === 0 && this.infusionMlH > 0) { this.push('act', 'Infusion stopped'); }
    this.infusionMlH = mlH;
  }

  stopFluid() {
    if (this.infusionMlH > 0) this.push('act', 'Bag taken down, infusion stopped');
    this.infusionMlH = 0;
    this.bagMl = 0;
  }

  giveFluid(ml: number) {
    this.pendingFluid.push({ ml, left: ml });
    this.push('act', 'Crystalloid ' + ml + ' mL running');
  }

  rateLabel(d: Drug, r: number) {
    return fmtRate(d.unit, r);
  }

  private lactateTrace: { t: number; v: number }[] = [];
  private lactateTrend() {
    const now = this.lactateTrace[this.lactateTrace.length - 1];
    const past = this.lactateTrace.find((x) => now && now.t - x.t <= 45);
    if (!now || !past || now.t - past.t < 10) return 0;
    return now.v - past.v;
  }

  /** How the patient is doing, judged from the state, not from what was done. */
  verdict() {
    const v = this.v;
    const g = this.scenario.targets;
    const mapOk = v.map >= g.map;
    const oxOk = v.spo2 >= g.spo2;
    const perfOk = v.lactate < 2.4;
    const lactateRising = this.lactateTrend() > 0.015;
    if (mapOk && oxOk && perfOk) return { key: 'stable', text: 'Perfusing — pressure, oxygen and lactate all going the right way', tone: 'ok' as const };
    if (mapOk && oxOk && lactateRising) return { key: 'cosmetic', text: 'Numbers look better, lactate still climbing — the fix is not reaching the tissue', tone: 'danger' as const };
    if (mapOk && oxOk) return { key: 'improving', text: 'Pressure and oxygen up, lactate still clearing', tone: 'warn' as const };
    if (!mapOk && !oxOk) return { key: 'critical', text: 'Not perfusing', tone: 'danger' as const };
    /* Describe the state, not the learner: the old line asserted 'Oxygen up' in a case where
       nobody had touched the oxygen, which read as a lie on a heart-block patient. */
    return { key: 'partial', text: mapOk ? 'Pressure holding, oxygen low' : 'Pressure low, oxygen holding', tone: 'warn' as const };
  }
}

export { clamp };

/**
 * How far the chest has moved, 0 at the start of a breath and 1 at its top.
 *
 * Amplitude comes from the rate as well as the phase. The phase alone freezes wherever it
 * was when the rate fell to zero, which left the chest stretched mid-inspiration for a whole
 * arrest: a patient holding a breath through a rhythm with no output, which is the opposite
 * of what the room should teach. With the rate in the amplitude, no rate is no movement, and
 * the chest comes back to its own baseline.
 *
 * Model behaviour, not a measurement: full excursion from 12 breaths a minute up, scaled
 * linearly below it, because a shallow breath should look shallow.
 */
export function chestMotion(t: number, rr: number): number {
  if (!(rr > 0)) return 0;
  const amp = Math.min(1, rr / 12);
  return (0.5 - 0.5 * Math.cos((t * rr / 60) * Math.PI * 2)) * amp;
}
