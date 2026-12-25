import { Sim } from '/tmp/engine.mjs';
import { SCENARIOS } from '/tmp/scen.mjs';
/* The same rate in two patients: one filled, one volume-depleted, which is the state the
   label singles out. The dose is the label's; the size of the effects is modelled. */
const run=(s,secs)=>{for(let i=0;i<secs*60;i++) s.step(1/60);};
const mk=(vol)=>{const s=new Sim(SCENARIOS[0],'sed'); s.st.leak=0; s.st.secretions=0; s.st.vol=vol; run(s,60);
  s.setVent({on:true,mode:'VC',fio2:0.6,peep:5,vt:450,rate:16}); run(s,90); return s;};
const snap=(s)=>({map:+s.v.map.toFixed(0), rr:+s.v.rr.toFixed(0), sed:+s.v.sedation.toFixed(2), spo2:+s.v.spo2.toFixed(0)});
const filled=mk(1.0), dry=mk(0.6);
const ps=(()=>{const s=new Sim(SCENARIOS[0],'sed'); s.st.leak=0; s.st.secretions=0; s.st.vol=1; run(s,60);
  s.setVent({on:true,mode:'PS',fio2:0.6,peep:5,vt:450,rate:16}); run(s,90); return s;})();
const ps0=snap(ps);
ps.startPump('propofol', 25); run(ps,600);
const ps1=snap(ps);
const f0=snap(filled), d0=snap(dry);
filled.startPump('propofol', 25); dry.startPump('propofol', 25);
run(filled, 600); run(dry, 600);
const f1=snap(filled), d1=snap(dry);
filled.stopPump('propofol');
run(filled, 1200);
const back=snap(filled);
const ctrl=mk(1.0); run(ctrl, 1800); const c=snap(ctrl);
console.log(JSON.stringify({f0,f1,d0,d1,back,c,ps0,ps1, filledDrop:f0.map-f1.map, dryDrop:d0.map-d1.map}));
console.log(JSON.stringify({
  sedationReachesDepth: f1.sed >= 0.7,
  driveFalls: ps1.rr <= ps0.rr - 6,
  pressureFalls: f1.map <= f0.map - 6,
  dryLosesABiggerShare: ((d0.map - d1.map) / d0.map) >= ((f0.map - f1.map) / f0.map) + 0.05,
  dryEndsInTheAlarmZone: d1.map < 30 && f1.map > 35,
  recoversWhenStopped: Math.abs(back.map - c.map) <= 4,
}));
