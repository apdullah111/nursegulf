import puppeteer from 'puppeteer-core';
const B = 'https://apdullah111.github.io/nursegulf';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
const out = {};
for (const w of [360, 390, 1280]) {
  const ctx = await b.createBrowserContext();
  const pg = await ctx.newPage();
  await pg.setViewport({ width: w, height: 800, deviceScaleFactor: 1, isMobile: w < 500, hasTouch: w < 500 });
  await pg.goto(B + '/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
  await new Promise(r => setTimeout(r, 4200));
  const home = await pg.evaluate(() => {
    const box = e => { if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; };
    return { header: box(document.querySelector('header.top .signin-link')), hero: box(document.querySelector('.hero-signin .signin-link')) };
  });
  await pg.goto(B + '/pathways/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
  await new Promise(r => setTimeout(r, 3200));
  const pw = await pg.evaluate(() => {
    const els = [...document.querySelectorAll('button, a')].filter(e => /^Open$/i.test((e.textContent || '').trim()));
    return els.slice(0, 6).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), (e.className || '').toString().slice(0, 24)]; });
  });
  out[w] = { home, pathwaysOpen: pw };
  await ctx.close();
}
console.log(JSON.stringify(out, null, 1));
await b.close();
