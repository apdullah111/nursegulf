import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pg = await b.newPage();
await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await pg.evaluateOnNewDocument(() => { localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} })); });
await pg.goto('https://apdullah111.github.io/nursegulf/practice/adult/?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(3000);
const dump = await pg.evaluate(() => {
  const main = document.querySelector('main, .wrap, .app') || document.body;
  const els = [...main.querySelectorAll('button,li,[role=button],label')]
    .filter((e) => !e.closest('header') && !e.closest('.tabbar') && !e.closest('nav') && !e.closest('footer'))
    .map((e) => ({ tag: e.tagName, cls: (e.className || '').toString().slice(0, 30), t: e.textContent.trim().replace(/\s+/g, ' ').slice(0, 40) }))
    .filter((x) => x.t);
  return els.slice(0, 20);
});
console.log('main controls: ' + JSON.stringify(dump, null, 1).slice(0, 1500));
await b.close();
