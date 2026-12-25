import { Sim } from '/tmp/engine.mjs';
import { SCENARIOS } from '/tmp/scen.mjs';
/* The arrest is earned, not scripted; compressions buy pressure and do not fix the rhythm;
   one shock at the guideline energy converts it. */
const run=(s,secs)=>{for(let i=0;i<secs*60;i++) s.step(1/60);};
const mk=()=>{const s=new Sim(SCENARIOS[0],'vf'); s.st.leak=0; s.st.secretions=0; run(s,20); return s;};

const well=mk(); run(well,180);
const wellStillSinus = well.v.rhythm==='sinus' && well.v.hr>0;

const sick=mk(); sick.st.vol=0.15;
let tVf=null;
for(let i=0;i<60*900;i++){ sick.step(1/60); if(sick.v.rhythm==='vf'){ tVf=+sick.t.toFixed(1); break; } }
const vf = { rhythm:sick.v.rhythm, hr:+sick.v.hr.toFixed(0), map:+sick.v.map.toFixed(0), spo2:+sick.v.spo2.toFixed(0),
  alarms:sick.alarms.map(a=>a.text), why:(sick.alarms.find(a=>a.id==='vf')||{}).why||'' };
sick.compress(true); run(sick,5);
const cprMap = +sick.v.map.toFixed(0);
sick.compress(false); run(sick,2);
const noCprMap = +sick.v.map.toFixed(0);
sick.st.vol = 0.9;   // the volume the learner would have given, so conversion can hold
const shockRes = sick.shock(150); run(sick,10);
const after = { rhythm:sick.v.rhythm, map:+sick.v.map.toFixed(0), hr:+sick.v.hr.toFixed(0) };
run(sick,60);
const held = { rhythm:sick.v.rhythm, map:+sick.v.map.toFixed(0) };
const refused = well.shock(150);
console.log(JSON.stringify({wellStillSinus, tVf, vf, cprMap, noCprMap, shockRes, after, held, refused,
  log:sick.log.slice(-4).map(l=>l.text)}));
console.log(JSON.stringify({
  arrestIsEarned: tVf !== null && tVf < 120,
  wellPatientStaysSinus: wellStillSinus,
  vfHasNoOutput: vf.hr === 0 && vf.map === 0,
  alarmNamesIt: vf.alarms.includes('Ventricular fibrillation') && /no pulse/.test(vf.why),
  compressionsMakePressure: cprMap >= 30 && noCprMap === 0,
  shockConverts: shockRes.fired === true && shockRes.converted === true && after.rhythm === 'sinus',
  staysConverted: held.rhythm === 'sinus' && held.map > 45,
  noShockOnSinus: refused.fired === false,
}));
