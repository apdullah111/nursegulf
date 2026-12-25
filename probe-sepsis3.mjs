import { Sim } from '/tmp/engine.mjs';
import { SCENARIOS } from '/tmp/scen.mjs';
const W = SCENARIOS[0].weightKg || 80, TARGET = W * 30;
const mk = () => { const s = new Sim(SCENARIOS[0]); s.st.leak = 0; s.st.secretions = 0; return s; };
const run = (goalMl) => {
  const s = mk(); const dt = 1 / 60; const base = s.st.svr;
  let giving = false, done = false;
  for (let i = 0; i < 600 * 60; i++) {
    if (goalMl > 0 && !giving && !done) { s.startFluid(15000, 1000); giving = true; }
    const frac = Math.min(1, s.fluidMl / TARGET);
    s.st.svr = Math.max(1.0, Math.min(base, s.st.svr - 0.03 * (1 - frac) * dt + 0.02 * frac * dt));
    s.st.lactate = Math.min(15, s.st.lactate + 0.002 * (1 - frac) * dt);
    s.step(dt);
    if (giving && s.fluidMl >= goalMl) { s.stopFluid(); giving = false; done = true; }
    if (s.v.rhythm === 'vf') return { arrested: true, t: +(i * dt).toFixed(0), given: Math.round(s.fluidMl) };
  }
  return { arrested: false, map: +s.v.map.toFixed(0), hr: +s.v.hr.toFixed(0), given: Math.round(s.fluidMl), vol: +s.st.vol.toFixed(2), spo2: +s.v.spo2.toFixed(0), peak: Math.round(s.v.peak) };
};
console.log('target ' + TARGET + ' mL');
for (const g of [0, 100, 1200, TARGET, 3500, 5000]) console.log(String(g).padStart(5) + ' mL ->', JSON.stringify(run(g)));
