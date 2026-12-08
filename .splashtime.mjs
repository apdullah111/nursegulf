import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage();
await pg.setViewport({ width: 360, height: 640, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const t0 = Date.now();
await pg.goto('https://apdullah111.github.io/nursegulf/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
const rows = [];
for (let i = 0; i < 6; i++) {
  await pg.screenshot({ path: `/downloads/splash-t${i}.png` });
  const st = await pg.evaluate(() => {
    const e = document.querySelector('#ng-intro');
    return e ? { present: true, display: getComputedStyle(e).display, op: getComputedStyle(e).opacity, removed: false } : { present: false };
  });
  rows.push({ ms: Date.now() - t0, ...st });
  await new Promise(r => setTimeout(r, 250));
}
console.log(JSON.stringify(rows));
await b.close();
