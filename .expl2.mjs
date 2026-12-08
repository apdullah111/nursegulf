import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pg = await b.newPage();
await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await pg.evaluateOnNewDocument(() => { localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} })); });
await pg.goto('https://apdullah111.github.io/nursegulf/practice/adult/?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(3000);
const info = await pg.evaluate(() => {
  const clickable = [...document.querySelectorAll('button,[role=button],li,span[class*=chip],span[class*=tok]')].map((e) => ({ tag: e.tagName, cls: (e.className||'').toString().slice(0, 26), t: e.textContent.trim().slice(0, 24) })).filter((x) => x.t).slice(0, 18);
  return { clickable, body: document.body.innerText.slice(0, 400).replace(/\n+/g, ' | ') };
});
console.log(JSON.stringify(info, null, 1).slice(0, 1800));
await b.close();
