/* Adequate resuscitation, not contact: the drift slows in proportion to what has been given
   against a weight-based target, and tone recovers as the deficit closes. */
import { Sim } from '/tmp/engine.mjs';
import { SCENARIOS } from '/tmp/scen.mjs';
const W = SCENARIOS[0].weightKg || 80;
const TARGET = W * 30;                       // 30 mL/kg, the sepsis bundle's initial target
const mk = () => { const s = new Sim(SCENARIOS[0]); s.st.leak = 0; s.st.secretions = 0; return s; };
const run = (goalMl, pressor) => {
  const s = mk(); const dt = 1 / 60; const base = s.st.svr;
  let given = 0, started = false;
  for (let i = 0; i < 600 * 60; i++) {
    if (goalMl > 0 && !started) { s.startFluid(15000, 1000); started = true; }
    if (pressor && i === 0) s.startPump('noradrenaline', 8);
    const frac = Math.min(1, s.fluidMl / TARGET);
    /* the drift is what is left of the untreated process once resuscitation is accounted for */
    s.st.svr = Math.max(1.0, Math.min(base, s.st.svr - 0.03 * (1 - frac) * dt + 0.02 * frac * dt));
    s.st.lactate = Math.min(15, s.st.lactate + 0.002 * (1 - frac) * dt);
    s.step(dt);
    if (s.fluidMl >= goalMl && started) { s.stopFluid(); started = false; }
    if (s.v.rhythm === 'vf') return { arrested: true, t: +(i * dt).toFixed(0), map: 0, given: Math.round(s.fluidMl) };
  }
  return { arrested: false, t: 600, map: +s.v.map.toFixed(0), hr: +s.v.hr.toFixed(0), given: Math.round(s.fluidMl), lactate: +s.v.lactate.toFixed(1) };
};
console.log('weight ' + W + ' kg, target ' + TARGET + ' mL');
console.log('nothing          ', JSON.stringify(run(0, false)));
console.log('token 100 mL     ', JSON.stringify(run(100, false)));
console.log('half 1200 mL     ', JSON.stringify(run(1200, false)));
console.log('full 2400 mL     ', JSON.stringify(run(TARGET, false)));
console.log('full + pressor   ', JSON.stringify(run(TARGET, true)));
console.log('half + pressor   ', JSON.stringify(run(1200, true)));
