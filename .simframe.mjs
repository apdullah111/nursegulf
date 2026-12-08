import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const pg = await b.newPage();
await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await pg.goto('https://apdullah111.github.io/nursegulf/sim/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 45000 });
try {
  await pg.waitForSelector('.sim-give', { timeout: 15000 });
  console.log('sim-give element present');
} catch { console.log('sim-give not found within 15s'); }
await new Promise((r) => setTimeout(r, 2500));
const info = await pg.evaluate(() => ({
  give: !!document.querySelector('.sim-give'),
  giveText: document.querySelector('.sim-give')?.textContent.trim().slice(0, 40) || '',
  simClasses: [...new Set([...document.querySelectorAll('[class*="sim-"]')].map((e) => String(e.className).split(' ').find((c) => c.startsWith('sim-'))))].slice(0, 12),
  bodyText: document.body.textContent.replace(/\s+/g, ' ').slice(0, 160),
}));
console.log(JSON.stringify(info));
await pg.screenshot({ path: '/downloads/live-sim-cupboard-390.png' });
await b.close();
