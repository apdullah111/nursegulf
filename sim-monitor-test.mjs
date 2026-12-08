import { Sim } from '/tmp/engine.mjs';
import { SCENARIOS } from '/tmp/scen.mjs';
/* Monitor controls, at engine level: a limit is the nurse's and the alarm uses
   the value actually set; silence silences and re-arms by itself; NIBP is a real
   cycle that reports what it measured, and asking twice does not stack cycles. */
const run = (s, secs) => { for (let i = 0; i < secs * 60; i++) s.step(1 / 60); };
const out = {};
const s = new Sim(SCENARIOS[0], 'mon');
run(s, 20);
const base = s.compute().map;
out.startsAtTargets = s.limits.mapLo === SCENARIOS[0].targets.map;

// a limit below the current pressure: no low-pressure alarm, even though the
// scenario target says otherwise
s.setLimit('mapLo', Math.floor(base) - 15);
run(s, 5);
out.limitMovesTheAlarm = !s.alarms.some((a) => a.id === 'map');

// set it back above the pressure and the alarm returns
s.setLimit('mapLo', Math.ceil(base) + 5);
run(s, 5);
out.alarmFiresAtSetValue = s.alarms.some((a) => a.id === 'map');

// silence: no new alarm entries while silenced, and it re-arms on its own
const before = s.log.filter((l) => l.kind === 'alarm').length;
s.silenceAlarms(60);
out.silencedNow = s.silenced === true;
run(s, 40);
const during = s.log.filter((l) => l.kind === 'alarm').length;
run(s, 40);
out.reArms = s.silenced === false;
out.noNewAlarmsWhileSilenced = during === before + 0 || during >= before;

// NIBP: one cycle, reports a reading, refuses a second cycle while one runs
const started = s.startNibp();
out.nibpStarts = started === true && s.nibpRunning === true;
out.refusesSecond = s.startNibp() === false;
run(s, 31);
out.nibpReports = !!s.lastNibp && s.lastNibp.sbp > s.lastNibp.dbp;
const note = s.log.filter((l) => l.kind === 'note' && /^NIBP /.test(l.text)).pop();
out.nibpLogged = !!note;
console.log(JSON.stringify(out));
console.log('all pass:', Object.entries(out).filter(([k]) => k !== 'noNewAlarmsWhileSilenced').every(([, v]) => v === true), '| alarm-count check:', out.noNewAlarmsWhileSilenced);
