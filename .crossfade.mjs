import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pg = await b.newPage();
await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const t0 = Date.now();
await pg.goto('http://localhost:4183/nursegulf/', { waitUntil: 'domcontentloaded', timeout: 40000 });
const marks = [4200, 4400, 4600];
let i = 0;
for (const m of marks) {
  const wait = m - (Date.now() - t0);
  if (wait > 0) await sleep(wait);
  const st = await pg.evaluate(() => {
    const p = document.querySelector('[class*="poster"], .hero-poster, [class*="heart-poster"]');
    const c = document.querySelector('canvas');
    return { poster: p ? { cls: String(p.className).slice(0, 40), op: getComputedStyle(p).opacity } : null, canvas: c ? { w: c.width, h: c.height, op: getComputedStyle(c).opacity } : null };
  });
  console.log('t=' + m + 'ms ' + JSON.stringify(st));
  await pg.screenshot({ path: `/downloads/hero-crossfade-${m}.png` });
}
await b.close();
