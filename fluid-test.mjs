import { Sim } from '/tmp/engine.mjs';
import { SCENARIOS } from '/tmp/scen.mjs';
// Engine-level test of the fluid object: hanging it starts a rate, taking it
// down stops it. It drives the same methods the UI calls, no DOM and no bypass.
const mk = () => new Sim(SCENARIOS[0], 'test');
const run = (s, secs) => { for (let i = 0; i < secs * 60; i++) s.step(1 / 60); };
const v = (s) => { const c = s.compute(); return { map: +c.map.toFixed(1), hr: Math.round(c.hr), vol: +s.st.vol.toFixed(4) }; };

const fluid = mk(), control = mk();
run(fluid, 30); run(control, 30);
const base = v(fluid);
fluid.startFluid(999, 1000);
run(fluid, 600); run(control, 600);
const running = v(fluid), ctrl = v(control);
const givenRunning = fluid.fluidMl, bagLeft = fluid.bagMl;
fluid.stopFluid();
run(fluid, 600); run(control, 600);
const after = v(fluid);
console.log(JSON.stringify({ base, running, controlAtSameTime: ctrl, after, givenRunning: +givenRunning.toFixed(1), bagLeft: Math.round(bagLeft), givenTotal: +fluid.fluidMl.toFixed(1) }));
console.log(JSON.stringify({
  rateCorrect: Math.abs(givenRunning - 999 / 6) < 5,
  moreVolumeThanControl: running.vol > ctrl.vol + 0.02,
  stoppedGiving: Math.abs(fluid.fluidMl - givenRunning) < 0.01,
  bagStillHasWhatWasNotGiven: Math.round(bagLeft + givenRunning) === 1000,
}));
