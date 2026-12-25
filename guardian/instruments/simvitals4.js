#!/usr/bin/env node
// simvitals4.js - the monitor strip: is the simulated patient actually running?
//
// WHY THIS EXISTS: a simulated patient that freezes is indistinguishable from one that is stable if
// you only look once. This samples the running bay every second for a window.
//
// WHAT IT PROVES, over the window: whether the monitor's values keep changing (the engine is
// ticking), whether the run log keeps gaining entries, whether any sampled vital is blank, and how
// many alarms are lit.
//
// WHAT IT DOES NOT PROVE, and a draft of this instrument got wrong: it cannot report a "clock",
// because this build draws no clock element. The only mm:ss stamps on the page belong to run-log
// entries, which are event times and sit at 0:00 until the next event fires. Reading the first of
// those as a clock produced a false "NOT ADVANCING" verdict on a bay that was running perfectly.
// So the tick is read from the monitor values themselves.
//
// DOES NOT COVER: clinical correctness, whether an alarm should have fired, or the debrief.
//
// USAGE: node simvitals4.js [seconds] [base]     (default 30 seconds)

const { open, sleep } = require('./cdp');

const SECONDS = parseInt(process.argv[2] || '30', 10);
const BASE = (process.argv[3] || 'https://nursegulf.pages.dev').replace(/\/$/, '');

const READ = `(function(){
  const t = (document.body.innerText || '');
  const grab = (label) => {
    const re = new RegExp('(\\\\d+(?:\\\\.\\\\d+)?)\\\\s*' + label.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&'));
    const m = t.match(re);
    return m ? m[1] : null;
  };
  const stamps = [...t.matchAll(/(\\d+:\\d\\d)/g)].map(m => m[1]);
  return JSON.stringify({
    hr: grab('HR'), spo2: grab('SpO'), map: grab('MAP'), rr: grab('RR'), temp: grab('°C'), lactate: grab('Lactate'),
    log_entries: stamps.length,
    last_stamp: stamps.length ? stamps[stamps.length - 1] : null,
    alarms: (t.match(/below target|Tachycardia|Tachypnoea|Bradycardia/g) || []).length,
    clock_elements: [...document.querySelectorAll('[class*=clock],[class*=elapsed]')].length
  });
})()`;

(async () => {
  const page = await open({ profile: '/tmp/ng/prof-simvitals' });
  const t0 = Date.now();
  try {
    await page.nav(`${BASE}/sim/?cb=${Date.now()}`, 9000);
    const began = await page.ev(`(function(){
      const b=[...document.querySelectorAll('button')].find(x=>/begin scenario/i.test(x.textContent||''));
      if(!b) return null; const q=b.getBoundingClientRect(); return {x:q.x+q.width/2,y:q.y+q.height/2};
    })()`);
    if (began) { await page.tap(began.x, began.y); await sleep(4000); }
    const entry = await page.ev('(function(){const s=[...document.scripts].map(x=>x.src).filter(Boolean).find(x=>/index-/.test(x));return (s||"").split("/").pop()})()');
    console.log(`entry ${entry}  ${BASE}/sim/  began ${began ? 'yes' : 'NO - no Begin scenario button found'}  390x844 DPR2 cold`);

    const seen = new Set();
    let blank = 0, samples = 0, log0 = null, logN = null, clockEls = null, alarms0 = null;
    for (let i = 0; i < SECONDS; i++) {
      const s = JSON.parse(await page.ev(READ));
      samples++;
      if (log0 === null) { log0 = s.log_entries; alarms0 = s.alarms; }
      logN = s.log_entries;
      clockEls = s.clock_elements;
      const key = [s.hr, s.spo2, s.map, s.rr, s.temp, s.lactate].join('/');
      seen.add(key);
      const missing = ['hr', 'spo2', 'map', 'rr', 'temp', 'lactate'].filter((k) => s[k] === null);
      if (missing.length) blank++;
      console.log(`t+${String(i).padStart(2)}s  HR ${s.hr || '--'}  SpO2 ${s.spo2 || '--'}  MAP ${s.map || '--'}  RR ${s.rr || '--'}  T ${s.temp || '--'}  Lac ${s.lactate || '--'}  alarms ${s.alarms}  log ${s.log_entries} entries, last ${s.last_stamp || '--'}${missing.length ? '  MISSING ' + missing.join(',') : ''}`);
      await sleep(1000);
    }
    const verdict = seen.size > 1 ? 'ticking' : 'FROZEN - every sample identical';
    console.log(`verdict: ${samples} samples in ${Math.round((Date.now() - t0) / 1000)}s; ${seen.size} distinct vital sets, engine ${verdict}; run log ${log0} -> ${logN} entries; alarms ${alarms0} -> ${(JSON.parse(await page.ev(READ))).alarms}; ${blank} of ${samples} samples had a missing vital`);
    console.log(`clock: ${clockEls} element(s) match a clock class. This instrument does not report a clock: a draft read the first run-log stamp as one and called a running bay frozen. The tick is read from the monitor values, which is what the verdict above uses.`);
  } finally {
    await page.close();
  }
  console.log('DOES NOT COVER: clinical correctness, alarm logic, or the debrief. The monitor only, and only for the window given.');
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
