import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ctx = await b.createBrowserContext();
const pg = await ctx.newPage();
await pg.setViewport({ width: 360, height: 740, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await pg.evaluateOnNewDocument(() => {
  localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} }));
  localStorage.removeItem('ng.exam.v2');
});
await pg.goto('http://localhost:4180/nursegulf/mock/', { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(1400);
await pg.evaluate(() => {
  const c = [...document.querySelectorAll('.topic')].find((x) => /Full simulation/.test(x.innerText));
  const btn = c && [...c.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Start');
  btn?.click();
});
await sleep(1800);
await pg.screenshot({ path: '/downloads/sn-360-intro.png' });
await pg.evaluate(() => document.querySelector('.sn-btn.next.wide')?.click());
await sleep(900);
// review panel
await pg.evaluate(() => [...document.querySelectorAll('.sn-ic')][1]?.click());
await sleep(700);
await pg.screenshot({ path: '/downloads/sn-360-review.png' });
await pg.evaluate(() => { const c = document.querySelector('.sn-review button'); c?.click(); });
await sleep(500);
// exit dialog
await pg.evaluate(() => document.querySelector('.sn-exit')?.click());
await sleep(700);
await pg.screenshot({ path: '/downloads/sn-360-exitdlg.png' });
const dlg = await pg.evaluate(() => {
  const R = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right), Math.round(b.top), Math.round(b.bottom)]; };
  const d = document.querySelector('.sn-dlg');
  return d ? { rect: R(d), buttons: [...d.querySelectorAll('button')].map((x) => ({ t: x.textContent.trim().slice(0, 24), r: R(x) })) } : null;
});
console.log('exit dialog: ' + JSON.stringify(dlg));
await b.close();
