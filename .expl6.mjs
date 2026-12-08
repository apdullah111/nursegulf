import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pg = await b.newPage();
await pg.setViewport({ width: 360, height: 640, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await pg.evaluateOnNewDocument(() => { localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} })); });
await pg.goto('https://apdullah111.github.io/nursegulf/practice/adult/?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(3000);
const stem = await pg.evaluate(() => (document.querySelector('.iv-q, .iv-stem') || document.querySelector('h1,h2')).textContent.trim().slice(0, 100));
await pg.click('label.iv-opt');
await sleep(300);
await pg.click('button.btn.p');
await sleep(1200);
const out = await pg.evaluate(() => {
  const eb = document.querySelector('.expl-block');
  const par = eb?.parentElement;
  return {
    stemSeen: document.querySelector('.iv-q, .iv-stem')?.textContent.trim().slice(0, 80),
    explBlockHTML: eb?.outerHTML.slice(0, 500),
    parentHTML: par?.outerHTML.slice(0, 900),
    qText: document.querySelector('.iv-card, .q-card, main')?.textContent.replace(/\s+/g, ' ').slice(0, 400)
  };
});
console.log('stem: ' + stem);
console.log(JSON.stringify(out, null, 1).slice(0, 3000));
await pg.screenshot({ path: '/downloads/live-explanation-click-360.png', fullPage: false });
await b.close();
