import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
for (const route of ['/practice/adult/', '/practice/fundamentals/', '/practice/maternal-child/']) {
  const pg = await b.newPage();
  await pg.setViewport({ width: 390, height: 1000, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await pg.evaluateOnNewDocument(() => localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} })));
  await pg.goto('https://apdullah111.github.io/nursegulf' + route + '?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 45000 });
  await pg.waitForSelector('label.iv-opt', { timeout: 20000 });
  await sleep(1500);
  for (let k = 0; k < 2; k++) {
    const stem = await pg.evaluate(() => document.querySelector('.iv-q, .iv-stem')?.textContent.trim() || '');
    await pg.click('label.iv-opt'); await sleep(250); await pg.click('button.btn.p'); await sleep(1000);
    const pairs = await pg.evaluate(() => [...document.querySelectorAll('.expl-block.expl-wrong li')].map((li) => ({
      n: parseInt((li.querySelector('.expl-opt')?.textContent || '').trim(), 10),
      opt: (li.querySelector('.expl-opt')?.textContent || '').replace(/^\d+\.\s*/, '').trim(),
      why: (li.querySelector('.expl-why')?.textContent || '').trim() })));
    const right = await pg.evaluate(() => document.querySelector('.expl-block.expl-right p')?.textContent.trim() || '');
    out.push({ route, stem, right, pairs });
    if (k === 0) { const el = await pg.$('.expl-block.expl-wrong'); if (el) { await el.scrollIntoView(); await sleep(250); await el.screenshot({ path: `/downloads/live-rekey-${route.split('/')[2]}.png` }); } }
    await pg.click('button.btn.p'); await sleep(1200);
  }
  await pg.close();
}
fs.writeFileSync('/tmp/pairs.json', JSON.stringify(out, null, 1));
console.log('collected ' + out.length);
await b.close();
