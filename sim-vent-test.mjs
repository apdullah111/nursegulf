import { Sim } from '/tmp/engine.mjs';
import { SCENARIOS } from '/tmp/scen.mjs';
/* The ventilator, paired against an identical patient left on the mask, so the oxygen
   that improves is the ventilator's and not the sepsis drifting. */
const run=(s,secs)=>{for(let i=0;i<secs*60;i++) s.step(1/60);};
const v=new Sim(SCENARIOS[0],'vent'), c=new Sim(SCENARIOS[0],'control');
run(v,60); run(c,60);
const base={spo2:+v.compute().spo2.toFixed(1), paco2:+v.compute().paco2.toFixed(1), peak:v.compute().peak, plateau:v.compute().plateau, pbw:+v.pbwKg.toFixed(1)};
v.setVent({ on:true, mode:'VC', fio2:0.6, peep:10, vt:+ (6*v.pbwKg).toFixed(0), rate:16 });
const at={};
run(v,10); run(c,10); const t10=+v.compute().spo2.toFixed(1);
run(v,20); run(c,20); const t30=+v.compute().spo2.toFixed(1);
for(let m=1;m<=10;m++){ run(v,60); run(c,60); if([1,2,5,10].includes(m)) at[m]={spo2:+v.compute().spo2.toFixed(1), ctrl:+c.compute().spo2.toFixed(1), paco2:+v.compute().paco2.toFixed(1), peak:+v.compute().peak.toFixed(0), plateau:+v.compute().plateau.toFixed(0), rr:Math.round(v.compute().rr)}; }
// a stiff lung: raise PEEP and volume until the peak alarm fires, and read what it says
v.setVent({ peep:20, vt:+ (8*v.pbwKg).toFixed(0) });
run(v,60);
const alarms=v.alarms.map(a=>({id:a.id, text:a.text, tone:a.tone, why:a.why}));
const log=v.log.filter(l=>l.kind==='alarm'||l.kind==='act').slice(-8).map(l=>l.text);
console.log(JSON.stringify({base, t10, t30, at, vtSet:v.vent.vt, vtPerKg:+v.vtPerKg.toFixed(1), alarms, log},null,0));
console.log(JSON.stringify({
  ventilated: at[2].spo2 - at[2].ctrl >= 2,
  spo2NotInstant: t10 < 95 && t30 > 95,
  rateTakesOver: at[1].rr === 16,
  co2Rises: at[10].paco2 > base.paco2 + 4,
  peakAlarmFires: alarms.some(a=>a.id==='peak'),
  alarmNamesAirwayOrLung: alarms.some(a=>a.id==='peak' && /airway|lung or the chest wall/.test(a.why||'')),
}));
