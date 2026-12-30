#!/usr/bin/env node
// credlong.js - what the main thread is actually doing on a route, measured.
//
// WHY: /credits/ takes 4.5-5.6 s to become usable on a throttled phone with 8-9 long tasks, and the
// question is which code owns that blocking. Reading the source and guessing is how the wrong import
// got blamed for a week; this attributes blocking to script and function by sampling the CPU profile
// during the load and intersecting the samples with the long-task windows the browser reported.
//
// HOW: CDP Profiler at 1 ms sampling, the board's throttled profile (390x844 DPR2, CPU 4x, 1.6/0.75
// Mbps, 150 ms RTT, cold cache), longtask entries from a buffered PerformanceObserver, and an alignment
// between the profile clock and performance.now() taken at the same instant. Each sample that falls
// inside a long-task window is charged to its function; blocking time is duration-50 ms per task.
//
// WHAT IT CANNOT SAY: why a function ran (it reports where the time went, not the call path), and a
// function that blocks on a synchronous network read appears as the code that issued the read.
//
// usage: node credlong.js <url> [runs] [--json]
const { open } = require('./cdp');

const url = process.argv[2];
const runs = Number(process.argv[3] || 2);
const asJson = process.argv.includes('--json');
if (!url) {
  console.error('usage: node credlong.js <url> [runs]');
  process.exit(2);
}

const samples0 = (p) => (p.samples && p.samples.length ? p.samples[p.samples.length - 1] : 0);

const OBS = `window.__lt=[];
try{new PerformanceObserver(function(l){var e=l.getEntries();for(var i=0;i<e.length;i++){window.__lt.push({s:Math.round(e[i].startTime),d:Math.round(e[i].duration),n:e[i].name,a:(e[i].attribution||[]).map(function(x){return {t:x.containerType,s:x.containerSrc,id:x.containerId};})});}}).observe({type:"longtask",buffered:true});}catch(e){}`;

async function oneRun(i) {
  const page = await open({ profile: '/tmp/ng/prof-long-' + Date.now() + '-' + i, w: 390, h: 844, dpr: 2, port: 9570 + i });
  await page.send('Network.enable', {});
  await page.send('Network.setCacheDisabled', { cacheDisabled: true });
  await page.send('Network.emulateNetworkConditions', {
    offline: false, latency: 150,
    downloadThroughput: Math.round((1.6 * 1000 * 1000) / 8),
    uploadThroughput: Math.round((750 * 1000) / 8), connectionType: 'cellular3g',
  });
  await page.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: OBS });
  await page.send('Profiler.enable', {});
  await page.send('Profiler.setSamplingInterval', { interval: 1000 });
  await page.send('Profiler.start', {});
  await page.nav(url, 45000);
  await new Promise((r) => setTimeout(r, 2500));
  // Read performance.now() and stop the profile in the same breath, so the two clocks can be aligned.
  const nowMs = Number(await page.ev('String(performance.now())'));
  const prof = await page.send('Profiler.stop', {});
  const loaf = JSON.parse(await page.ev('JSON.stringify(window.__loaf||[])'));
  const lt = JSON.parse(await page.ev('JSON.stringify(window.__lt||[])'));
  const nav = JSON.parse(await page.ev('JSON.stringify((function(){var n=performance.getEntriesByType("navigation")[0]||{};return {dcl:Math.round(n.domContentLoadedEventEnd||0),load:Math.round(n.loadEventEnd||0),bytes:(function(){var r=performance.getEntriesByType("resource"),b=0;for(var i=0;i<r.length;i++)b+=(r[i].transferSize||0);return b;})()};})())'));
  await page.close();

  const profile = prof.profile;
  // THE PROFILE'S samples ARE NODE IDS, NOT TIMESTAMPS (found 27 December 2026, after two runs reported
  // "47 s sampled, 0 ms inside a long task"). The clock lives in timeDeltas, in microseconds, one per
  // sample. Time is therefore accumulated from the deltas and anchored to performance.now() read just
  // before Profiler.stop: the end of the delta run is that instant.
  const totalUs = (profile.timeDeltas || []).reduce((a, b) => a + b, 0);
  const windows = lt.map((t) => ({ from: t.s, to: t.s + t.d }));
  const blocking = lt.reduce((a, t) => a + Math.max(0, t.d - 50), 0);

  const byId = new Map();
  for (const n of profile.nodes) {
    const cf = n.callFrame || {};
    byId.set(n.id, { fn: cf.functionName || '(anonymous)', url: (cf.url || '').replace(/^https?:\/\/[^/]+/, ''), line: (cf.lineNumber ?? -1) + 1, col: (cf.columnNumber ?? -1) + 1 });
  }
  const samples = profile.samples || [];
  const deltas = profile.timeDeltas || [];
  const acc = new Map();
  let inTask = 0, total = 0, cumUs = 0;
  for (let k = 0; k < samples.length; k++) {
    cumUs += deltas[k] || 0;
    const tMs = nowMs - (totalUs - cumUs) / 1000;
    const dt = (deltas[k] || 0) / 1000;
    total += dt;
    const w = windows.find((x) => tMs >= x.from && tMs <= x.to);
    if (!w) continue;
    inTask += dt;
    const meta = byId.get(samples[k]) || { fn: '(unknown)', url: '', line: 0 };
    const key = `${meta.url}|${meta.fn}|${meta.line}`;
    const cur = acc.get(key) || { ...meta, ms: 0 };
    cur.ms += dt;
    acc.set(key, cur);
  }
  // PER LONG TASK, not only in aggregate: the question is which task owns what, so each window carries
  // its own ranked functions and its own blocking time (duration - 50 ms).
  const perTask = windows.map((w, idx) => ({ idx, start: Math.round(w.from), dur: Math.round(w.to - w.from), blocking: Math.round(Math.max(0, (w.to - w.from) - 50)), fn: new Map() }));
  {
    let cum2 = 0;
    for (let k = 0; k < samples.length; k++) {
      cum2 += deltas[k] || 0;
      const t = nowMs - (totalUs - cum2) / 1000;
      const w = perTask.find((x) => t >= x.start && t <= x.start + x.dur);
      if (!w) continue;
      const meta = byId.get(samples[k]) || { fn: '(unknown)', url: '', line: 0 };
      const key = `${meta.url}|${meta.fn}|${meta.line}:${meta.col}`;
      const cur = w.fn.get(key) || { ...meta, ms: 0 };
      cur.ms += (deltas[k] || 0) / 1000;
      w.fn.set(key, cur);
    }
  }
  const tasks = perTask
    .map((w) => ({ start: w.start, dur: w.dur, blocking: w.blocking, top: [...w.fn.values()].sort((a, b) => b.ms - a.ms).slice(0, 3).map((x) => ({ ...x, ms: Math.round(x.ms) })) }))
    .sort((a, b) => b.blocking - a.blocking);
  const named = {};
  for (const v of acc.values()) {
    if (v.line === 180 && v.col === 63380) named.scan = (named.scan || 0) + v.ms;
    if (v.line === 180 && v.col === 163556) named.navHeight = (named.navHeight || 0) + v.ms;
    if (v.line === 180 && v.col === 63298) named.scanInner = (named.scanInner || 0) + v.ms;
  }
  const top = [...acc.values()].sort((a, b) => b.ms - a.ms).slice(0, 12);
  return {
    loaf,
    lcpWindows: lt.length,
    blocking: Math.round(blocking),
    longtasks: lt.map((t) => t.d),
    inTaskMs: Math.round(inTask),
    totalSampledMs: Math.round(total),
    nav,
    named: Object.fromEntries(Object.entries(named).map(([k, v]) => [k, Math.round(v)])),
    top: top.map((t) => ({ ...t, ms: Math.round(t.ms), share: blocking ? +(100 * t.ms / blocking).toFixed(1) : 0 })),
    tasks,
  };
}

