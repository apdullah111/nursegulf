import puppeteer from 'puppeteer-core';
const B = 'https://apdullah111.github.io/nursegulf';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = async () => { const pg = await b.newPage(); await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true }); await pg.evaluateOnNewDocument(() => localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} }))); return pg; };
let pg = await page();
await pg.goto(B + '/practice/?item=nclex-0001&cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
await sleep(3500);
console.log('item=nclex-0001 stem: ' + (await pg.evaluate(() => document.querySelector('.iv-q, .iv-stem')?.textContent.trim().slice(0, 110) || '(none)')));
await pg.goto(B + '/practice/?item=nclex-9999&cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
await sleep(3000);
console.log('item=nclex-9999: ' + (await pg.evaluate(() => document.body.textContent.replace(/\s+/g, ' ').match(/No question with the id[^.]{0,40}/)?.[0] || 'no message')));
await pg.close();
for (const [route, label] of [['/progress/', 'first ten'], ['/mistakes/', 'start practising']]) {
  pg = await page();
  await pg.goto(B + route + '?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
  await sleep(3000);
  const btn = await pg.evaluateHandle((l) => [...document.querySelectorAll('button, a')].find((x) => new RegExp(l, 'i').test(x.textContent)), label === 'first ten' ? 'first ten' : 'Start practising');
  const found = await pg.evaluate((l) => !![...document.querySelectorAll('button, a')].find((x) => new RegExp(l, 'i').test(x.textContent)), label === 'first ten' ? 'first ten' : 'Start practising');
  if (found) { await btn.asElement().click(); await sleep(1800); }
  console.log(route + ' button=' + found + ' -> ' + pg.url().replace(B, ''));
  await pg.close();
}
await b.close();
