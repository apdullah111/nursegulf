import { Sim } from '/tmp/engine.mjs';
import { SCENARIOS } from '/tmp/scen.mjs';
/* The two vasopressors on the shelf, at engine level, paired against an identical
   patient who gets nothing: every number is a difference, so sepsis drifting on its
   own cannot be mistaken for a drug working. */
const run=(s,secs)=>{for(let i=0;i<secs*60;i++) s.step(1/60);};
function curve(id, rate){
  const d=new Sim(SCENARIOS[0],id), c=new Sim(SCENARIOS[0],'control');
  run(d,60); run(c,60);
  d.startPump(id,rate);
  const up=[]; for(let m=1;m<=10;m++){ run(d,60); run(c,60); up.push(+(d.compute().map-c.compute().map).toFixed(1)); }
  const hr=Math.round(d.compute().hr-c.compute().hr);
  d.stopPump(id);
  const off={}; for(let m=1;m<=15;m++){ run(d,60); run(c,60); if([1,2,4,8,15].includes(m)) off[m]=+(d.compute().map-c.compute().map).toFixed(1); }
  return {up, hr, off, log:d.log.filter(l=>/target/i.test(l.text)).map(l=>l.text)};
}
const ne=curve('noradrenaline',8), epi03=curve('adrenaline',0.3), epi10=curve('adrenaline',1.0);
const peak=(c)=>Math.max(...c.up);
console.log(JSON.stringify({
  ne:{peak:peak(ne), by1:ne.up[0], by3:ne.up[2], hr:ne.hr, off1:ne.off[1], off4:ne.off[4]},
  epi03:{peak:peak(epi03), by1:epi03.up[0], by3:epi03.up[2], hr:epi03.hr, off4:epi03.off[4]},
  epi10:{peak:peak(epi10), by1:epi10.up[0], hr:epi10.hr, off8:epi10.off[8]},
  logNE: ne.log, logEPI: epi10.log
}));
console.log(JSON.stringify({
  neOnFast: ne.up[0] >= 4,
  nePeaks: peak(ne) >= 8 && peak(ne) <= 18,
  neHrFalls: ne.hr <= -8,
  neOffFast: Math.abs(ne.off[2]) <= 2,
  epiDoseDependent: peak(epi10) > peak(epi03) + 8,
  epiSlowerOn: epi03.up[0] < ne.up[0],
  epiTachy: epi03.up[0] > -3,
  logSaysTarget: ne.log.length > 0
}));
