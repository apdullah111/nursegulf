import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const route of ['/practice/adult/', '/practice/fundamentals/']) {
  const pg = await b.newPage();
  await pg.setViewport({ width: 390, height: 900, isMobile: true, hasTouch: true });
  await pg.evaluateOnNewDocument(() => localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} })));
  await pg.goto('http://localhost:4181/nursegulf' + route, { waitUntil: 'networkidle2', timeout: 60000 });
  await sleep(2500);
  for (let k = 0; k < 2; k++) {
    const stem = await pg.evaluate(() => document.querySelector('.iv-q, .iv-stem')?.textContent.trim() || '');
    await pg.click('label.iv-opt'); await sleep(250); await pg.click('button.btn.p'); await sleep(900);
    const out = await pg.evaluate(() => ({
      pairs: [...document.querySelectorAll('.expl-block.expl-wrong li')].map((li) => ({ opt: li.querySelector('.expl-opt')?.textContent.trim() || '', why: li.querySelector('.expl-why')?.textContent.trim() || '' })),
      right: document.querySelector('.expl-block.expl-right p')?.textContent.trim().slice(0, 80) || '' }));
    console.log(JSON.stringify({ route, stem, ...out }));
    await pg.click('button.btn.p'); await sleep(1000);
  }
  await pg.close();
}
await b.close();
