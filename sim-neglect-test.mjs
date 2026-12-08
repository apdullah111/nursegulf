import { Sim } from '/tmp/engine.mjs';
import { SCENARIOS } from '/tmp/scen.mjs';
import { septicDecline } from '/tmp/deterioration.mjs';
/* What happens when nobody acts, and what happens when somebody does. The decline runs outside
   the engine, exactly as the page runs it: the engine steps, then the process follows its clock. */
const S = SCENARIOS.find((s) => s.decline === 'sepsis');
const mk = () => { const s = new Sim(S); s.st.leak = 0; s.st.secretions = 0; const d = septicDecline(S.weightKg); return { s, d }; };
const give = (s, goalMl) => {
  /* a bag is 1000 mL, and hanging the next one is an action a nurse takes: the test waits 20 s
     for it rather than pretending the infusion is continuous */
  let nextHangAt = 0;
  return (t) => {
    if (goalMl <= 0) return;
    if (s.fluidMl >= goalMl) { s.stopFluid(); return; }
    if (s.bagMl <= 0.5 && t >= nextHangAt) { s.startFluid(15000, 1000); nextHangAt = t + 20; }
  };
};
const run = (goalMl, pressor, secs = 900) => {
  const { s, d } = mk();
  const feed = give(s, goalMl);
  if (pressor) s.startPump('noradrenaline', 8);
  let trouble = null; const trace = []; let lastMark = -1;
  for (let i = 0; i < secs * 60; i++) {
    const t = +(i / 60).toFixed(1);
    feed(t);
    s.step(1 / 60);
    d.step(s);
    if (trouble === null && s.v.map < 45) trouble = +t.toFixed(0);
    const mark = Math.round(t);
    if (mark !== lastMark && [30, 60, 90, 120, 150, 180, 240, 300, 480, 599].includes(mark)) { lastMark = mark;
      trace.push({ t: Math.round(t), map: +s.v.map.toFixed(0), hr: +s.v.hr.toFixed(0), lac: +s.v.lactate.toFixed(1) });
    }
    if (s.v.rhythm === 'vf') return { arrested: true, at: +t.toFixed(0), troubleAt: trouble, given: Math.round(s.fluidMl), trace };
  }
  return { arrested: false, at: secs, troubleAt: trouble, given: Math.round(s.fluidMl), map: +s.v.map.toFixed(0), hr: +s.v.hr.toFixed(0), lac: +s.v.lactate.toFixed(1), trace };
};
const show = (label, r) => console.log(label.padEnd(24), JSON.stringify({ arrested: r.arrested, at: r.at, troubleAt: r.troubleAt, given: r.given, map: r.map, hr: r.hr, lac: r.lac }));
console.log('scenario', S.id, 'weight', S.weightKg, 'target', septicDecline(S.weightKg).targetMl, 'mL');
const nothing = run(0, false); show('nothing', nothing);
show('token 100 mL', run(100, false));
show('one bag 1000 mL', run(1000, false));
show('target 2340 mL (2 bags)', run(2340, false));
show('target + pressor', run(2340, true));
show('pressor only', run(0, true));
console.log('trace, nothing done:', JSON.stringify(nothing.trace));
