/* Can the patient deteriorate on his own without touching engine.ts? The engine reads st.svr,
   st.vol, st.lactate every frame, so a driver outside it can lower the tone and let the
   existing baroreflex, lactate clearance and arrest thresholds do the rest. */
import { Sim } from '/tmp/engine.mjs';
import { SCENARIOS } from '/tmp/scen.mjs';
const mk = () => { const s = new Sim(SCENARIOS[0]); s.st.leak = 0; s.st.secretions = 0; return s; };
const runFor = (s, secs, drift, treat) => {
  const dt = 1 / 60;
  for (let i = 0; i < secs * 60; i++) {
    const treated = !!treat && (s.fluidMl > 0 || Object.values(s.pumps || {}).some((p) => p.running));
    if (drift && !treated) { s.st.svr = Math.max(1.0, s.st.svr - drift * dt); s.st.lactate = Math.min(15, s.st.lactate + 0.002 * dt); }
    if (treat && i === 0) { s.startFluid(15000, 1000); }
    if (treat === 'pressor' && i === 0) { s.startFluid(15000, 1000); s.startPump('noradrenaline', 8); }
    s.step(dt);
    if (s.v.rhythm === 'vf') return { t: +(i * dt).toFixed(0), map: +s.v.map.toFixed(0), hr: +s.v.hr.toFixed(0), lactate: +s.v.lactate.toFixed(1), arrested: true };
  }
  return { t: secs, map: +s.v.map.toFixed(0), hr: +s.v.hr.toFixed(0), spo2: +s.v.spo2.toFixed(0), lactate: +s.v.lactate.toFixed(1), arrested: false };
};
console.log('baseline 95 s sim, no drift, no treatment:', JSON.stringify(runFor(mk(), 95, 0, false)));
console.log('baseline 8 min sim, no drift, no treatment:', JSON.stringify(runFor(mk(), 480, 0, false)));
for (const k of [0.03]) {
  console.log('drift ' + k + '/s, nothing done:', JSON.stringify(runFor(mk(), 600, k, false)));
  console.log('drift ' + k + '/s, fluids:', JSON.stringify(runFor(mk(), 600, k, 'fluids')));
  console.log('drift ' + k + '/s, fluids + pressor:', JSON.stringify(runFor(mk(), 600, k, 'pressor')));
}
