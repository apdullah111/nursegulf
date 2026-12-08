import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pg = await b.newPage();
await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await pg.goto('https://apdullah111.github.io/nursegulf/sim/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
await pg.waitForSelector('.sim-give', { timeout: 20000 });
const begin = await pg.evaluateHandle(() => [...document.querySelectorAll('button')].find((x) => /^Begin$/i.test(x.textContent.trim())));
await begin.asElement().click();
await sleep(3000);
const open = await pg.evaluateHandle(() => [...document.querySelectorAll('button, [role=button]')].find((x) => /cupboard/i.test(x.textContent)));
if (open && open.asElement()) await open.asElement().click();
await sleep(1500);
const sheet = await pg.evaluate(() => ({
  buttons: [...document.querySelectorAll('button')].map((e) => ({ t: e.textContent.trim().slice(0, 26), w: Math.round(e.getBoundingClientRect().width), h: Math.round(e.getBoundingClientRect().height), cls: String(e.className).slice(0, 26) })).filter((x) => x.w > 0).slice(0, 14),
  text: document.body.textContent.replace(/\s+/g, ' ').slice(0, 200) }));
console.log('SHEET ' + JSON.stringify(sheet.buttons));
await pg.screenshot({ path: '/downloads/sim55-gate3-cupboard.png' });
await b.close();
