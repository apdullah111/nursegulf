import { Sim } from '/tmp/engine.mjs';
import { SCENARIOS } from '/tmp/scen.mjs';
/* PEEP costs cardiac output. Paired against an identical patient that never has its
   PEEP touched, so the only difference between the two runs is the PEEP. */
const run=(s,secs)=>{for(let i=0;i<secs*60;i++) s.step(1/60);};
const mk=()=>{const s=new Sim(SCENARIOS[0],'peep'); s.st.vol=1.0; s.st.leak=0; s.st.secretions=0; run(s,60);
  s.setVent({on:true,mode:'VC',fio2:0.5,peep:5,vt:450,rate:16}); run(s,90); return s;};
const snap=(s)=>({map:+s.v.map.toFixed(0), co:+s.v.co.toFixed(2), sv:+s.v.sv.toFixed(0), spo2:+s.v.spo2.toFixed(0), hr:+s.v.hr.toFixed(0)});
const s=mk(); const p5=snap(s);
s.setVent({peep:10}); run(s,90); const p10=snap(s);
s.setVent({peep:15}); run(s,90); const p15=snap(s);
s.setVent({peep:5}); run(s,90); const back=snap(s);
s.setVent({peep:15}); run(s,90); const before=s.st.vol; s.st.vol += 0.5; run(s,60); const filled=snap(s);
const c=mk(); run(c,420); const ctrl=snap(c);
console.log(JSON.stringify({p5,p10,p15,back,filled,ctrl,volBeforeFill:+before.toFixed(2)}));
console.log(JSON.stringify({
  mapFallsWithPeep: p15.map <= p5.map - 5,
  coFallsWithPeep: p15.co <= p5.co - 0.4,
  oxygenImproves: p15.spo2 >= p5.spo2,
  reversible: Math.abs(back.map - p5.map) <= 3,
  volumeRescues: filled.map >= p15.map + 3,
  controlDoesNotDrift: Math.abs(ctrl.map - back.map) <= 3,
  peepCostsAgainstControl: p15.map <= ctrl.map - 6,
}));
