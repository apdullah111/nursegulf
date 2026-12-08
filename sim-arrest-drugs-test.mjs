import { Sim } from '/tmp/engine.mjs';
import { SCENARIOS } from '/tmp/scen.mjs';
/* The two arrest drugs have to be reachable, have to obey the guideline's timing, and have
   to change something. The chance the next shock holds is deterministic for a given state,
   so it can be compared exactly rather than sampled. */
const run=(s,secs)=>{for(let i=0;i<secs*60;i++) s.step(1/60);};
const arrest=()=>{
  const s=new Sim(SCENARIOS[0],'drug'); s.st.leak=0; s.st.secretions=0; run(s,20);
  s.st.vol=0.15;
  for(let i=0;i<60*900;i++){ s.step(1/60); if(s.v.rhythm==='vf') break; }
  s.st.vol=0.9; s.compress(true);
  return s;
};
const threeShocks=(s)=>{ for(let k=0;k<3;k++){ s.shock(150); run(s,1); if(s.v.rhythm!=='vf'){ s.st.rhythm='vf'; s.st.arrest=30; } } };
const pOf=(s)=>+s.shock(150).p.toFixed(3);

const plain=arrest(); threeShocks(plain);
const plainP=pOf(plain);

const adr=arrest();
const earlyAdr=adr.pushAdrenaline();      // before three shocks: must be refused
threeShocks(adr);
const adrOk=adr.pushAdrenaline();
const adrMap = +adr.v.map.toFixed(0);
const adrP=pOf(adr);

const amio=arrest(); threeShocks(amio);
const amioOk=amio.pushAmiodarone();
const amioTwice=amio.pushAmiodarone();    // second 300 mg: must be refused
const amioP=pOf(amio);

// the second dose: 150 mg after the fifth shock, and not a third
const late=arrest(); threeShocks(late);
late.pushAmiodarone();
late.shock(150); run(late,1); if(late.v.rhythm!=='vf'){ late.st.rhythm='vf'; late.st.arrest=30; }
late.shock(150); run(late,1); if(late.v.rhythm!=='vf'){ late.st.rhythm='vf'; late.st.arrest=30; }
const secondDose = late.pushAmiodarone();
const thirdDose = late.pushAmiodarone();
const sinus=new Sim(SCENARIOS[0],'drug'); run(sinus,30);
const wrongRhythm=sinus.pushAdrenaline();

console.log(JSON.stringify({secondDose, thirdDose, plainP, adrP, amioP, adrMap, earlyAdr, adrOk, amioOk, amioTwice, wrongRhythm,
  log:amio.log.slice(-3).map(l=>l.text)}));
console.log(JSON.stringify({
  refusedBeforeThirdShock: earlyAdr === false,
  adrenalineGiven: adrOk === true,
  amiodaroneGiven: amioOk === true,
  secondDoseRefused: amioTwice === false,
  refusedInSinus: wrongRhythm === false,
  adrenalineRaisesCompressionPressure: adrMap > 45,
  adrenalineImprovesConversion: adrP > plainP,
  amiodaroneImprovesConversion: amioP > plainP,
  secondAmiodaroneAfterFifth: secondDose === true,
  noThirdAmiodarone: thirdDose === false,
}));
