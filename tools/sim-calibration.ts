/* Prints what the model does, so it can be checked against the label values it
   claims to reproduce. Run: npx esbuild tools/sim-calibration.ts --bundle
   --format=esm --outfile=/tmp/cal.mjs && node /tmp/cal.mjs */
import { Sim } from '../src/sim/engine';
import { SEPTIC, BLEED, Scenario } from '../src/sim/scenario';

/* A patient who does nothing on their own, for measuring the drug's own time
   course. With the live timeline running, the scenario's drift is measured as
   if it were the drug. */
const CALM: Scenario = { ...SEPTIC, id: 'calm', timeline: [], initial: { ...SEPTIC.initial, leak: 0 } };

const f = (n: number, d = 0) => n.toFixed(d);
const run = (sim: Sim, seconds: number, dt = 0.1) => { for (let t = 0; t < seconds; t += dt) sim.step(dt); };
const row = (label: string, v: any) =>
  console.log(`  ${label.padEnd(14)} MAP ${f(v.map)} (${f(v.sbp)}/${f(v.dbp)})  HR ${f(v.hr)}  SpO2 ${f(v.spo2)}  RR ${f(v.rr)}  CO ${f(v.co, 2)}  SVR ${f(v.svr, 1)}  Lac ${f(v.lactate, 1)}`);

function timeToFraction(sim: Sim, drug: string, frac: number, base: number, dt = 0.25) {
  let plateau = 0;
  // 12 min to a plateau
  for (let t = 0; t < 720; t += dt) { sim.step(dt); plateau = sim.v.map; }
  const target = base + (plateau - base) * frac;
  // replay from scratch
  return { plateau };
}

console.log('\n=== 1. BASELINE: what the patient looks like before anyone touches anything ===');
for (const sc of [SEPTIC, BLEED]) {
  const sim = new Sim(sc);
  console.log(`\n${sc.title} (${sc.weightKg} kg)`);
  row('t=0', sim.v);
  run(sim, 60);
  row('t=60s', sim.v);
  console.log('   alarms:', sim.alarms.map((a) => a.text).join(' | ') || 'none', '| verdict:', sim.verdict().text);
}

console.log('\n=== 2. NORADRENALINE 8 mcg/min from t=0: onset, plateau, offset ===');
{
  const sim = new Sim(CALM);
  const base = sim.v.map;
  sim.startPump('noradrenaline', 8);
  const marks: Record<string, number> = {};
  let plateau = base;
  const samples: [number, number][] = [];
  for (let t = 0; t < 600; t += 0.25) {
    sim.step(0.25);
    if (Math.abs(t % 15) < 0.01) samples.push([t, sim.v.map]);
    plateau = sim.v.map;
  }
  // time to 50% and 90% of the plateau change, recomputed on a fresh run
  const sim2 = new Sim(CALM);
  sim2.startPump('noradrenaline', 8);
  const finalMap = plateau;
  const t50 = finalMap === base ? 0 : (() => { let i = 0; while (i < 2400) { sim2.step(0.25); i++; if (sim2.v.map >= base + 0.5 * (finalMap - base)) return i * 0.25; } return -1; })();
  const sim3 = new Sim(CALM);
  sim3.startPump('noradrenaline', 8);
  const t90 = (() => { let i = 0; while (i < 4800) { sim3.step(0.25); i++; if (sim3.v.map >= base + 0.9 * (finalMap - base)) return i * 0.25; } return -1; })();
  console.log(`  baseline MAP ${f(base)} -> plateau ${f(finalMap)} (label: start 8-12 mcg/min, steady state within 5 min)`);
  console.log(`  t50 = ${f(t50)} s (${f(t50 / 60, 1)} min), t90 = ${f(t90)} s (${f(t90 / 60, 1)} min)`);
  row('at plateau', sim.v);
  // offset
  sim.stopPump('noradrenaline');
  const peak = sim.v.map;
  let off = -1;
  for (let t = 0; t < 600; t += 0.25) { sim.step(0.25); if (off < 0 && sim.v.map <= base + 0.1 * (peak - base)) off = t; }
  console.log(`  after stop: back to within 10% of baseline in ${f(off)} s (${f(off / 60, 1)} min) — label: pressor action stops within 1-2 min`);
  console.log('  sample every 15 s:', samples.map(([t, m]) => `${f(t)}s:${f(m)}`).join('  '));
}

