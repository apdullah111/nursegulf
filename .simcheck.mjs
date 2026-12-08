import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pg = await b.newPage();
await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await pg.goto('https://apdullah111.github.io/nursegulf/sim/?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(4000);
const out = await pg.evaluate(() => ({
  give: !!document.querySelector('.sim-give'),
  catStrip: !!document.querySelector('.sim-cats, .sim-cat-strip, [class*="cat"]'),
  destRow: !!document.querySelector('[class*="dest"]'),
  shelf: !!document.querySelector('[class*="shelf"]'),
  classes: [...new Set([...document.querySelectorAll('[class*="sim-"]')].map((e) => e.className.split(' ').find((c) => c.startsWith('sim-'))))].slice(0, 14)
}));
console.log(JSON.stringify(out));
await pg.screenshot({ path: '/downloads/live-sim-390.png' });
await b.close();
