#!/usr/bin/env node
// measure.js - what a visitor actually gets, in visible characters, per route.
//
// WHY THIS EXISTS: the pair that matters for crawlability is the served HTML against the rendered
// page. nojs.js gives the first; this gives the second, on the same routes, so the two can be put
// side by side. A gap between them is the amount of content that only exists after JavaScript runs.
//
// WHAT IT PROVES: for each route, the visible character count of the rendered DOM at 390x844 DPR2
// cold, plus console errors, failed requests and 4xx/5xx, and the entry bundle serving it.
//
// DOES NOT COVER: whether the text is right, layout, images, or crawler behaviour. Character counts
// only. A route that fails to render reports its error rather than a count.
//
// USAGE: node measure.js [base] [route ...]
//   default routes: /exam/ /sim/ /learn/adult/ /interview/

const { open, sleep } = require('./cdp');

const BASE = (process.argv[2] || 'https://nursegulf.pages.dev').replace(/\/$/, '');
const ROUTES = process.argv.length > 3 ? process.argv.slice(3) : ['/exam/', '/sim/', '/learn/adult/', '/interview/'];

(async () => {
  const page = await open({ profile: '/tmp/ng/prof-measure' });
  const stamp = new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z';
  let entry = null;
  try {
    for (const route of ROUTES) {
      const errs = [];
      await page.send('Runtime.enable');
      await page.ev('window.__errs=[];window.addEventListener("error",e=>window.__errs.push(String(e.message||e)));(function(){const ce=console.error;console.error=function(){try{window.__errs.push([...arguments].map(String).join(" "))}catch(_){};return ce.apply(console,arguments)}})()');
      const url = `${BASE}${route}?cb=${Date.now()}`;
      await page.nav(url, 8000);
      // the intro splash is on the home frame only, but tap it if this route shows it
      const body = await page.ev('document.body.innerText || ""');
      if (body.includes('TAP ANYWHERE')) {
        await page.tap(195, 422);
        await sleep(1500);
        await page.nav(url, 7000);
      }
      const chars = await page.ev('(document.body.innerText || "").replace(/\\s+/g," ").trim().length');
      const consoleErrs = await page.ev('JSON.stringify(window.__errs || [])');
      entry = await page.ev('(function(){const s=[...document.scripts].map(x=>x.src).filter(Boolean).find(x=>/index-/.test(x));return (s||"").split("/").pop()})()');
      const bad = await page.ev('performance.getEntriesByType("resource").filter(r=>r.responseStatus>=400).length');
      console.log(`${route.padEnd(16)} rendered visible chars ${String(chars).padStart(5)}  console errors ${JSON.parse(consoleErrs).length}  4xx/5xx ${bad}`);
      if (JSON.parse(consoleErrs).length) console.log(`   errors: ${consoleErrs}`);
    }
    console.log(`entry ${entry}  ${BASE}  390x844 DPR2 cold  read ${stamp}`);
  } finally {
    await page.close();
  }
  console.log('DOES NOT COVER: correctness of the text, layout, images, or crawler behaviour. Character counts only, never subtracted from byte counts.');
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
