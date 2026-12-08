import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const pg = await b.newPage();
await pg.setViewport({ width: 390, height: 1000, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await pg.evaluateOnNewDocument(() => localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} })));
await pg.goto('https://apdullah111.github.io/nursegulf/practice/adult/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
await pg.waitForSelector('label.iv-opt', { timeout: 20000 });
await sleep(2000);
for (let k = 0; k < 4; k++) {
  const opts = await pg.evaluate(() => [...document.querySelectorAll('label.iv-opt')].map((e) => e.textContent.replace(/^\d+\.\s*/, '').trim()));
  await pg.click('label.iv-opt'); await sleep(250); await pg.click('button.btn.p'); await sleep(900);
  const pairs = await pg.evaluate(() => [...document.querySelectorAll('.expl-block.expl-wrong li')].map((li) => ({
    n: parseInt((li.querySelector('.expl-opt')?.textContent || '0').trim(), 10),
    opt: (li.querySelector('.expl-opt')?.textContent || '').replace(/^\d+\.\s*/, '').trim(),
    why: (li.querySelector('.expl-why')?.textContent || '').trim() })));
  out.push({ opts, pairs });
  if (k === 0) { const el = await pg.$('.expl-block.expl-wrong'); if (el) await el.screenshot({ path: '/downloads/live-shuffle-sample.png' }); }
  await pg.click('button.btn.p'); await sleep(1100);
}
fs.writeFileSync('/tmp/shuf.json', JSON.stringify(out));
console.log('collected ' + out.length);
await b.close();
