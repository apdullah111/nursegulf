import { Sim } from '/tmp/engine.mjs';
import { SCENARIOS } from '/tmp/scen.mjs';
const s = new Sim(SCENARIOS[0]); const run = (secs) => { for (let i = 0; i < secs * 60; i++) s.step(1 / 60); };
s.startPump('propofol', 5); run(60);
const holdAt1 = +s.adjustHold('propofol').toFixed(0);
const ce1 = +s.pumps.propofol.ce.toFixed(2), sed1 = +s.v.sedation.toFixed(3);
s.setRate('propofol', 15);
const noteAfterEarly = s.log.filter((l) => l.kind === 'note').slice(-1)[0]?.text || '';
run(60);
const ce2 = +s.pumps.propofol.ce.toFixed(2), sed2 = +s.v.sedation.toFixed(3);
const holdAt2 = +s.adjustHold('propofol').toFixed(0);
run(240); const holdAt6 = +s.adjustHold('propofol').toFixed(0);
s.setRate('propofol', 30);
const notes = s.log.filter((l) => l.kind === 'note' && /interval/.test(l.text)).length;
console.log(JSON.stringify({ holdAt1, holdAt2, holdAt6, ce1, ce2, sed1, sed2, notes, noteAfterEarly }));
console.log(JSON.stringify({
  holdIsFiveMinutes: holdAt1 === 240 && holdAt6 === 0,
  effectLagsTheRate: ce2 < 15,
  sedationRisesWithCe: sed2 > sed1,
  earlyChangeIsRecorded: /inside the 5-minute interval/.test(noteAfterEarly),
  onlyEarlyChangesRecorded: notes === 1,
}));
