import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pg = await b.newPage();
await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await pg.goto('http://localhost:4182/nursegulf/sim/', { waitUntil: 'domcontentloaded', timeout: 40000 });
await pg.waitForSelector('.sim-give', { timeout: 20000 });
const begin = await pg.evaluateHandle(() => [...document.querySelectorAll('button')].find((x) => /^Begin$/i.test(x.textContent.trim())));
await begin.asElement().click();
await sleep(3000);
const chips = await pg.evaluate(() => [...document.querySelectorAll('[class*="chip"], .sim-alarm, [class*="alarm"]')].map((e) => ({
  t: e.textContent.trim().slice(0, 24), cls: String(e.className).slice(0, 40),
  color: getComputedStyle(e).color, border: getComputedStyle(e).borderColor })).slice(0, 8));
console.log('chips: ' + JSON.stringify(chips));
await pg.screenshot({ path: '/downloads/local-sim-alarms.png' });
await b.close();
