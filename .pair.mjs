import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const route of ['/practice/adult/', '/practice/']) {
  const pg = await b.newPage();
  await pg.setViewport({ width: 390, height: 900, isMobile: true, hasTouch: true });
  await pg.evaluateOnNewDocument(() => localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} })));
  await pg.goto('https://apdullah111.github.io/nursegulf' + route + '?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
  await sleep(2800);
  for (let k = 0; k < 3; k++) {
    const stem = await pg.evaluate(() => document.querySelector('.iv-q, .iv-stem')?.textContent.trim() || '');
    const opts = await pg.evaluate(() => [...document.querySelectorAll('label.iv-opt')].map((e) => e.textContent.trim().replace(/^\d+\./, '').trim()));
    await pg.click('label.iv-opt'); await sleep(250); await pg.click('button.btn.p'); await sleep(900);
    const pairs = await pg.evaluate(() => [...document.querySelectorAll('.expl-block.expl-wrong li')].map((li) => ({ opt: li.querySelector('.expl-opt')?.textContent.trim() || '', why: li.querySelector('.expl-why')?.textContent.trim() || '' })));
    console.log(JSON.stringify({ route, stem, opts, pairs }));
    const next = await pg.$('button.btn.p');
    await next.click(); await sleep(1200);
  }
  await pg.close();
}
await b.close();
