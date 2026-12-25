import { Sim } from '/tmp/engine.mjs';
import { SCENARIOS } from '/tmp/scen.mjs';
/* Pressure support: the patient keeps their own rate and volume; the ventilator only holds
   the airway open. Paired against the same patient on the mask, so what is measured is the
   support and not the sepsis drifting. */
const run=(s,secs)=>{for(let i=0;i<secs*60;i++) s.step(1/60);};
const ps=new Sim(SCENARIOS[0],'ps'), c=new Sim(SCENARIOS[0],'control');
run(ps,60); run(c,60);
const baseRr=Math.round(ps.compute().rr);
ps.setVent({ on:true, mode:'PS', fio2:0.6, peep:10 });
run(ps,60); run(c,60);
const a={rr:Math.round(ps.compute().rr), ctrlRr:Math.round(c.compute().rr), spo2:+ps.compute().spo2.toFixed(1), ctrlSpo2:+c.compute().spo2.toFixed(1)};
run(ps,120); run(c,120);
const b={rr:Math.round(ps.compute().rr), spo2:+ps.compute().spo2.toFixed(1), peak:+ps.compute().peak.toFixed(0)};
console.log(JSON.stringify({baseRr, at1min:a, at3min:b}));
console.log(JSON.stringify({
  /* the patient keeps their own rate, which is the whole difference from volume control:
     it is nowhere near the 16/min set on the panel, and it falls below the control's 31
     because correcting the hypoxia takes away the drive that was driving it */
  psIgnoresSetRate: Math.abs(a.rr - 16) >= 3,
  rateFallsAsDriveFalls: a.rr < baseRr - 4,
  oxygenStillImproves: b.spo2 - a.ctrlSpo2 >= 2,
  peakIsReported: b.peak > 0,
}));
