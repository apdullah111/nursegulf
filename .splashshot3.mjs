import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'] });
const pg = await b.newPage();
await pg.setViewport({ width: 360, height: 640, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await pg.goto('https://apdullah111.github.io/nursegulf/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
for (const t of [700, 1400]) {
  await new Promise(r => setTimeout(r, t === 700 ? 700 : 700));
  const on = await pg.evaluate(() => { const e = document.querySelector('#ng-intro'); return e ? getComputedStyle(e).display + '|' + getComputedStyle(e).opacity : 'absent'; });
  await pg.screenshot({ path: `/downloads/splash-live-${t}.png` });
  console.log(t, on);
}
await b.close();