(async () => {
  const results = [];
  for (let i = 0; i < runs; i++) results.push(await oneRun(i));
  if (asJson) {
    console.log(JSON.stringify(results, null, 1));
    return;
  }
  for (const [i, r] of results.entries()) {
    console.log(`RUN ${i + 1}  ${url}`);
    console.log(`  long tasks ${r.lcpWindows}: ${r.longtasks.join(', ')} ms   total blocking ${r.blocking} ms`);
    console.log(`  sampled ${r.totalSampledMs} ms of main thread, ${r.inTaskMs} ms of it inside long tasks`);
    const loaf = r.loaf || [];
    if (loaf.length) {
      console.log('  LoAF: each long task, its render/layout start, and the scripts that ran inside it');
      for (const e of loaf.sort((a, b) => b.blocking - a.blocking).slice(0, 4)) {
        console.log(`    task at ${e.start} ms, ${e.dur} ms (blocking ${e.blocking} ms; render starts at +${e.renderStart} ms, style+layout at +${e.styleLayoutStart} ms):`);
        for (const sc of e.scripts) console.log(`        ${String(sc.dur).padStart(5)} ms  forcedStyleLayout ${String(sc.forcedSL).padStart(4)} ms  ${sc.url}:${sc.char}  ${sc.fn}  [${sc.invoker}]`);
      }
    } else { console.log('  LoAF: NOT-RUN (no long-animation-frame entries)'); }
    console.log('  the three heaviest long tasks, with what ran inside each:');
    for (const t of r.tasks.slice(0, 3)) {
      console.log(`    task at ${t.start} ms, ${t.dur} ms (blocking ${t.blocking} ms):`);
      for (const f of t.top) console.log(`        ${String(f.ms).padStart(5)} ms  ${f.url || '(program/inline)'}:${f.line}:${f.col}  ${f.fn}`);
    }
    console.log(`  REVEAL-SCAN ${r.named.scan || 0} ms  |  scanInner ${r.named.scanInner || 0} ms  |  navHeight(vt) ${r.named.navHeight || 0} ms  (self time inside long tasks, all tasks)`);
    console.log('  top functions by time inside long tasks, all tasks together:');
    for (const t of r.top) console.log(`    ${String(t.ms).padStart(6)} ms  ${String(t.share).padStart(5)}%  ${t.url || '(inline)'}:${t.line}:${t.col}  ${t.fn}`);
  }
})();
