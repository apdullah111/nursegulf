import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
for (const route of ['/practice/adult/', '/practice/fundamentals/']) {
  let pg;
  try {
    pg = await b.newPage();
    await pg.setViewport({ width: 390, height: 1000, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await pg.evaluateOnNewDocument(() => localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} })));
    await pg.goto('https://apdullah111.github.io/nursegulf' + route + '?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
    await pg.waitForSelector('label.iv-opt', { timeout: 20000 });
    await sleep(2000);
    const stem = await pg.evaluate(() => document.querySelector('.iv-q, .iv-stem')?.textContent.trim() || '');
    await pg.click('label.iv-opt');
    await sleep(300);
    await pg.click('button.btn.p');
    await sleep(1200);
    const data = await pg.evaluate(() => ({
      pairs: [...document.querySelectorAll('.expl-block.expl-wrong li')].map((li) => ({
        n: parseInt((li.querySelector('.expl-opt')?.textContent || '0').trim(), 10),
        opt: (li.querySelector('.expl-opt')?.textContent || '').replace(/^\d+\.\s*/, '').trim(),
        why: (li.querySelector('.expl-why')?.textContent || '').trim() })),
      right: (document.querySelector('.expl-block.expl-right p')?.textContent || '').trim(),
      opts: [...document.querySelectorAll('label.iv-opt')].map((e) => e.textContent.replace(/^\d+\.\s*/, '').trim()) }));
    out.push({ route, stem, ...data });
    const el = await pg.$('.expl-block.expl-wrong');
    if (el) { await el.screenshot({ path: '/downloads/live-rekey-' + route.split('/')[2] + '.png' }); }
  } catch (e) {
    out.push({ route, error: String(e && e.message || e).slice(0, 120) });
  } finally { if (pg) await pg.close(); }
}
fs.writeFileSync('/tmp/pairs.json', JSON.stringify(out, null, 1));
console.log(JSON.stringify(out.map((x) => ({ route: x.route, err: x.error, pairs: x.pairs ? x.pairs.length : 0 }))));
await b.close();
