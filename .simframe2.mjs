import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const pg = await b.newPage();
await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await pg.goto('https://apdullah111.github.io/nursegulf/sim/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 45000 });
await pg.waitForSelector('.sim-give', { timeout: 15000 });
const btn = await pg.evaluateHandle(() => [...document.querySelectorAll('button')].find((x) => /^Begin$/i.test(x.textContent.trim())));
if (btn) await btn.asElement().click();
else console.log('no Begin button');
await new Promise((r) => setTimeout(r, 3500));
const info = await pg.evaluate(() => {
  const g = document.querySelector('.sim-give');
  const r = g ? g.getBoundingClientRect() : null;
  return { give: !!g, visible: r ? (r.width > 0 && r.height > 0) : false, rect: r ? [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] : null, text: document.querySelector('.sim-give')?.textContent.trim().slice(0, 30) || '', cats: [...document.querySelectorAll('[class*="sim-cat"], [class*="sim-cup"]')].length };
});
console.log(JSON.stringify(info));
await pg.screenshot({ path: '/downloads/live-sim-room-390.png' });
await b.close();