console.log('\n=== 3. ADRENALINE: the label says low rates drop diastolic pressure, higher rates raise it ===');
for (const rate of [0.05, 0.1, 0.2, 0.5, 1.0]) {
  const sim = new Sim(SEPTIC);
  const base = { ...sim.v };
  sim.startPump('adrenaline', rate);
  run(sim, 900);
  const d = sim.v;
  console.log(`  ${f(rate, 2)} mcg/kg/min (${f(rate * SEPTIC.weightKg, 1)} mcg/min): MAP ${f(base.map)}->${f(d.map)}  DBP ${f(base.dbp)}->${f(d.dbp)}  SVR ${f(base.svr, 1)}->${f(d.svr, 1)}  HR ${f(base.hr)}->${f(d.hr)}  SpO2 ${f(base.spo2)}->${f(d.spo2)}`);
}
{
  const sim = new Sim(CALM);
  sim.startPump('adrenaline', 0.5);
  const base = sim.v.map;
  const t90 = (() => { let i = 0; let plateau = base; const s2 = new Sim(CALM); s2.startPump('adrenaline', 0.5); for (let t = 0; t < 1200; t += 0.25) { s2.step(0.25); plateau = s2.v.map; } const s3 = new Sim(CALM); s3.startPump('adrenaline', 0.5); let i2 = 0; while (i2 < 6000) { s3.step(0.25); i2++; if (s3.v.map >= base + 0.9 * (plateau - base)) return { t: i2 * 0.25, plateau }; } return { t: -1, plateau }; })();
  console.log(`  0.5 mcg/kg/min: t90 = ${f(t90.t)} s (${f(t90.t / 60, 1)} min) — label: steady state 10-15 min`);
  const s4 = new Sim(CALM); s4.startPump('adrenaline', 0.5); run(s4, 1200);
  const pk = s4.v.map; s4.stopPump('adrenaline');
  let off = -1;
  for (let t = 0; t < 900; t += 0.25) { s4.step(0.25); if (off < 0 && s4.v.map <= base + 0.1 * (pk - base)) off = t; }
  console.log(`  after stop: back within 10% in ${f(off)} s (${f(off / 60, 1)} min) — label: offset within 15 min`);
}

console.log('\n=== 4. FLUID: 500 mL bolus, and 30 mL/kg ===');
for (const ml of [500, 1000, 2340]) {
  const sim = new Sim(SEPTIC);
  const base = { ...sim.v };
  sim.giveFluid(ml);
  run(sim, 900);
  console.log(`  ${ml} mL: MAP ${f(base.map)}->${f(sim.v.map)}  CO ${f(base.co, 2)}->${f(sim.v.co, 2)}  SpO2 ${f(base.spo2)}->${f(sim.v.spo2)}  vol ${f(sim.st.vol, 2)}`);
}

console.log('\n=== 5. MECHANISM CHECK: vasopressor alone in the bleeding patient ===');
{
  const sim = new Sim(BLEED);
  const base = { ...sim.v };
  sim.startPump('noradrenaline', 8);
  run(sim, 300);
  console.log(`  noradrenaline 8 mcg/min, no volume: MAP ${f(base.map)}->${f(sim.v.map)}, lactate ${f(base.lactate, 2)}->${f(sim.v.lactate, 2)}, perfusion ${f(base.perfusion, 2)}->${f(sim.v.perfusion, 2)}`);
  console.log('  ->', sim.verdict().text);
  const sim2 = new Sim(BLEED);
  sim2.giveFluid(1000);
  run(sim2, 300);
  console.log(`  fluid 1000 mL instead:            MAP ${f(base.map)}->${f(sim2.v.map)}, lactate ${f(base.lactate, 2)}->${f(sim2.v.lactate, 2)}, perfusion ${f(base.perfusion, 2)}->${f(sim2.v.perfusion, 2)}`);
  console.log('  ->', sim2.verdict().text);
}

console.log('\n=== 6. SAME RESULT, DIFFERENT DRUG: three routes to a MAP >= 65 in the septic patient ===');
for (const [label, fn] of [
  ['noradrenaline 8', (s: Sim) => s.startPump('noradrenaline', 8)],
  ['adrenaline 0.5', (s: Sim) => s.startPump('adrenaline', 0.5)],
  ['fluid 2340 mL', (s: Sim) => s.giveFluid(2340)],
  ['fluid 1000 + norad 4', (s: Sim) => { s.giveFluid(1000); s.startPump('noradrenaline', 4); }],
] as [string, (s: Sim) => void][]) {
  const sim = new Sim(SEPTIC);
  fn(sim);
  run(sim, 900);
  console.log(`  ${label.padEnd(22)} MAP ${f(sim.v.map)}  HR ${f(sim.v.hr)}  SpO2 ${f(sim.v.spo2)}  lactate ${f(sim.v.lactate, 1)}  -> ${sim.verdict().text}`);
}
