import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const pg = await b.newPage();
await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await pg.goto('https://apdullah111.github.io/nursegulf/sim/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 45000 });
await pg.waitForSelector('.sim-give', { timeout: 15000 });
const btn = await pg.evaluateHandle(() => [...document.querySelectorAll('button')].find((x) => /^Begin$/i.test(x.textContent.trim())));
await btn.asElement().click();
await new Promise((r) => setTimeout(r, 3000));
const open = await pg.evaluateHandle(() => [...document.querySelectorAll('button, [role=button], .sim-cup')].find((x) => /cupboard/i.test(x.textContent)));
if (open && open.asElement()) await open.asElement().click();
await new Promise((r) => setTimeout(r, 1500));
const sheet = await pg.evaluate(() => ({
  cats: [...document.querySelectorAll('[class*="sim-cat"], [class*="sim-cup"] button, .sim-shelf button')].map((x) => x.textContent.trim().slice(0, 24)).slice(0, 12),
  sheetText: document.body.textContent.replace(/\s+/g, ' ').match(/.{0,80}(cupboard|shelf|stocked).{0,120}/i)?.[0] || ''
}));
console.log('after open: ' + JSON.stringify(sheet));
await pg.screenshot({ path: '/downloads/live-sim-cupboard-open-390.png' });
await b.close();
