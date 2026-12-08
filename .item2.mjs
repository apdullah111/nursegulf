import puppeteer from 'puppeteer-core';
const B = 'https://apdullah111.github.io/nursegulf';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const track of ['nclex', 'gulf']) {
  const pg = await b.newPage();
  await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await pg.evaluateOnNewDocument((t) => localStorage.setItem('ng.store.v2', JSON.stringify({ track: t, answers: {}, mocks: [], mistakes: {} })), track);
  await pg.goto(B + '/practice/?item=nclex-0001&cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
  await sleep(3500);
  const r = await pg.evaluate(() => ({ stem: document.querySelector('.iv-q, .iv-stem')?.textContent.trim().slice(0, 90) || '', body: document.body.textContent.replace(/\s+/g, ' ').slice(0, 120) }));
  console.log(track + ' -> ' + JSON.stringify(r));
  await pg.close();
}
await b.close();
