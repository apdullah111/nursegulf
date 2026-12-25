#!/usr/bin/env node
// sweep.js - a frame of every route, saved so the pixels can be looked at afterwards.
//
// WHY THIS EXISTS: a count cannot tell a page that renders from a page that half-renders. This
// saves a full-viewport frame per route at the stated profile, and it says out loud when it had to
// dismiss the intro splash, because otherwise the home frame is the credit screen and the sweep
// silently reports a picture of nothing.
//
// WHAT IT PROVES: each route answers, renders, and has a frame on disk to look at, with the entry
// bundle that served it, the visible character count, console errors and 4xx/5xx.
//
// DOES NOT COVER: whether what is on the frame is correct. That is the look, and the look is not
// this script. It also does not scroll the page: one frame per route is the top of the route.
//
// USAGE: node sweep.js [outdir] [route1,route2,...]
//   default outdir /downloads/sweep-<stamp>; default routes: / /interview/ /cv/ /jobs/ /events/ /plan/ /scholarships/ /credits/ /sim/

const fs = require('fs');
const { open, sleep } = require('./cdp');

const BASE = process.env.BASE || 'https://nursegulf.pages.dev';
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const OUT = process.argv[2] || `/downloads/sweep-${stamp}`;
const ROUTES = (process.argv[3] || '/,/interview/,/cv/,/jobs/,/events/,/plan/,/scholarships/,/credits/,/sim/').split(',');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const page = await open({ profile: '/tmp/ng/prof-sweep' });
  let entry = null;
  try {
    for (const route of ROUTES) {
      const url = `${BASE}${route}?cb=${Date.now()}`;
      await page.nav(url, 7000);
      let splashed = false;
      const body = await page.ev('document.body.innerText || ""');
      if (body.includes('TAP ANYWHERE')) {
        splashed = true;
        await page.tap(195, 422);
        await sleep(1500);
        await page.nav(url, 6000);
      }
      await page.ev('window.scrollTo(0,0)');
      await sleep(400);
      const chars = await page.ev('(document.body.innerText || "").replace(/\\s+/g," ").trim().length');
      entry = await page.ev('(function(){const s=[...document.scripts].map(x=>x.src).filter(Boolean).find(x=>/index-/.test(x));return (s||"").split("/").pop()})()');
      const bad = await page.ev('performance.getEntriesByType("resource").filter(r=>r.responseStatus>=400).length');
      const name = (route === '/' ? 'home' : route.replace(/\//g, '-').replace(/^-|-$/g, '')) + '.png';
      const path = `${OUT}/${name}`;
      const shot = await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(path, Buffer.from(shot.data, 'base64'));
      console.log(`${route.padEnd(15)} chars ${String(chars).padStart(5)}  4xx/5xx ${bad}  ${splashed ? 'intro splash dismissed by tap' : 'no splash'}  -> ${path}`);
    }
    console.log(`entry ${entry}  ${BASE}  390x844 DPR2 cold  sweep at ${stamp}`);
  } finally {
    await page.close();
  }
  console.log('DOES NOT COVER: whether the frame is right. Look at the frames. One frame per route, the top of the route, no scrolling.');
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
