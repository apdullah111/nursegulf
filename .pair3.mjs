import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const run = async (route, file) => {
  const pg = await b.newPage();
  await pg.setViewport({ width: 390, height: 1000, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await pg.evaluateOnNewDocument(() => localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} })));
  await pg.goto('https://apdullah111.github.io/nursegulf' + route + '?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
  await sleep(2800);
  const stem = await pg.evaluate(() => document.querySelector('.iv-q, .iv-stem')?.textContent.trim() || '');
  await pg.click('label.iv-opt'); await sleep(300); await pg.click('button.btn.p'); await sleep(1000);
  const pairs = await pg.evaluate(() => [...document.querySelectorAll('.expl-block.expl-wrong li')].map((li) => li.querySelector('.expl-opt')?.textContent.trim() + ' || ' + li.querySelector('.expl-why')?.textContent.trim()));
  const el = await pg.$('.expl-block.expl-wrong');
  if (el) { await el.scrollIntoView(); await sleep(300); await el.screenshot({ path: file }); }
  console.log(JSON.stringify({ route, stem, pairs }));
  await pg.close();
};
await run('/practice/adult/', '/downloads/live-wrong-opts-adult.png');
await run('/practice/fundamentals/', '/downloads/live-wrong-opts-fund.png');
await b.close();
