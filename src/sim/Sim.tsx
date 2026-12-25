import SimLoading from './SimLoading';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './sim.css';
import { Sim as Engine, chestMotion } from './engine';
import { SCENARIOS, scenarioById } from './scenario';
import { septicDecline, type Decline } from './deterioration';
import { gaugeOf, setCannulaGauge } from './gauges';
import { byId } from './pharmacology';
import bayPhoto from './bay-photo-room.webp';
import { CATEGORIES, ITEMS, classById, itemsIn, LABEL_STANDARD } from './inventory';

/* A cabinet drawer is offered only when something is in it. Three of the eight categories declare
   classes that hold no item yet, so they opened an empty shelf under a name that promised drugs.
   The filter is on the stock, not on a list of ids: a drawer comes back the day its first item does. */
const STOCKED = CATEGORIES.filter((c) => itemsIn(c).length > 0);
import { ItemArt, hasArt, mlOf } from './ItemArt';
import { DRUGS, CRYSTALLOID, NORADRENALINE, ADRENALINE, UNIT_DECIMALS, UNIT_LABEL } from './pharmacology';
import { Bay } from './Bay';
import { SUPERVISOR, FICTION_NOTICE, type CallOption } from './supervisor';
import { Monitor } from './Monitor';
import { World, accessReady, loadedDrug, pumpPlace, type Place, type PumpChannel } from './objects';
import { SimAudio } from './audio';

const INACSL = 'https://www.nursingsimulation.org/article/S1876-1399(21)00093-1/fulltext';

