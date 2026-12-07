import { Sim } from '/tmp/engine.mjs';
import { SCENARIOS } from '/tmp/scen.mjs';
/* The fluid object, at engine level: hanging a bag is a rate, taking it down
   stops it, and a litre has to be visibly worth giving and then visibly fade.
   Paired against an identical patient who gets no fluid, so every number is a
   difference and not the sepsis drifting on its own. */
const run = (s, secs) => { for (let i = 0; i < secs * 60; i++) s.step(1 / 60); };
const f = new Sim(SCENARIOS[0], 'fluid'), c = new Sim(SCENARIOS[0], 'control');
run(f, 30); run(c, 30);
const base = f.compute().map;
f.startFluid(15000, 1000);
const at = {};
for (let m = 1; m <= 40; m++) {
  run(f, 60); run(c, 60);
  if ([2, 5, 10, 20, 30].includes(m)) at[m] = { dmap: +(f.compute().map - c.compute().map).toFixed(1), map: +f.compute().map.toFixed(0), hr: Math.round(f.compute().hr), ctrlHr: Math.round(c.compute().hr) };
}
const givenAt5 = f.fluidMl;
f.stopFluid();
const before = f.fluidMl;
run(f, 60);
console.log(JSON.stringify({ base: +base.toFixed(1), at, givenAt5: +givenAt5.toFixed(0), bagLeft: Math.round(f.bagMl) }));
console.log(JSON.stringify({
  visibleBy2min: at[2].dmap >= 4,
  peakInRange: at[5].dmap >= 9 && at[5].dmap <= 16,
  rateDown: at[5].ctrlHr - at[5].hr >= 8,
  stillThereAt10: at[10].dmap >= 8,
  peakBy10: at[10].map >= 60,
  decayedBy30: at[30].map < at[10].map,
  stoppedGiving: Math.abs(f.fluidMl - before) < 0.01,
  bagAccounting: Math.round(f.bagMl + givenAt5) === 1000,
}));
