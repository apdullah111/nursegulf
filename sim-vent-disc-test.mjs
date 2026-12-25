import { Sim } from '/tmp/engine.mjs';
import { SCENARIOS } from '/tmp/scen.mjs';
/* A circuit that comes apart: the ventilator keeps cycling, nothing reaches the patient.
   The point of the test is that the alarm has a cause and the cause has a consequence. */
const run=(s,secs)=>{for(let i=0;i<secs*60;i++) s.step(1/60);};
const s=new Sim(SCENARIOS[0],'disc');
run(s,30);
s.setVent({ on:true, mode:'VC', fio2:0.6, peep:10, vt:420, rate:16 });
run(s,120);
const before={spo2:+s.compute().spo2.toFixed(1), peak:+s.compute().peak.toFixed(0), paco2:+s.compute().paco2.toFixed(0)};
s.setVent({ circuit:false });
run(s,30); const at30={spo2:+s.compute().spo2.toFixed(1), peak:+s.compute().peak.toFixed(0), paco2:+s.compute().paco2.toFixed(0), alarm:s.alarms.find(a=>a.id==='lowpeak')?.text||null, why:s.alarms.find(a=>a.id==='lowpeak')?.why||null};
run(s,60); const at90={spo2:+s.compute().spo2.toFixed(1), paco2:+s.compute().paco2.toFixed(0)};
s.setVent({ circuit:true });
run(s,60); const back={spo2:+s.compute().spo2.toFixed(1), peak:+s.compute().peak.toFixed(0)};
const log=s.log.filter(l=>/circuit|Low pressure/i.test(l.text)).map(l=>l.kind+': '+l.text);
console.log(JSON.stringify({before, at30, at90, back, log},null,0));
console.log(JSON.stringify({
  peakGoesFlat: at30.peak === 0,
  satFalls: at30.spo2 < before.spo2 - 3,
  keepsFalling: at90.spo2 < at30.spo2,
  co2Climbs: at90.paco2 > before.paco2 + 5,
  alarmNamesTheCause: /circuit|tube/.test(at30.why||''),
  reconnectRecovers: back.spo2 > at90.spo2 + 3 && back.peak > 0,
}));