// Durations in the debrief are read by a person, so they read as English:
// "1 second", "45 seconds", "2 minutes 10 seconds", "1 hour 5 minutes".
function fmtDuration(totalSeconds: number) {
  const total = Math.max(0, Math.floor(totalSeconds));
  const part = (n: number, unit: string) => n + ' ' + unit + (n === 1 ? '' : 's');
  if (total < 60) return part(total, 'second');
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (minutes < 60) return seconds ? part(minutes, 'minute') + ' ' + part(seconds, 'second') : part(minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  const head = part(hours, 'hour');
  if (!restMinutes && !seconds) return head;
  if (!restMinutes) return head + ' ' + part(seconds, 'second');
  if (!seconds) return head + ' ' + part(restMinutes, 'minute');
  return head + ' ' + part(restMinutes, 'minute') + ' ' + part(seconds, 'second');
}

/** the one reference in the cupboard: true outside the case, so it sits where the gauge is chosen */
function GaugeCard() {
  const rows: [number, string][] = [[14, '2.20'], [16, '1.70\u20131.78'], [18, '1.27\u20131.35'], [20, '1.04\u20131.12'], [22, '0.84\u20130.91'], [24, '0.66\u20130.74']];
  return (
    <div className="sim-gc">
      <b className="sim-gc-h">Cannula gauge colour code</b>
      <span className="sim-gc-sub">ISO 10555-5 colour, catheter outer diameter in mm</span>
      <table>
        <caption className="sim-gc-sr">Peripheral IV cannula gauge colour code with catheter outer diameter</caption>
        <tbody>
          {rows.map(([g, od]) => (
            <tr key={g}>
              <td className="sim-gc-sw">
                <span style={{ background: gaugeOf(g).hex }} aria-hidden="true" />
                <span className="sim-gc-sr">{gaugeOf(g).colour.toLowerCase()}</span>
              </td>
              <th scope="row">{g}G</th>
              <td className="sim-gc-od">OD {od} mm</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="sim-gc-note"><b>OD ranges:</b> BD Insyte Autoguard BC; B.Braun Introcan Safety. 14G is B.Braun's figure alone.
        <br /><b>Colours</b> are a screen rendering of the standard, not sampled from a manufacturer's ink. Match a device against the code, not against a screen.</p>
    </div>
  );
}

export function SimPage({ onLeave }: { onLeave?: () => void } = {}) {
  const [scenarioId, setScenarioId] = useState(SCENARIOS[0].id);
  const scenario = useMemo(() => scenarioById(scenarioId), [scenarioId]);
  const simRef = useRef<Engine | null>(null);
  /* the case's own trajectory, if it has one: what the patient does while nobody acts */
  const declineRef = useRef<Decline | null>(null);
  /* what the case's own process did, kept so the debrief can name it rather than show a flat line */
  const arrestedAtRef = useRef<number | null>(null);
  const givenRef = useRef(0);
  /* the deficit at the moment the rhythm went, not at the moment the debrief is opened: a
     learner who resuscitates after the arrest has still arrested on an open deficit */
  const arrestGivenRef = useRef(0);
  const arrestAdequacyRef = useRef(1);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const hookRef = useRef<SVGGElement | null>(null);
  const hubRef = useRef<SVGGElement | null>(null);
  const bagRef = useRef<SVGGElement | null>(null);
  const pumpRefA = useRef<HTMLDivElement | null>(null);
  const pumpRefB = useRef<HTMLDivElement | null>(null);
  const alarmRef = useRef<HTMLDivElement | null>(null);
  /* sound is built lazily: a browser will not let a page make noise before a gesture */
  const audioRef = useRef<SimAudio | null>(null);
  const [sound, setSound] = useState(false);
  /* interactive = one frame after the engine exists AND the bay photograph has decoded, so the
     overlay never lifts onto a half-painted bay */
  const [ready, setReady] = useState(false);

  const [snap, setSnap] = useState({ t: 0, v: null as any, alarms: [] as any[], verdict: { text: '', tone: 'warn' as any }, log: [] as any[], bag: 0, limits: { mapLo: 65, spo2Lo: 92, hrHi: 130, rrHi: 30 }, silenced: false, nibpRunning: false });
  /* the bay is a world of objects with places; the page only draws where they are */
  const worldRef = useRef<World | null>(null);
  if (!worldRef.current) worldRef.current = new World(() => simRef.current);
  const [places, setPlaces] = useState<Record<string, Place>>({ ...worldRef.current.places });
  const bagOn = places.crystalloid === 'patient';
  const lineOn = places.line === 'patient';
  const cannulaOn = places.cannula === 'patient';

  const put = (id: string, to: Place) => {
    const w = worldRef.current!;
    if (!w.move(id, to)) return false;
    setPlaces({ ...w.places });
    return true;
  };

  /* Each channel is its own instrument: its own drug, its own rate, its own running state.
     The panel reads the channel, never the drug, so a second drug cannot borrow a rate. */
  const [pumpUi, setPumpUi] = useState<Record<PumpChannel, { rate: number; running: boolean }>>({
    A: { rate: 0, running: false }, B: { rate: 0, running: false },
  });
  /* a rate changed inside the label's interval is a rule the learner can break, and the
     panel's job is to say why it matters before it happens, not to lock the control */
  const [hold, setHold] = useState<{ ch: PumpChannel; until: number } | null>(null);
  const setPump = (ch: PumpChannel, patch: Partial<{ rate: number; running: boolean }>) =>
    setPumpUi((p) => ({ ...p, [ch]: { ...p[ch], ...patch } }));
  const drugIn = (ch: PumpChannel) => loadedDrug(worldRef.current!, ch);
  /* the ventilator panel's own copy of its settings; the engine is the source of truth for
     what they do, this only holds what the nurse has set */
  const [vent, setVentUi] = useState({ on: false, mode: 'VC' as 'VC' | 'PS', fio2: 0.4, peep: 5, vt: 450, rate: 16, circuit: true });
  /* the defibrillator's own settings: energy chosen, charge held, hands on the chest */
  const [defib, setDefibUi] = useState({ joules: 150, charged: false, cpr: false });
  const setVent = (patch: Partial<typeof vent>) => {
    setVentUi((v) => ({ ...v, ...patch }));
    simRef.current?.setVent(patch);
  };
  const [cat, setCat] = useState(STOCKED[0].id);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [guide, setGuide] = useState(false);
  const [gcSheet, setGcSheet] = useState(false);
  const [gauge, setGauge] = useState(20);
  const [prebrief, setPrebrief] = useState(true);
  /* every atropine push, so the debrief can name what the learner did with it */
  const atropineRef = useRef<{ t: number; dose: number; hr: number; map: number }[]>([]);
  /* The bay photograph is the gate. The Begin card paints before the photo arrives, so a
     gate on mount or on the card would put the overlay over an empty bay; decode() resolves
     when the pixels are ready to paint, which is the only signal that means what is needed. */
  const [photoReady, setPhotoReady] = useState(false);
  /* Whether the reading is on screen is not a question about the element's box alone: the
     drawer opens over the monitor, and an element covered by an opaque panel intersects the
     viewport exactly as much as one in plain sight. So the test is the one a student makes -
     is the monitor the thing at that point on the glass - and it runs on scroll, on resize and
     on a slow poll, because the drawer opens on a state change with no scroll event. */
  useEffect(() => {
    const check = () => {
      const mon = document.querySelector('.sim-mon');
      if (!mon) { setMonOut(false); return; }
      const r = mon.getBoundingClientRect();
      const off = r.bottom <= 8 || r.top >= window.innerHeight - 8;
      const x = Math.min(Math.max(r.left + r.width / 2, 1), window.innerWidth - 1);
      const y = Math.min(Math.max(r.top + r.height / 2, 1), window.innerHeight - 1);
      const at = document.elementFromPoint(x, y);
      const covered = !at || !(at === mon || mon.contains(at));
      setMonOut(off || covered);
    };
    check();
    const id = window.setInterval(check, 300);
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    return () => { window.clearInterval(id); window.removeEventListener('scroll', check); window.removeEventListener('resize', check); };
  }, [prebrief]);

  useEffect(() => {
    let live = true;
    const img = new Image();
    const done = () => { if (live) setPhotoReady(true); };
    img.onload = done;
    img.onerror = done;
    img.src = bayPhoto;
    if (img.decode) img.decode().then(done).catch(() => {});
    return () => { live = false; };
  }, []);
  const [debrief, setDebrief] = useState(false);
  /* How the run ended. A scenario that never ends is a room you can leave by the door
     whenever you like; these two are the only exits that mean anything clinically. */
  const [outcome, setOutcome] = useState<null | { kind: 'lost' | 'stabilised'; at: number; why?: 'rhythm' | 'circulation' }>(null);
  const outcomeRef = useRef<null | { kind: 'lost' | 'stabilised'; at: number; why?: 'rhythm' | 'circulation' }>(null);
  const stableForRef = useRef(0);
  /* a run counter: bumping it re-runs the cold-start effect below, which is the same path a
     first load takes. A restart that resets some state by hand and forgets the rest is worse
     than no restart, so the reset reuses the one path already known to produce a fresh case. */
  const [run, setRun] = useState(0);
  /* The teaching point is watching a number move while you do something, and at 360 the dock
     and the monitor are never on screen together. This pins the same three values, and the
     count of live alarms as a number only - a second set of chips would be a second alarm row
     to reconcile, and one of them would eventually disagree. */
  const [monOut, setMonOut] = useState(false);
  /* the bedside: what a nurse can find by looking, opened by touching the patient rather than
     announced as a step. Nothing in the run requires it; everything in the run is easier with it. */
  const [exam, setExam] = useState(false);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const [overZone, setOverZone] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  /* A refusal that only exists for 2.6 s is a refusal a learner can miss. The toast still
     marks the moment of the tap; this holds the blocking reason until the condition that
     caused it is gone, so a student who taps and then looks at the monitor still finds out
     why nothing happened. */
  /* Restart in place. The clock, the engine, the channels, the decline and the outcome are all
     rebuilt by the cold-start effect; what is left is the bedside furniture the student moved
     while playing: the vent, the defibrillator, a drawer hold, the bedside panel, the escalation
     call, the gauge, the selection and the atropine history. The cupboard stays as they left it,
     because that is where their drugs are. The speed goes back to 1x: a restart is a fresh
   run, and the clock, the button and this comment have to agree on that. */
  const restartRun = () => {
    setDebrief(false);
    setHold(null);
    setExam(false);
    setDefibUi({ joules: 150, charged: false, cpr: false });
    setVentUi({ on: false, mode: 'VC', fio2: 0.4, peep: 5, vt: 450, rate: 16, circuit: true });
    setCall({ open: false, stage: 'ask', picked: null, done: false, line: '', asks: 0 });
    setGauge(20);
    setSel(null);
    setBlocker(null);
    setFlashVital(null);
    atropineRef.current = [];
    setSpeed(1);
    setRun((n) => n + 1);
  };
  const [blocker, setBlocker] = useState<{ key: string; text: string } | null>(null);
  const refuse = (key: string, m: string) => { say(m); setBlocker({ key, text: m }); };
  const [speed, setSpeed] = useState(1);
  /* the engine is rebuilt on a restart or a scenario change, so the speed has to be handed
     to the new instance as well as pushed when the student presses a button */
  const speedRef = useRef(speed); speedRef.current = speed;
  /* the alarm limits are two 44 px steppers each; inline in the strip they were 18 px, so they
     live behind one 44 px control instead of being aimed at */
  const [limOpen, setLimOpen] = useState(false);
  /* when a rate changes, the number it moves is the thing the eye should land on: a learner
     who watches for ten seconds and sees nothing concludes the drug did nothing */
  const [flashVital, setFlashVital] = useState<string | null>(null);
  const flashTimer = useRef<number | null>(null);
  /* the sound reads the same state the screen does, and a ref keeps the animation loop from
     closing over a stale copy of it */
  const liveRef = useRef<{ pumpUi: any; vent: any }>({ pumpUi: null, vent: null });
  const flashOn = (k: string) => {
    setFlashVital(k);
    if (flashTimer.current) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlashVital(null), 2600);
  };
  /* the tab row scrolls: a fade on a side means there is more that way, and the active tab is
     never left half off the edge */
  const catRow = useRef<HTMLDivElement | null>(null);
  const [catFade, setCatFade] = useState('');
  const catFadeNow = () => {
    const el = catRow.current;
    if (!el) return;
    const atStart = el.scrollLeft < 4;
    const atEnd = el.scrollLeft + el.clientWidth > el.scrollWidth - 4;
    setCatFade(atStart ? (atEnd ? '' : 'end') : atEnd ? 'start' : 'both');
  };
  // on a phone the cupboard is a drawer that comes up inside the bay, so the site's own
  // bottom bar is never between the patient and the drugs
  const [cabOpen, setCabOpen] = useState(false);
  const [call, setCall] = useState<any>({ open: false, stage: 'ask', picked: null, done: false, line: '', asks: 0 });
  const drawFns = useRef<((v: any, dt: number) => void)[]>([]);
  const register = useCallback((fn: (v: any, dt: number) => void) => {
    drawFns.current.push(fn);
    return () => { drawFns.current = drawFns.current.filter((f) => f !== fn); };
  }, []);

  // the drawer's numbers are the monitor's numbers, not a copy of the snapshot: they are
  // written by the same per-frame callback that paints the monitor, so the two can never
  // show different values for the same patient in the same frame
  const vitalEls = useRef<Record<string, HTMLElement | null>>({});
  const stripEls = useRef<Record<string, HTMLElement | null>>({});
  useEffect(() => {
    let alive = true;
    const done = () => { if (alive) setReady(true); };
    const raf = requestAnimationFrame(() => {
      const img = document.querySelector('.sim-bay-photo') as HTMLImageElement | null;
      if (img && !img.complete) {
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
      } else done();
    });
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, []);

  /* Every repeated number is copied from the monitor's own cell rather than recomputed, so a
     copy cannot drift from the original by a rounding step: measured, the strip read MAP 55
     while the monitor read 54, which is two numbers on one screen disagreeing. */
  useEffect(() => register((v: any) => {
    const mon = document.querySelector('.sim-mon');
    const monText = (lbl: string) => {
      if (!mon) return '';
      const s = [...mon.querySelectorAll('span')].find((x) => (x.textContent || '').trim().endsWith(lbl) && x.querySelector('b'));
      return (s?.querySelector('b')?.textContent || '').trim();
    };
    const put = (k: string, n: number, lbl: string) => {
      const txt = monText(lbl) || String(Math.round(n));
      for (const bag of [vitalEls.current, stripEls.current]) {
        const el = bag[k];
        if (el && el.textContent !== txt) el.textContent = txt;
      }
    };
    put('hr', v.hr, 'HR'); put('spo2', v.spo2, 'SpO₂'); put('map', v.map, 'MAP'); put('rr', v.rr, 'RR');
  }), [register]);

  // a new patient every time the scenario changes
  useEffect(() => {
    simRef.current = new Engine(scenario);
    /* The engine starts at 1x. Without this the button keeps whatever it was highlighting
       while the new instance runs at 1x, so the control lies and pressing the highlighted
       button changes nothing. */
    simRef.current.speed = speedRef.current;
    /* The four alarms this patient arrives with are written to the log on the first frame.
       Evaluating them here means the count and the log agree from the first paint instead of
       reading "0 alarms" over a log that already lists four. */
    simRef.current.syncAlarms();
    declineRef.current = scenario.decline === 'sepsis' ? septicDecline(scenario.weightKg) : null;
    arrestedAtRef.current = null;
    outcomeRef.current = null; setOutcome(null); stableForRef.current = 0;
    givenRef.current = 0;
    arrestGivenRef.current = 0;
    arrestAdequacyRef.current = 1;
    worldRef.current!.clear();
    setPlaces({ ...worldRef.current!.places });
    setPumpUi({ A: { rate: 0, running: false }, B: { rate: 0, running: false } });
    setSnap({ t: 0, v: simRef.current.v, alarms: simRef.current.alarms.slice(), verdict: simRef.current.verdict(), log: simRef.current.log.slice(), bag: simRef.current.bagMl, limits: simRef.current.limits, silenced: simRef.current.silenced, nibpRunning: simRef.current.nibpRunning });
  }, [scenario, run]);

  useEffect(() => { if (simRef.current) simRef.current.speed = speed; }, [speed]);
  useEffect(() => {
    const el = catRow.current;
    const on = el?.querySelector('button.on') as HTMLElement | null;
    if (el && on) {
      const r = on.getBoundingClientRect(), c = el.getBoundingClientRect();
      if (r.left < c.left + 4 || r.right > c.right - 4) on.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    }
    catFadeNow();
  }, [cat, q, cabOpen]);

  useEffect(() => {
    let raf = 0, last = performance.now(), acc = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const s = simRef.current;
      if (s && !prebrief && !debrief) {
        s.step(dt);
        /* the engine advanced its own clock; the decline follows it exactly, at 1x and at 4x */
        if (declineRef.current) declineRef.current.step(s);
        givenRef.current = s.fluidMl;
        if (s.v.rhythm === 'vf' && arrestedAtRef.current === null) {
          arrestedAtRef.current = s.t;
          arrestGivenRef.current = s.fluidMl;
          arrestAdequacyRef.current = declineRef.current ? declineRef.current.adequacy(s) : 1;
        }
        /* the two endings. Lost: two minutes in VF without a rhythm restored. Stabilised:
           pressure, oxygen and lactate all at target and held there for ninety seconds. */
        if (!outcomeRef.current) {
          const tg = scenario.targets;
          if (s.v.rhythm === 'vf' && s.st.arrest > 120) {
            outcomeRef.current = { kind: 'lost', at: s.t, why: 'rhythm' };
            setOutcome(outcomeRef.current); setDebrief(true);
          } else if (s.circulatoryDeathAt !== null) {
            /* the other way to be lost: an organised rhythm and no circulation to go with it */
            outcomeRef.current = { kind: 'lost', at: s.circulatoryDeathAt, why: 'circulation' };
            setOutcome(outcomeRef.current); setDebrief(true);
          /* Judged on the numbers the monitor shows, not the raw ones behind them. The oximeter
             carries noise and a 20 s lag, so its raw value sits either side of 92 while the
             screen reads 92 - measured at a steady 91.8 to 92.5 with a quarter of the samples
             under the target. A student who holds 92 on the screen could never hold the ending
             for ninety seconds, and the thing deciding the outcome was the noise, not the
             patient. Rounded to what is displayed, the target means what it says. */
          } else if (s.v.rhythm !== 'vf' && Math.round(s.v.map) >= tg.map && Math.round(s.v.spo2) >= tg.spo2
                     && Number(s.st.lactate.toFixed(1)) <= 2.4) {
            stableForRef.current += dt;
            if (stableForRef.current >= 90) {
              outcomeRef.current = { kind: 'stabilised', at: s.t };
              setOutcome(outcomeRef.current); setDebrief(true);
            }
          } else stableForRef.current = 0;
        }
        for (const f of drawFns.current) f(s.v, dt);
        const au = audioRef.current;
        if (au && au.enabled) {
          /* danger is the priority that is not ignorable; warn is advisory */
          const live = liveRef.current;
          const anyPump = (['A', 'B'] as const).map((k) => live.pumpUi?.[k]).filter(Boolean);
          au.update({
            spo2: s.v.spo2,
            hr: s.v.hr,
            rr: s.v.rr,
            silenced: s.silenced,
            alarms: s.alarms.map((a: any) => ({ tone: a.tone === 'danger' ? 'high' : 'advisory' })),
            pump: {
              running: anyPump.some((p: any) => p.running),
              rate: anyPump.filter((p: any) => p.running).reduce((a: number, p: any) => a + p.rate, 0),
            },
            vent: { on: !!live.vent?.on },
          });
          au.tick(now);
        }
        const st = stageRef.current;
        if (st) {
          const breath = chestMotion(s.t, s.v.rr);
          st.style.setProperty('--breath', breath.toFixed(3));
          st.style.setProperty('--perf', String(Math.min(1.2, s.v.cutaneous)));
          st.style.setProperty('--glow', (0.75 + 0.25 * Math.sin(s.t * 2.1)).toFixed(3));
        }
        acc += dt;
        if (acc > 0.25) {
          acc = 0;
          setSnap({ t: s.t, v: s.v, alarms: s.alarms, verdict: s.verdict(), log: s.log.slice(-8), bag: s.bagMl, limits: s.limits, silenced: s.silenced, nibpRunning: s.nibpRunning });
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [prebrief, debrief]);

  /* what this patient will accept for the thing in the nurse's hand */
  const dragTargets = useMemo(() => {
    if (!drag) return [] as { key: string; label: string; sub: string }[];
    const it = ITEMS.find((i) => i.id === drag.id);
    if (!it) return [];
    if (it.id === 'cannula') return [{ key: 'hand', label: 'Back of the hand', sub: 'Site the cannula' }];
    if (it.kind === 'fluid') return [{ key: 'hook', label: 'IV hook', sub: 'Hang the bag' }];
    if (it.drugId) {
      return (['A', 'B'] as PumpChannel[]).map((ch) => {
        const occ = drugIn(ch);
        const d = occ ? DRUGS.find((x) => x.id === occ) : null;
        return { key: 'pump' + ch, label: 'Channel ' + ch, sub: d ? d.name + ' · in use' : 'Load the drug' };
      });
    }
    return [];
  }, [drag]);

  const say = (m: string) => { setToast(m); window.setTimeout(() => setToast((t) => (t === m ? null : t)), 2600); };

  /* the one control that starts sound. It has to be a real gesture, so it is a
     button and not something that starts on its own. */
  const toggleSound = async () => {
    if (!audioRef.current) audioRef.current = new SimAudio();
    const a = audioRef.current;
    if (a.enabled) { a.disable(); setSound(false); say('Sound off.'); return; }
    const ok = await a.enable();
    setSound(ok);
    say(ok ? 'Sound on: the pulse tone follows saturation, and the alarms sound above it.' : 'This browser would not start sound.');
  };

  // ---- drag from the shelf into the bay --------------------------------
  const startDrag = (e: React.PointerEvent, id: string) => {
    const item = ITEMS.find((i) => i.id === id)!;
    setSel(id);
    /* the cannula is a device you can site; the rest of the devices are already in
       use, and saying so is better than letting a drag start that can never land */
    if (item.kind === 'device' && item.id !== 'cannula') { say('That one is already in use on this patient.'); return; }
    try { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); } catch { /* a synthetic pointer has no capture to take */ }
    /* bring the bay back into view so the nurse can see the hand she is aiming at, and
       so the drop sheet at the bottom does not have to cover it */
    stageRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    setDrag({ id, x: e.clientX, y: e.clientY });
  };

  /* which named drop zone is under the pointer, if any */
  const zoneAt = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    return el?.closest?.('[data-drop]')?.getAttribute('data-drop') || null;
  };

  const moveDrag = (e: React.PointerEvent) => {
    if (!drag) return;
    setDrag((d) => (d ? { ...d, x: e.clientX, y: e.clientY } : d));
    const z = zoneAt(e.clientX, e.clientY);
    if (z !== overZone) setOverZone(z);
  };

  const over = (ref: React.RefObject<any>, x: number, y: number, pad = 54) => {
    const el = ref.current as any;
    if (!el) return false;
    const r = (el.getBoundingClientRect ? el.getBoundingClientRect() : el.getBBox?.()) || null;
    if (!r) return false;
    return x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad;
  };

  /* where this item can go, and nowhere else: a wrong destination that is visible is a
     question, a wrong destination that is absent is a design */
  const destsFor = (it: any): { key: string; label: string }[] => {
    /* a bag is not a drug: the fluid items carry a drugId too, and asking that question first
       offered "Channel A" for a litre of crystalloid, which is not a thing a pump channel takes */
    if (it.id === 'cannula') return [{ key: 'hand', label: 'Site in the back of the hand' }];
    if (it.kind === 'fluid') return [{ key: 'hook', label: 'Hang it on the hook' }];
    if (it.drugId && byId(it.drugId)?.bolus) return [{ key: 'push', label: 'IV push' }];
    if (it.drugId) return [{ key: 'pumpA', label: 'Channel A' }, { key: 'pumpB', label: 'Channel B' }];
    return [];
  };
  const verbFor = (it: any): string => (it.drugId ? 'Give' : it.id === 'cannula' ? 'Site' : it.kind === 'fluid' ? 'Hang' : 'Use');

  /* which number a drug moves, read off its own effect table rather than assumed */
  const vitalFor = (id: string): string => {
    const d: any = DRUGS.find((x: any) => x.id === id) || {};
    const keys = Object.keys(d.effects || d.effect || {}).join(' ').toLowerCase();
    if (/spo2|fio2|oxygen|rr|resp/.test(keys)) return 'spo2';
    if (/(^|\s)(hr|chrono)/.test(keys) && !/svr|map|contract/.test(keys)) return 'hr';
    return 'map';
  };

  const endDrag = (e: React.PointerEvent) => {
    const d = drag;
    setDrag(null);
    setOverZone(null);
    if (!d) return;
    dropOn(d.id, zoneAt(e.clientX, e.clientY), e.clientX, e.clientY);
  };

  /* one place decides what a drop does, whether it landed on a named zone in the sheet
     or on the thing itself in the bay */
  const dropOn = (id: string, zone: string | null, x: number, y: number) => {
    const item = ITEMS.find((i) => i.id === id)!;
    const s = simRef.current;
    if (!s) return;
    if (item.drugId && byId(item.drugId)?.bolus) {
      if (!cannulaOn) { refuse('access', 'No access. Site a cannula before a push.'); return; }
      if (s.pushBolus(item.drugId, 0.5)) {
        say(item.name + ' 0.5 mg IV. Watch the rate, and watch the pressure behind it.');
        if (item.drugId === 'atropine') atropineRef.current.push({ t: s.t, dose: 0.5, hr: s.v?.hr ?? 0, map: s.v?.map ?? 0 });
      }
      return;
    }
    if (item.id === 'cannula') {
      if (zone === 'hand' || over(hubRef, x, y, 70)) {
        put('cannula', 'patient');
        setBlocker(null);
        s.logAct('Cannula sited in the back of the hand. Access is in.', 'access');
        say('Cannula sited in the back of the hand. Access is in.');
      } else refuse('access', 'Site the cannula in the back of the hand.');
      return;
    }
    if (item.id === 'givingset') {
      if (!cannulaOn) { refuse('access', 'No access. Site a cannula first.'); return; }
      say('The giving set comes with the bag: hang the bag and it runs down to the cannula.');
      return;
    }
    if (item.kind === 'fluid') {
      if (zone === 'hook' || over(hookRef, x, y, 90)) {
        if (!cannulaOn) { refuse('access', 'No access. Site a cannula before you hang the bag.'); return; }
        // placing the bag starts the infusion; the set follows it down
        if (!put('crystalloid', 'patient')) { refuse('access', 'No access. Site a cannula before you hang the bag.'); return; }
        window.setTimeout(() => { put('line', 'patient'); setBlocker(null); }, 700);
        say('Bag hung, pressure bag wide open: 500 mL in about two minutes through a 20 G. The giving set follows down to the cannula.');
      } else say('Hang the bag on the hook above the bed.');
      return;
    }
    if (item.drugId) {
      const ch: PumpChannel | null =
        zone === 'pumpA' ? 'A' : zone === 'pumpB' ? 'B'
        : over(pumpRefA, x, y, 90) ? 'A' : over(pumpRefB, x, y, 90) ? 'B' : null;
      if (!ch) { say('Drop it on a channel of the pump.'); return; }
      if (!cannulaOn) { refuse('access', 'No access. Site a cannula first.'); return; }
      if (!lineOn) { refuse('line', 'No line. Hang a bag so the giving set reaches the cannula.'); return; }
      const occupant = drugIn(ch);
      if (occupant) {
        const held = DRUGS.find((x) => x.id === occupant)!;
        say('Channel ' + ch + ' holds ' + held.name + '. Stop it and take it off before loading another drug.');
        return;
      }
      const drug = DRUGS.find((x) => x.id === item.drugId)!;
      if (!put(drug.id, pumpPlace(ch))) { say('Channel ' + ch + ' is in use. Nothing was replaced.'); return; }
      setPump(ch, { rate: (drug.start ?? drug.bolus!).lo, running: false });
      setBlocker(null);
      /* loading is the act the debrief names, so it is recorded when it happens, not when the
         pump is started: a student who loaded a drug onto a channel did load it */
      s.logAct(drug.name + ' on channel ' + ch + ', rate to set', 'drug');
      say(drug.name + ' on channel ' + ch + '. Set the rate, then start it.');
      return;
    }
  };

  const toggleRun = (ch: PumpChannel) => {
    const s = simRef.current;
    const drugId = drugIn(ch);
    if (!s || !drugId) return;
    if (pumpUi[ch].running) { s.stopPump(drugId); setPump(ch, { running: false }); }
    else { s.startPump(drugId, pumpUi[ch].rate); setPump(ch, { running: true }); flashOn(vitalFor(drugId)); }
  };

  /* off the pump means off: the infusion stops and the drug goes back to the cupboard, which
     is the action the refusal message tells the nurse to take. A message that names a step
     the interface does not offer is the same defect as a control that does nothing. */
  const unload = (ch: PumpChannel) => {
    const drugId = drugIn(ch);
    if (!drugId) return;
    const d = DRUGS.find((x) => x.id === drugId)!;
    put(drugId, 'cupboard');
    setPump(ch, { rate: 0, running: false });
    say(d.name + ' off channel ' + ch + '. The infusion stops with it.');
  };

  const applyRate = (ch: PumpChannel, next: number) => {
    const s = simRef.current;
    const drugId = drugIn(ch);
    if (!s || !drugId) return;
    setPump(ch, { rate: next });
    s.setRate(drugId, next);
    flashOn(vitalFor(drugId));
  };

  const nudge = (ch: PumpChannel, d: number) => {
    const s = simRef.current;
    const drugId = drugIn(ch);
    if (!s || !drugId) return;
    const drug = DRUGS.find((x) => x.id === drugId)!;
    const band = drug.pumpRange;
    if (!band) return;
    const next = Math.max(band[0], Math.min(band[1], +(pumpUi[ch].rate + d).toFixed(2)));
    const wait = s.adjustHold(drugId);
    if (wait > 0) { setHold({ ch, until: snap.t + wait }); return; }
    setHold(null);
    applyRate(ch, next);
  };

  const items = useMemo(() => {
    const list = q.trim() ? ITEMS.filter((i) => (i.name + ' ' + (i.generic || '') + ' ' + i.use).toLowerCase().includes(q.toLowerCase())) : itemsIn(STOCKED.find((c) => c.id === cat)!);
    return list;
  }, [q, cat]);

  const active = STOCKED.find((c) => c.id === cat)!;

  const selItem = sel ? ITEMS.find((i) => i.id === sel) : null;
  const selDrug = selItem?.drugId ? DRUGS.find((d) => d.id === selItem.drugId) : null;
  const loading = drag ? ITEMS.find((i) => i.id === drag.id) : null;

  const steps = scenario.guide;
  const done = {
    fluid: (simRef.current?.fluidMl || 0) >= 400,
    pressor: Object.values(simRef.current?.pumps || {}).some((p: any) => p.running),
    target: (snap.v?.map || 0) >= scenario.targets.map && (snap.v?.spo2 || 0) >= scenario.targets.spo2,
  };

  const pickOption = (o: CallOption) => {
    const sim: any = simRef.current;
    const stable = (snap.v?.map || 0) >= scenario.targets.map;
    if (o.carries) {
      const line = stable ? SUPERVISOR.alreadyStable : SUPERVISOR.accepts[0];
      setCall((c: any) => ({ ...c, stage: 'reply', picked: o.id, done: true, line }));
      sim?.log?.push({ t: sim.t, kind: 'note', text: `Called ${SUPERVISOR.name} and gave her the picture.` });
    } else {
      setCall((c: any) => ({
        ...c, stage: 'reply', picked: o.id, done: false,
        line: SUPERVISOR.asksBack[(c.asks || 0) % SUPERVISOR.asksBack.length],
        asks: (c.asks || 0) + 1,
      }));
      sim?.log?.push({ t: sim.t, kind: 'note', text: `Called ${SUPERVISOR.name}. She asked for the numbers.` });
    }
  };

  liveRef.current = { pumpUi, vent };

  return (
    <div className="sim-page" data-emph={flashVital || undefined} onPointerMove={moveDrag} onPointerUp={endDrag}>
      {!ready && <SimLoading />}
      {/* the site's bottom bar steps aside on this page, so the bay carries its own way out,
          and it is pinned: a way out must never depend on where the page is scrolled */}
      {onLeave && (
        <div className="sim-leave-bar">
          <button className="sim-leave" onClick={onLeave}>Leave the bay</button>
        </div>
      )}

      <div className="sim-head">
        <div className="sim-scn">
          <span className="sim-eyebrow">Simulated patient</span>
          <h1>{scenario.title}</h1>
        </div>
        <div className="sim-head-r">
          <button className={'sim-verdict ' + snap.verdict.tone}>{snap.verdict.text}</button>
          <button className={'sim-guidebtn' + (guide ? ' on' : '')} onClick={() => setGuide((g) => !g)} aria-expanded={guide}>
            Guide
          </button>
          <button className={'sim-callbtn' + (call.done ? ' done' : '')} onClick={() => setCall((c: any) => ({ ...c, open: true }))}>
            {SUPERVISOR.callLabel}
          </button>
          <button
            className={'sim-callbtn sim-soundbtn' + (sound ? ' on' : '')}
            onClick={toggleSound}
            aria-pressed={sound}
          >
            {sound ? 'Sound on' : 'Sound off'}
          </button>
          <div className="sim-speed" role="group" aria-label="Simulation speed">
            {[1, 2, 4].map((x) => (
              <button key={x} className={speed === x ? 'on' : ''} onClick={() => setSpeed(x)}>{x}×</button>
            ))}
          </div>
        </div>
      </div>

      {/* The alarms, where they can be seen. The log alone scrolls away, and an alarm that
          scrolls away is not an alarm; the reason under it is what the learner has to act on. */}
      {snap.alarms.length > 0 && (
        <div className="sim-alarms" role="status">
          <div className="sim-alarms-row">
            {snap.alarms.map((a: any, i: number) => (
              <span key={i} className={'sim-alarm ' + a.tone}>{a.text}</span>
            ))}
          </div>
          {(() => { const w = snap.alarms.find((a: any) => a.why); return w ? <p className="sim-alarm-why">{w.why}</p> : null; })()}
          {blocker && (
            <div className="sim-blocker" role="status" aria-live="polite">
              <b>{blocker.text}</b>
              <span>This stays here until it is sorted.</span>
            </div>
          )}
        </div>
      )}

      <div className="sim-room">
      <div className="sim-stage" ref={stageRef}>
        <Bay
          bagRef={bagRef}
          hookRef={hookRef}
          hubRef={hubRef}
          bagAttached={bagOn}
          lineAttached={lineOn}
          cannulaIn={cannulaOn}
          bagFill={bagOn ? Math.max(0, Math.min(1, (snap.bag || 0) / CRYSTALLOID.bagMl)) : 0}
          flowing={pumpUi.A.running || pumpUi.B.running || bagOn}
          onBagClick={() => {
            // taking the bag away undoes what placing it did, and the set comes with it
            put('crystalloid', 'room');
            put('line', 'room');
            say('Bag down, infusion stopped. The line comes with it.');
          }}
        />

        <Monitor register={register} alarmRef={alarmRef} />

        {/* the patient is the source of truth, so the patient is the control: this sits on the
            bed, not in the toolbar, and the run is winnable without ever touching it */}
        <button
          className={'sim-examine' + (exam ? ' on' : '')}
          onClick={() => setExam((v) => !v)}
          aria-expanded={exam}
          aria-label="Examine the patient"
        >
          Examine
        </button>
        {exam && (
          <div className="sim-exam" role="region" aria-label="Bedside findings">
            <div className="sim-exam-h"><b>At the bedside</b><button onClick={() => setExam(false)} aria-label="Close the bedside findings">&times;</button></div>
            {(['capRefill', 'mentation', 'mottling', 'urine', 'chest', 'skin'] as const).map((k) => {
              const f = simRef.current?.assess(k);
              return f ? (
                <div key={k} className="sim-exam-row">
                  <span>{f.label}</span>
                  <b>{f.value}</b>
                </div>
              ) : null;
            })}
            <p className="sim-exam-note">The monitor shows what is measured. This is what you can see.</p>
          </div>
        )}


        {call.open && (
          <div className="sim-call" role="region" aria-label={'Call ' + SUPERVISOR.name + ', ' + SUPERVISOR.role}>
            <div className="sim-call-h">
              <b>{SUPERVISOR.name}</b>
              <span>{SUPERVISOR.role}</span>
              <button onClick={() => setCall((c: any) => ({ ...c, open: false }))} aria-label="End call">&times;</button>
            </div>
            {call.stage === 'ask' ? (
              <>
                <p className="sim-call-say"><b>{SUPERVISOR.name}:</b> {SUPERVISOR.opening}</p>
                <p className="sim-call-you">You:</p>
                <div className="sim-call-opts">
                  {SUPERVISOR.options.map((o) => (
                    <button key={o.id} onClick={() => pickOption(o)}>{o.say}</button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <p className="sim-call-you"><b>You:</b> {SUPERVISOR.options.find((o) => o.id === call.picked)?.say}</p>
                <p className="sim-call-say"><b>{SUPERVISOR.name}:</b> {call.line}</p>
                {call.done ? (
                  <button className="sim-call-end" onClick={() => setCall((c: any) => ({ ...c, open: false }))}>End call</button>
                ) : (
                  <button className="sim-call-end" onClick={() => setCall((c: any) => ({ ...c, stage: 'ask' }))}>Say it again</button>
                )}
              </>
            )}
            <p className="sim-call-fic">{SUPERVISOR.fiction}</p>
          </div>
        )}

        {toast && <div className="sim-toast">{toast}</div>}

        {guide && (
          <div className="sim-guide" role="region" aria-label="Guide">
            <div className="sim-guide-h">
              <b>What good looks like</b>
              <button onClick={() => setGuide(false)} aria-label="Close guide">×</button>
            </div>
            <ol>
              {steps.map((s, i) => (
                <li key={i}>
                  <b>{s.step}</b>
                  <p>{s.why}</p>
                  {s.source && <cite>{s.source}</cite>}
                </li>
              ))}
            </ol>
            <p className="sim-guide-foot">
              The guide is a reference, not a checklist. Any drug that moves the right variable helps this patient,
              whichever one it is — and a drug that moves the wrong one will hurt them.
              The MAP alarm sounds when the pressure has been below 63 for eight seconds and clears at 65,
              the target. The pair is this simulation's setting, not a published monitoring standard.
            </p>
          </div>
        )}
      </div>

      <div className="sim-dock">
        {/* the values sit with the controls, in the flow, so they never cover the alarm row */}
        {monOut && !prebrief && !debrief && (
          <div className="sim-vstrip" role="status" aria-label="Live values">
            <span><b ref={(e) => { stripEls.current.map = e; }}>--</b> MAP</span>
            <span><b ref={(e) => { stripEls.current.hr = e; }}>--</b> HR</span>
            <span><b ref={(e) => { stripEls.current.spo2 = e; }}>--</b> SpO₂</span>
            <span className="sim-vstrip-alarms">{snap.alarms.length} alarm{snap.alarms.length === 1 ? '' : 's'}</span>
          </div>
        )}
        {(['A', 'B'] as PumpChannel[]).map((ch) => {
          const drugId = drugIn(ch);
          const d = drugId ? DRUGS.find((x) => x.id === drugId)! : null;
          const ui = pumpUi[ch];
          /* the armed drug, if the card the student tapped is one that runs on a pump */
          const armedDrug = sel ? (ITEMS.find((i) => i.id === sel && i.drugId) || null) : null;
          return (
            <div key={ch} className={'sim-pump' + (d ? ' loaded' : '') + (ui.running ? ' running' : '') + (armedDrug && !d ? ' target' : '')}
              onClick={() => {
                /* an armed drug plus a tap on the channel is the same action as dropping it
                   there: a student who taps the card and then the channel should not have to
                   discover that only the drag works */
                if (!armedDrug || d) return;
                dropOn(armedDrug.id, ch === 'A' ? 'pumpA' : 'pumpB', 0, 0);
                setSel(null);
              }}
              ref={(el) => { if (ch === 'A') pumpRefA.current = el; else pumpRefB.current = el; }}>
              <div className="sim-pump-top">
                <span className="sim-pump-ch">{ch}</span>
                <span className="sim-pump-name">{d ? d.name : 'Channel ' + ch}</span>
                <span className={'sim-pump-led' + (ui.running ? ' on' : '')} />
                {d && (
                  <button className="sim-pump-off" onClick={() => unload(ch)}
                    aria-label={'Take ' + d.name + ' off channel ' + ch}>×</button>
                )}
              </div>
              <div className="sim-pump-body">
                {d ? (
                  <>
                    <div className="sim-pump-rate">
                      <button onClick={() => nudge(ch, -d.pumpStep)} aria-label={'Decrease rate, channel ' + ch}>−</button>
                      <span>{ui.rate.toFixed(UNIT_DECIMALS[d.unit])}<i>{UNIT_LABEL[d.unit]}</i></span>
                      <button onClick={() => nudge(ch, d.pumpStep)} aria-label={'Increase rate, channel ' + ch}>+</button>
                    </div>
                    <button className={'sim-pump-go' + (ui.running ? ' stop' : '')} onClick={() => toggleRun(ch)}>{ui.running ? 'Stop' : 'Start'}</button>
                    {hold && hold.ch === ch && (
                      <div className="sim-pump-hold" role="status">
                        <p><b>{d.adjustMin ? d.adjustMin.minutes + ' minutes between adjustments.' : 'Hold.'}</b>{' '}
                          {Math.floor(Math.max(0, hold.until - snap.t) / 60)}:{String(Math.round(Math.max(0, hold.until - snap.t) % 60)).padStart(2, '0')} to go.
                          The effect site is still catching up.</p>
                        <div className="sim-pump-hold-b">
                          <button onClick={() => setHold(null)}>Wait</button>
                          <button onClick={() => { const band = d.pumpRange; if (!band) return; const nx = Math.max(band[0], Math.min(band[1], +(ui.rate + (d.pumpStep || 0.5)).toFixed(2))); applyRate(ch, nx); setHold(null); }}>Change anyway</button>
                        </div>
                      </div>
                    )}
                    {/* the dose on this panel carries the source the engine reads: same record,
                        so the panel cannot drift from what the model is doing */}
                    <a className="sim-pump-src" href={(d.start ?? d.bolus!).cite.src.url} target="_blank" rel="noreferrer"
                      title={(d.start ?? d.bolus!).cite.src.title}>{(d.start ?? d.bolus!).cite.src.org.split(' · ')[0]}
                      {((d.start ?? d.bolus!).cite.src.updated || '').match(/\d{4}/) ? ' · ' + ((d.start ?? d.bolus!).cite.src.updated || '').match(/\d{4}/)![0] : ''}</a>
                  </>
                ) : (
                  <p className="sim-pump-hint">{armedDrug ? 'Tap to load ' + armedDrug.name : 'Nothing infusing'}</p>
                )}
              </div>
            </div>
          );
        })}

        {/* The ventilator. Off, it says so and shows no controls: a control that cannot be
            reached is not a control. On, every setting here moves a number the model reads. */}
        <div className={'sim-vent' + (vent.on ? ' on' : '')}>
          <div className="sim-vent-top">
            <span className="sim-vent-name">Ventilator</span>
            {vent.on && <span className="sim-vent-press">peak {Math.round(snap.v?.peak || 0)} · plateau {Math.round(snap.v?.plateau || 0)}</span>}
            <button className={'sim-vent-go' + (vent.on ? ' stop' : '')} onClick={() => setVent({ on: !vent.on })}>
              {vent.on ? 'Stop ventilation' : 'Start ventilation'}
            </button>
          </div>
          {vent.on ? (
            <div className="sim-vent-body">
              <div className="sim-vent-row">
                <span>Mode</span>
                <div className="sim-vent-seg" role="group" aria-label="Ventilator mode">
                  <button className={vent.mode === 'VC' ? 'on' : ''} onClick={() => setVent({ mode: 'VC' })}>Volume control</button>
                  <button className={vent.mode === 'PS' ? 'on' : ''} onClick={() => setVent({ mode: 'PS' })}>Pressure support</button>
                </div>
              </div>
              <div className="sim-vent-row">
                <span>FiO₂</span>
                <div className="sim-vent-step">
                  <button onClick={() => setVent({ fio2: Math.max(0.21, +(vent.fio2 - 0.05).toFixed(2)) })} aria-label="Lower FiO2">−</button>
                  <b>{Math.round(vent.fio2 * 100)}<i>%</i></b>
                  <button onClick={() => setVent({ fio2: Math.min(1, +(vent.fio2 + 0.05).toFixed(2)) })} aria-label="Raise FiO2">+</button>
                </div>
              </div>
              <div className="sim-vent-row">
                <span>PEEP</span>
                <div className="sim-vent-step">
                  <button onClick={() => setVent({ peep: Math.max(5, vent.peep - 1) })} aria-label="Lower PEEP">−</button>
                  <b>{vent.peep}<i>cmH₂O</i></b>
                  <button onClick={() => setVent({ peep: Math.min(24, vent.peep + 1) })} aria-label="Raise PEEP">+</button>
                </div>
              </div>
              {vent.mode === 'VC' && (
                <>
                  <div className="sim-vent-row">
                    <span>Tidal volume</span>
                    <div className="sim-vent-step">
                      <button onClick={() => setVent({ vt: Math.max(200, vent.vt - 10) })} aria-label="Lower tidal volume">−</button>
                      <b>{Math.round(vent.vt)}<i>mL</i></b>
                      <button onClick={() => setVent({ vt: Math.min(850, vent.vt + 10) })} aria-label="Raise tidal volume">+</button>
                    </div>
                  </div>
                  {/* the number a nurse titrates to: mL per kg of predicted body weight */}
                  <p className="sim-vent-pbw">{(vent.vt / (simRef.current?.pbwKg || 70)).toFixed(1)} mL/kg predicted body weight</p>
                  <div className="sim-vent-row">
                    <span>Rate</span>
                    <div className="sim-vent-step">
                      <button onClick={() => setVent({ rate: Math.max(6, vent.rate - 1) })} aria-label="Lower rate">−</button>
                      <b>{vent.rate}<i>/min</i></b>
                      <button onClick={() => setVent({ rate: Math.min(40, vent.rate + 1) })} aria-label="Raise rate">+</button>
                    </div>
                  </div>
                </>
              )}
              {/* the circuit is a thing the learner can take apart, so the low-pressure
                  alarm has a cause rather than a script */}
              <div className="sim-vent-row">
                <span>Circuit</span>
                <button
                  className={'sim-vent-circuit' + (vent.circuit ? '' : ' off')}
                  onClick={() => setVent({ circuit: !vent.circuit })}
                >
                  {vent.circuit ? 'Disconnect at the patient end' : 'Reconnect'}
                </button>
              </div>
              {/* the airway branch needs a hand action, not a script: what collects in the
                  tube is cleared by suctioning it */}
              <div className="sim-vent-row">
                <span>Airway</span>
                <button className="sim-vent-circuit sim-vent-suction" onClick={() => simRef.current?.suction()}>Suction the tube</button>
              </div>
              <p className="sim-vent-note">
                PEEP buys oxygenation and costs preload: raise it and the saturation climbs
                while the pressure falls. The drier the patient, the more it costs.
              </p>
              <p className="sim-vent-note">
                {vent.mode === 'VC'
                  ? 'Volume control: the set rate and volume take over the patient\'s own breathing. Plateau is measured with a half-second pause.'
                  : 'Pressure support: the patient triggers every breath and sets the volume; the rate here is the backup.'}
              </p>
            </div>
          ) : (
            <p className="sim-vent-hint">Off — the patient is on a mask. Start it to set a mode, an FiO₂, PEEP and a volume.</p>
          )}
        </div>

        {/* The defibrillator. It is not on the shelf in a stable patient: it appears when the
            rhythm fibrillates, and everything on it does the thing it says. */}
        {(snap.v?.rhythm === 'vf' || defib.cpr) && (
          <div className="sim-vent on sim-defib">
            <div className="sim-vent-top">
              <span className="sim-vent-name">Defibrillator</span>
              <span className="sim-vent-press">{snap.v?.rhythm === 'vf' ? 'VF · no pulse' : 'organised rhythm'}</span>
            </div>
            <div className="sim-vent-body">
              <div className="sim-vent-row">
                <span>Energy</span>
                <div className="sim-vent-step">
                  <button onClick={() => setDefibUi((d) => ({ ...d, joules: Math.max(150, d.joules - 50), charged: false }))} aria-label="Lower energy">−</button>
                  <b>{defib.joules}<i>J</i></b>
                  <button onClick={() => setDefibUi((d) => ({ ...d, joules: Math.min(360, d.joules + 50), charged: false }))} aria-label="Raise energy">+</button>
                </div>
              </div>
              <div className="sim-vent-row">
                <span>Compressions</span>
                <button
                  className={'sim-vent-circuit' + (defib.cpr ? '' : ' off')}
                  onClick={() => { const on = !defib.cpr; setDefibUi((d) => ({ ...d, cpr: on })); simRef.current?.compress(on); }}
                >
                  {defib.cpr ? 'Running — 100 to 120 a minute' : 'Start compressions'}
                </button>
              </div>
              <div className="sim-vent-row">
                <span>Adrenaline</span>
                <button className="sim-vent-circuit" onClick={() => simRef.current?.pushAdrenaline()}>1 mg IV</button>
              </div>
              <div className="sim-vent-row">
                <span>Amiodarone</span>
                <button className="sim-vent-circuit" onClick={() => simRef.current?.pushAmiodarone()}>300 mg IV</button>
              </div>
              <div className="sim-vent-row">
                <span>Charge</span>
                <button
                  className={'sim-vent-circuit' + (defib.charged ? '' : ' off')}
                  onClick={() => setDefibUi((d) => ({ ...d, charged: !d.charged }))}
                >
                  {defib.charged ? 'Charged — stand clear' : 'Charge'}
                </button>
              </div>
              <div className="sim-vent-row">
                <span>Deliver</span>
                <button
                  className="sim-vent-go"
                  disabled={!defib.charged || snap.v?.rhythm !== 'vf'}
                  onClick={() => { simRef.current?.shock(defib.joules); setDefibUi((d) => ({ ...d, charged: false })); }}
                >Shock</button>
              </div>
              <p className="sim-vent-note">
                One shock of at least 150 J, then two minutes of compressions before the next.
                Adrenaline 1 mg after the third shock and every 3 to 5 minutes after that;
                amiodarone 300 mg after the third. Press them early and they say why not.
              </p>
            </div>
          </div>
        )}

        <div className="sim-monctl" role="group" aria-label="Monitor controls">
          <button
            className={'mc' + (snap.silenced ? ' on' : '')}
            onClick={() => { simRef.current?.silenceAlarms(120); }}
            aria-pressed={snap.silenced}
          >
            {snap.silenced ? 'Silenced' : 'Silence'}
          </button>
          <button
            className={'mc' + (snap.nibpRunning ? ' on' : '')}
            onClick={() => { simRef.current?.startNibp(); }}
          >
            {snap.nibpRunning ? 'Measuring…' : 'NIBP'}
          </button>
          <button
            className={'mc' + (limOpen ? ' on' : '')}
            onClick={() => setLimOpen((v) => !v)}
            aria-expanded={limOpen}
            aria-controls="sim-limits"
          >
            Limits
          </button>


          {limOpen && (
            <div className="sim-limits" id="sim-limits">
              <div className="sim-lim-row">
                <span>MAP ≥ {snap.limits.mapLo}</span>
                <button onClick={() => simRef.current?.setLimit('mapLo', snap.limits.mapLo - 5)} aria-label="Lower the MAP limit">−</button>
                <button onClick={() => simRef.current?.setLimit('mapLo', snap.limits.mapLo + 5)} aria-label="Raise the MAP limit">+</button>
              </div>
              <div className="sim-lim-row">
                <span>SpO₂ ≥ {snap.limits.spo2Lo}</span>
                <button onClick={() => simRef.current?.setLimit('spo2Lo', Math.max(70, snap.limits.spo2Lo - 1))} aria-label="Lower the SpO₂ limit">−</button>
                <button onClick={() => simRef.current?.setLimit('spo2Lo', Math.min(100, snap.limits.spo2Lo + 1))} aria-label="Raise the SpO₂ limit">+</button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="sim-log" role="log" aria-label="Run log">
        <span className="sim-log-h">Run log</span>
        {snap.log.slice(-6).map((l: any, i) => (
          <span key={i} className={'l ' + l.kind}>
            <b>{Math.floor(l.t / 60)}:{String(Math.floor(l.t % 60)).padStart(2, '0')}</b>
            <span>{l.text}</span>
          </span>
        ))}
      </div>

      <div className={'sim-shelf' + (cabOpen ? ' open' : '')}>
        <button className="sim-cabtab" onClick={() => setCabOpen((v) => !v)} aria-expanded={cabOpen}>
          <b>The cupboard</b><i>{cabOpen ? 'Close' : 'Open'}</i>
        </button>
        {/* with the drawer over the bay the monitor is behind it, so the numbers travel with
            the drawer and stay live: the same values, not a copy of a snapshot */}
        <div className="sim-cab-vitals" aria-label="Live monitor values">
          {/* the same order as the strip in the dock, MAP first: a student glancing between the
              two should re-read the number, not re-find it */}
          <span><b ref={(e) => { vitalEls.current.map = e; }}>--</b>MAP</span>
          <span><b ref={(e) => { vitalEls.current.hr = e; }}>--</b>HR</span>
          <span><b ref={(e) => { vitalEls.current.spo2 = e; }}>--</b>SpO₂</span>
          <span><b ref={(e) => { vitalEls.current.rr = e; }}>--</b>RR</span>
        </div>
        <div className="sim-shelf-h">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search everything" aria-label="Search the cupboard" />
        </div>
        <div className="sim-cats-wrap" data-fade={catFade}>
        <div className="sim-cats" role="tablist" ref={catRow} onScroll={catFadeNow}>
          {STOCKED.map((c) => (
            <button key={c.id} role="tab" aria-selected={cat === c.id && !q} className={cat === c.id && !q ? 'on' : ''} onClick={() => { setCat(c.id); setQ(''); }}>
              {c.name}<i>{itemsIn(c).length || '0'}</i>
            </button>
          ))}
        </div>
        </div>
        <div className="sim-items">
          {items.map((it) => {
            const cls = classById(it.classId);
            return (
              <div key={it.id} className="sim-cell">
              <button className={'sim-item' + (sel === it.id ? ' on' : '')}
                onClick={() => setSel(sel === it.id ? null : it.id)}>
                {/* the grip is the drag handle: a thumb on it is a drag, a thumb on the
                    card is a scroll, and the browser is told which before it decides */}
                <span className="sim-grip" aria-hidden="true" onPointerDown={(e) => startDrag(e, it.id)} />
                <span className={'sim-vial form-' + it.form.replace(/\s/g, '-')} style={{ ['--cls' as any]: cls.fill, ['--ink' as any]: cls.ink }}>
                  {!hasArt(it.form) && <i className={'band' + (cls.stripes ? ' stripes' : '') + (cls.reversedBar ? ' rev' : '')} />}
                  <ItemArt form={it.form} fill={cls.name === 'No class colour' ? null : cls.fill} ink={cls.ink} stripes={cls.stripes} rev={cls.reversedBar} ml={mlOf(it.strength)} />
                </span>
                <span className="sim-item-t">
                  <b>{it.name}</b>
                  <i>{it.strength}</i>
                </span>
                <span className="sim-item-cls" style={{ background: cls.fill, color: cls.ink }}>{cls.name}</span>
              </button>
              <div className="sim-cell-foot">
                <button
                  className="sim-give"
                  aria-expanded={sel === it.id}
                  onClick={(e) => {
                    const cell = (e.currentTarget as HTMLElement).closest('.sim-cell');
                    setSel(sel === it.id ? null : it.id);
                    /* the destinations open under the card, so bring them into the drawer's
                       own viewport: an option below the fold is an option that is not there */
                    /* twice: the first pass runs while the drawer is still short, and the last
                       cell in a bay (adrenaline) lands below the fold because the scroll height
                       has not grown yet. The second pass runs after it has. */
                    const bring = () => {
                      const d = (cell?.querySelector('.sim-dests') as HTMLElement | null) || (cell as HTMLElement | null);
                      if (!d) return;
                      /* scroll the drawer by the number of pixels the row is short, rather than
                         asking the browser for the nearest edge: scrollIntoView leaves the last
                         cell in a bay below the fold, which is where adrenaline lives */
                      let box: HTMLElement | null = d.parentElement;
                      while (box && box !== document.body) {
                        const o = getComputedStyle(box).overflowY;
                        if (o === 'auto' || o === 'scroll') break;
                        box = box.parentElement;
                      }
                      if (!box || box === document.body) { d.scrollIntoView({ block: 'nearest' }); return; }
                      const dr = d.getBoundingClientRect(), br = box.getBoundingClientRect();
                      if (dr.bottom > br.bottom - 8) box.scrollTop += dr.bottom - br.bottom + 12;
                      else if (dr.top < br.top + 8) box.scrollTop -= br.top - dr.top + 12;
                      /* the drawer's viewport is not the only one: at 360 the destination row
                         landed at 856-900 px in an 800 px window, so a student had to scroll the
                         page after tapping Site. An option below the fold is an option that is
                         not there, and "site first" was true in the DOM and absent in the room. */
                      const wr = d.getBoundingClientRect();
                      const vh = window.innerHeight;
                      if (wr.bottom > vh - 12) window.scrollBy(0, Math.min(wr.bottom - vh + 16, 240));
                      else if (wr.top < 8) window.scrollBy(0, wr.top - 12);
                    };
                    window.setTimeout(bring, 60);
                    window.setTimeout(bring, 220);
                  }}
                >
                  {verbFor(it)}
                </button>
                {sel === it.id && (
                  <div className="sim-dests">
                    {/* the reference opens as its own sheet: the table is 256 px tall and the
                        drawer's viewport is 162, so inline it pushed the destination off the
                        screen at the moment it was needed. It sits in the same row as the
                        destination so that the scroll which reveals one reveals the other. */}
                    {/* the site is the decision, so it is first; the gauge is the detail and
                        comes after it. Two independent testers stalled here when the site sat
                        fourth, behind two gauges and a colour-code sheet. */}
                    {destsFor(it).map((d) => (
                      <button key={d.key} className={'sim-dest' + (d.key === 'hand' ? ' sim-dest-primary' : '')} onClick={() => { dropOn(it.id, d.key, 0, 0); setSel(null); }}>
                        {d.label}
                      </button>
                    ))}
                    {it.id === 'cannula' && ([20, 22] as number[]).map((g) => (
                      <button
                        key={g}
                        className={'sim-dest sim-gauge' + (gauge === g ? ' on' : '')}
                        aria-pressed={gauge === g}
                        onClick={() => { setCannulaGauge(g); setGauge(g); }}
                      >{g} G</button>
                    ))}
                    {it.id === 'cannula' && (
                      <button className="sim-dest sim-gc-open" onClick={() => setGcSheet(true)}>Gauge colour code</button>
                    )}
                  </div>
                )}

              </div>
              </div>
            );
          })}
          {/* an empty shelf says what it will hold, and nothing else: a drawn empty bay reads as
              missing stock, and at this stock level the cupboard is mostly shelves */}
          {!q && items.length === 0 && (
            <p className="sim-empty">
              {active.planned && active.planned.length
                ? 'Not stocked yet: ' + active.planned.join(', ') + '.'
                : 'Nothing on this shelf yet.'}
            </p>
          )}
        </div>
        {/* the rest of the cupboard: closed doors under the open shelf, so it stands
            as a unit in the room instead of stopping in mid-air */}
        <div className="sim-cab-void" aria-hidden="true"><span /><span /></div>

      </div>
      </div>

      {/* The sheet goes on the body: an ancestor of this page carries a transform, and a
          fixed element inside a transformed box is positioned against that box, not the
          screen, which put it below the fold. */}
      {drag && typeof document !== 'undefined' && createPortal(
        <div className="sim-sheet" role="region" aria-label="Where it goes">
          <div className="sim-sheet-h">
            <b>{ITEMS.find((i) => i.id === drag.id)?.name}</b>
            <span>Where does it go?</span>
          </div>
          <div className="sim-sheet-z">
            {dragTargets.map((t) => (
              <div key={t.key} data-drop={t.key} className={'sim-zone' + (overZone === t.key ? ' over' : '')}>
                <b>{t.label}</b>
                <i>{t.sub}</i>
              </div>
            ))}
            {dragTargets.length === 0 && <p className="sim-zone-none">Nothing on this patient takes that.</p>}
          </div>
        </div>,
        document.body
      )}

      {selItem && (
        <div className="sim-card">
          <div className="sim-card-h">
            <span className={'sim-vial big form-' + selItem.form.replace(/\s/g, '-')} style={{ ['--cls' as any]: classById(selItem.classId).fill, ['--ink' as any]: classById(selItem.classId).ink }}>
              {!hasArt(selItem.form) && <i className={'band' + (classById(selItem.classId).stripes ? ' stripes' : '') + (classById(selItem.classId).reversedBar ? ' rev' : '')} />}
              <ItemArt form={selItem.form} fill={classById(selItem.classId).name === 'No class colour' ? null : classById(selItem.classId).fill} ink={classById(selItem.classId).ink} stripes={classById(selItem.classId).stripes} rev={classById(selItem.classId).reversedBar} ml={mlOf(selItem.strength)} />
            </span>
            <div>
              <b>{selItem.name}</b>
              <i>{selItem.generic} · {selItem.strength}</i>
              <span className="sim-card-cls" style={{ background: classById(selItem.classId).fill, color: classById(selItem.classId).ink }}>
                {classById(selItem.classId).colourName}
              </span>
            </div>
            <button onClick={() => setSel(null)} aria-label="Close">×</button>
          </div>
          {selDrug ? (
            <>
            {/* what the drug does, in one line, before the run: a learner who knows what to
                expect reads a flat pressure as pharmacology rather than as a broken sim */}
            <p className="sim-card-lead">{selDrug.why}</p>
            <dl className="sim-dl">
              <dt>Form</dt><dd>{selItem.form}</dd>
              {/* a push record has no start rate: its dose band lives in `bolus`, and the sheet
                  reads whichever the record actually carries rather than a field that would be
                  duplicated for the sake of a uniform shape */}
              <dt>{selDrug.bolus ? 'Dose' : 'Start'}</dt><dd>{(selDrug.bolus || selDrug.start!).lo}–{(selDrug.bolus || selDrug.start!).hi} {selDrug.unit}<cite>{(selDrug.bolus || selDrug.start!).cite.quote} <a href={(selDrug.bolus || selDrug.start!).cite.src.url} target="_blank" rel="noreferrer">{(selDrug.bolus || selDrug.start!).cite.src.org}</a></cite></dd>
              <dt>Onset</dt><dd>{selDrug.kinetics.onset}<cite>{selDrug.kinetics.cite.quote} <a href={selDrug.kinetics.cite.src.url} target="_blank" rel="noreferrer">{selDrug.kinetics.cite.src.org}</a></cite></dd>
              <dt>Steady state</dt><dd>{selDrug.kinetics.steadyState} · half-life {selDrug.kinetics.halfLife}</dd>
              <dt>Offset</dt><dd>{selDrug.kinetics.offset}</dd>
              <dt>Mechanism</dt><dd>{selDrug.mechanism.text}<cite>{selDrug.mechanism.cite.quote}</cite></dd>
              {selDrug.watch.map((w, i) => (<React.Fragment key={i}><dt>Watch</dt><dd>{w.text}<cite>{w.cite.quote}</cite></dd></React.Fragment>))}
              <dt>Appearance</dt><dd>{selItem.id === 'noradrenaline' ? 'Clear; the label says discard if pinkish or darker than slightly yellow.' : 'Not yet sourced — no appearance is shown until its label is in hand.'}</dd>
              <dt>Colour code</dt><dd>{classById(selItem.classId).colourName}<cite>{classById(selItem.classId).cite.quote} <a href={LABEL_STANDARD.url} target="_blank" rel="noreferrer">{LABEL_STANDARD.org}</a></cite></dd>
            </dl>
            </>
          ) : selItem.id === 'crystalloid' ? (
            <dl className="sim-dl">
              <dt>Dose</dt><dd>{CRYSTALLOID.dose.text}<cite>{CRYSTALLOID.dose.cite.quote} <a href={CRYSTALLOID.dose.cite.src.url} target="_blank" rel="noreferrer">{CRYSTALLOID.dose.cite.src.org}</a></cite></dd>
              <dt>Mechanism</dt><dd>{CRYSTALLOID.mechanism}</dd>
              <dt>Watch</dt><dd>{CRYSTALLOID.watch.text}<cite>{CRYSTALLOID.watch.cite.quote}</cite></dd>
            </dl>
          ) : (
            <p className="sim-card-p">{selItem.use}. Devices carry no class colour under the labelling standard.</p>
          )}
        </div>
      )}

      <div className="sim-foot">
        <button className="sim-link" onClick={() => setDebrief(true)}>Debrief this run</button>
        <select value={scenarioId} onChange={(e) => setScenarioId(e.target.value)} aria-label="Scenario">
          {SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.short}</option>)}
        </select>
        <span>Built to the INACSL Healthcare Simulation Standards of Best Practice: prebriefing, simulation design, facilitation and debriefing. <a href={INACSL} target="_blank" rel="noreferrer">Standards</a></span>
      </div>

      {loading && (
        <div className="sim-ghost" style={{ left: drag!.x, top: drag!.y }} aria-hidden="true">
          <span className={'sim-vial big form-' + loading.form.replace(/\s/g, '-')} style={{ ['--cls' as any]: classById(loading.classId).fill, ['--ink' as any]: classById(loading.classId).ink }}>
            {!hasArt(loading.form) && <i className={'band' + (classById(loading.classId).stripes ? ' stripes' : '')} />}
            <ItemArt form={loading.form} fill={classById(loading.classId).name === 'No class colour' ? null : classById(loading.classId).fill} ink={classById(loading.classId).ink} stripes={classById(loading.classId).stripes} rev={classById(loading.classId).reversedBar} ml={mlOf(loading.strength)} />
          </span>
        </div>
      )}

      {/* On the body, like the drop sheet: an ancestor of this page carries a transform, and a
          fixed overlay inside a transformed box is laid out against that box, not the screen,
          which put the card and its button below the fold on a phone. */}
      {prebrief && typeof document !== 'undefined' && createPortal(
        <div className="sim-modal">
          {/* The way in has to be on the first screen of a phone. So the card is a
              scrolling body with the button pinned under it: the clinical picture is
              the first thing read, the briefing sits behind a disclosure, and Begin
              is always reachable without a scroll. */}
          <div className="sim-modal-in sim-mcard" role="region" aria-labelledby="sim-prebrief-title">
            <div className="sim-mscroll">
              <span className="sim-eyebrow">Before you begin</span>
              <h2 id="sim-prebrief-title">{scenario.title}</h2>
              <p className="sim-lead">{scenario.presentation}</p>
              <dl className="sim-chart">
                {scenario.chart.map((c) => (<React.Fragment key={c.label}><dt>{c.label}</dt><dd>{c.value}</dd></React.Fragment>))}
              </dl>
              {scenario.decline && (
                <p className="sim-clock">
                  <b>This case runs on a compressed clock.</b> Left untreated, this patient goes from the numbers above to an
                  arrest in about nine minutes of simulated time, where a real patient at this pressure takes much longer.
                  The order of events is real. The speed is not, and the speed is why you can watch it happen in one sitting.
                </p>
              )}
              <details className="sim-more">
                <summary>What you are walking into</summary>
                <div className="sim-contract">
                  <b>This is a simulated patient.</b>
                  <p>Nothing you do here can harm anyone, and there is no penalty for trying something that turns out wrong.
                    The numbers on the monitor are computed from a physiological model, and every drug on the shelf carries
                    its dose and its source. When you are ready, hang the fluid, load the pump, and watch what the patient does.</p>
                  <p>There is sound: a pulse tone that follows the saturation, and alarms in two priorities. It starts
                    when you turn it on in the header, because no browser will make noise until you ask it to.</p>
                  <p>{FICTION_NOTICE}</p>
                </div>
                <ul className="sim-objs">
                  <li>Recognise a patient who is not perfusing, and say what is wrong with them.</li>
                  <li>Choose from the whole cupboard, not from a shortlist.</li>
                  <li>Watch an effect begin, plateau and wear off, and act again when it does.</li>
                </ul>
                <p className="sim-sup">Supervised and maintained by Shaimaa · built to the INACSL Healthcare Simulation Standards of Best Practice (2021): prebriefing, simulation design, facilitation, debriefing · every number and every drug in this section carries its source.</p>
              </details>
            </div>
            <div className="sim-mfoot">
              <button className="sim-begin" onClick={() => setPrebrief(false)}>Begin scenario</button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {gcSheet && typeof document !== 'undefined' && createPortal(
        <div className="sim-modal" onClick={() => setGcSheet(false)}>
          <div className="sim-modal-in sim-gcwrap" onClick={(e) => e.stopPropagation()}>
            <GaugeCard />
            <button className="sim-link" onClick={() => setGcSheet(false)}>Close</button>
          </div>
        </div>, document.body)}

      {!photoReady && <SimLoading />}
      {debrief && typeof document !== 'undefined' && createPortal(
        <div className="sim-modal">
          <div className="sim-modal-in sim-mcard">
            <div className="sim-mscroll">
            <span className="sim-eyebrow">Debrief</span>
            <h2>What happened, against what should have</h2>
            {outcome && (
              <p className={'sim-lead sim-outcome ' + outcome.kind}>
                {outcome.kind === 'lost'
                  ? (outcome.why === 'circulation'
                    ? 'The patient was lost at ' + fmtDuration(outcome.at) + '. The rhythm stayed organised the whole way; the circulation had failed.'
                    : 'The patient was lost at ' + fmtDuration(outcome.at) + '. The rhythm was not restored.')
                  : 'Stabilised at ' + fmtDuration(outcome.at) + ' and handed over: pressure, oxygen and lactate all at target and holding.'}
              </p>
            )}
            <p className="sim-lead">Run lasted {fmtDuration(outcome ? outcome.at : snap.t)}.
              Final: MAP {Math.round(snap.v?.map || 0)}, SpO₂ {Math.round(snap.v?.spo2 || 0)}%, lactate {(snap.v?.lactate || 0).toFixed(1)}.</p>
            {(() => {
              /* one source: the act name the action wrote when it happened. Nothing here reads
                 the prose of the log line, because the prose is written for a nurse to read and
                 changes whenever the wording does. */
              const acts = (simRef.current?.log || []).filter((l: any) => l.kind === 'act');
              const did = new Set(acts.map((l: any) => l.act).filter(Boolean));
              const missing: string[] = [];
              if (!did.has('access')) missing.push('you never sited access');
              if (!did.has('fluid')) missing.push('you never gave fluid');
              if (!did.has('drug')) missing.push('you never loaded a drug onto a channel');
              if (!call.done) missing.push('you never called ' + SUPERVISOR.name);
              return (
                <div className="sim-contract">
                  <b>What you did</b>
                  {acts.length === 0 ? (
                    <p>Nothing. No action was recorded in {fmtDuration(outcome ? outcome.at : snap.t)}.</p>
                  ) : (
                    <ul className="sim-did">
                      {acts.map((l: any, i: number) => (
                        <li key={i}><span>{fmtDuration(l.t)}</span> {l.text}</li>
                      ))}
                    </ul>
                  )}
                  {missing.length > 0 && <p className="sim-missed">And what you never did: {missing.join('; ')}.</p>}
                  {outcome?.kind === 'lost' && acts.some((l: any) => /noradrenaline|adrenaline|vasopressin/i.test(l.text))
                    && declineRef.current && (simRef.current?.fluidMl || 0) < declineRef.current.targetMl * 0.9 && (
                    <p className="sim-missed">
                      You supported the pressure without filling the circulation: a vasopressor ran while
                      {' '}{Math.round(simRef.current?.fluidMl || 0)} mL of the {declineRef.current.targetMl} mL this
                      patient's weight calls for had gone in. A vasopressor holds the number for a few minutes and
                      then loses, because there is nothing in the tank to squeeze.
                    </p>
                  )}
                </div>
              );
            })()}
            <ol className="sim-debrief">
              {steps.map((s, i) => (
                <li key={i}><b>{s.step}</b><p>{s.why}</p></li>
              ))}
            </ol>
            <p className="sim-lead">{snap.verdict.text}.</p>
            {arrestedAtRef.current !== null && declineRef.current && arrestAdequacyRef.current < 0.999 && (
              <div className="sim-contract">
                <b>{arrestAdequacyRef.current < 0.05 ? 'The arrest was untreated hypoperfusion' : 'The arrest was hypoperfusion that had not been corrected'}</b>
                <p>You had given {Math.round(arrestGivenRef.current)} mL of the {declineRef.current.targetMl} mL this patient's
                  weight calls for when the rhythm went at {fmtDuration(arrestedAtRef.current)}, so vascular tone was still
                  falling and the pressure could no longer carry a rhythm. Fluid buys time in proportion to how much reaches
                  the patient. A vasopressor raises the pressure without closing that deficit, which is why on its own it buys
                  seconds and not survival.</p>
              </div>
            )}
            {scenario.id === 'brady' && (() => {
              const p = atropineRef.current;
              const total = p.reduce((n, x) => n + x.dose, 0);
              const first = p[0];
              const lastHr = Math.round(snap.v?.hr || 0);
              const dead = arrestedAtRef.current;
              const late = !!first && (first.hr < 30 || (dead !== null && first.t >= dead));
              const title = !first ? 'You never gave atropine'
                : late ? 'You gave atropine after the rate had already gone'
                : 'You gave atropine at ' + fmtDuration(first.t);
              return (
                <div className="sim-contract">
                  <b>{title}</b>
                  {!first ? (
                    <p>Atropine is the first drug for a slow rhythm that is still perfusing, and it never went in. Nothing in this run tested whether the block would answer it, so the rate was left to fall on its own. The rate finished at {lastHr}.</p>
                  ) : late ? (
                    <p>The first 0.5 mg went in when the rate was already {Math.round(first.hr)}. Atropine takes the vagal brake off a heart that can still beat faster; at that rate there was little left to titrate, and the pressure had gone down with the rate.</p>
                  ) : (
                    <p>{total > 0.5 ? 'Two pushes, ' + total.toFixed(1) + ' mg in total, the first when the rate was ' + Math.round(first.hr) + '. ' : 'The rate was ' + Math.round(first.hr) + ' at the push. '}
                      {lastHr - first.hr >= 5
                        ? 'The rate answered the drug, which is the whole reason to give it before anything else. The pressure is the number to look at next: a rate that comes up without a pressure is a number, not a resuscitation.'
                        : 'The rate barely moved. That is what a block with no escape rhythm does, and past 3 mg the answer is pacing rather than another milligram.'}</p>
                  )}
                </div>
              );
            })()}
            <div className="sim-contract">
              <b>{SUPERVISOR.name}, {SUPERVISOR.role.toLowerCase()}</b>
              <p>{call.done
                ? 'You called her with the numbers and the ask, so the deterioration had someone coming to it. That is the part of escalation that is hard to practise alone.'
                : 'You never called her. In the bay that means the deterioration had nobody coming to help with it, however good your own next move was.'}</p>
            </div>
            </div>
            <div className="sim-mfoot">
              <button className="sim-begin sim-back" onClick={() => setDebrief(false)}>Back to the patient</button>
              <button className="sim-begin sim-again" onClick={restartRun}>Run it again</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
