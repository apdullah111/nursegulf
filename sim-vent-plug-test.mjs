import { Sim } from '/tmp/engine.mjs';
import { SCENARIOS } from '/tmp/scen.mjs';
/* The other half of the alarm pair: something mechanical that raises the PEAK while the
   PLATEAU stays where it was, so the learner has to tell an airway problem from a lung one.
   Nothing here is a scripted event; it is what collects in a tube over minutes. */
const run=(s,secs)=>{for(let i=0;i<secs*60;i++) s.step(1/60);};
const s=new Sim(SCENARIOS[0],'plug');
run(s,30);
s.setVent({ on:true, mode:'VC', fio2:0.5, peep:8, vt:420, rate:16 });
run(s,60);
const clean={peak:+s.compute().peak.toFixed(0), plateau:+s.compute().plateau.toFixed(0), alarm:!!s.alarms.find(a=>a.id==='peak')};
const series=[];
for(let m=1;m<=6;m++){ run(s,60); series.push([m, +s.compute().peak.toFixed(0), +s.compute().plateau.toFixed(0)]); }
const pluggedAlarm=s.alarms.find(a=>a.id==='peak');
const plugged={peak:+s.compute().peak.toFixed(0), plateau:+s.compute().plateau.toFixed(0), text:pluggedAlarm?pluggedAlarm.text:null, why:pluggedAlarm?pluggedAlarm.why:null};
s.suction();
run(s,10);
const after={peak:+s.compute().peak.toFixed(0), plateau:+s.compute().plateau.toFixed(0), alarm:!!s.alarms.find(a=>a.id==='peak'), log:s.log.filter(l=>/Suctioned|suctioned/.test(l.text)).map(l=>l.text)};
console.log(JSON.stringify({clean, series, plugged, after},null,0));
console.log(JSON.stringify({
  peakCreeps: plugged.peak > clean.peak + 6,
  plateauHolds: Math.abs(plugged.plateau - clean.plateau) <= 2,
  alarmFires: !!pluggedAlarm,
  alarmSaysAirway: /airway/.test(plugged.why||''),
  suctionFixesIt: after.peak < plugged.peak - 5 && !after.alarm,
}));
