import { Sim, chestMotion } from '/tmp/engine.mjs';
import { SCENARIOS } from '/tmp/scen.mjs';
/* The chest moves with the patient's rate and stops with it. The number written to --breath
   becomes scaleY(1 + breath * 0.012) on the photograph, so both are reported. */
const scale = (b) => +(1 + b * 0.012).toFixed(4);
const sample = (rr, secs = 20) => {
  let lo = 1, hi = 0;
  for (let i = 0; i < secs * 60; i++) { const b = chestMotion(i / 60, rr); lo = Math.min(lo, b); hi = Math.max(hi, b); }
  return { rr, minBreath: +lo.toFixed(4), maxBreath: +hi.toFixed(4), minScale: scale(lo), maxScale: scale(hi) };
};
const well = new Sim(SCENARIOS[0]); for (let i = 0; i < 60 * 5; i++) well.step(1 / 60);
const vf = new Sim(SCENARIOS[0], 'vf'); vf.st.leak = 0; vf.st.secretions = 0;
for (let i = 0; i < 60 * 20; i++) vf.step(1 / 60);
vf.st.rhythm = 'vf'; for (let i = 0; i < 30; i++) vf.step(1 / 60);
const out = {
  well: { rr: +well.v.rr.toFixed(1), ...sample(well.v.rr) },
  fast: sample(30),
  slow: sample(6),
  vf: { rr: +vf.v.rr.toFixed(1), rhythm: vf.v.rhythm, breathAtT0: +chestMotion(0, vf.v.rr).toFixed(4), breathAtT1234: +chestMotion(1234.5, vf.v.rr).toFixed(4), scale: scale(chestMotion(1234.5, vf.v.rr)) },
};
console.log(JSON.stringify(out, null, 1));
console.log(JSON.stringify({
  vfIsStill: out.vf.breathAtT0 === 0 && out.vf.breathAtT1234 === 0 && out.vf.scale === 1,
  wellMoves: out.well.maxScale > 1.005 && out.well.minScale === 1,
  rateSetsDepth: out.slow.maxBreath < out.well.maxBreath,
  neverOverstretched: out.fast.maxScale <= 1.0121,
}));
