import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function one(url, label) {
  const pg = await b.newPage();
  await pg.setViewport({ width: 360, height: 640, isMobile: true, hasTouch: true });
  await pg.evaluateOnNewDocument(() => localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} })));
  await pg.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
  await sleep(2500);
  const stem = await pg.evaluate(() => document.querySelector('.iv-q, .iv-stem')?.textContent.trim().slice(0, 90) || '');
  await pg.click('label.iv-opt');
  await sleep(300);
  await pg.click('button.btn.p');
  await sleep(900);
  const out = await pg.evaluate(() => {
    const p = document.querySelector('.expl-block.expl-right p');
    const wrong = [...document.querySelectorAll('.expl-block.expl-wrong p')].map((e) => e.textContent.trim().length);
    return { len: p?.textContent.trim().length || 0, text: (p?.textContent || '').trim().slice(0, 140), wrongCount: wrong.length };
  });
  console.log(label + ' | stem: ' + stem);
  console.log(label + ' | expl len ' + out.len + ' wrong-notes ' + out.wrongCount + ' :: ' + out.text);
  await pg.close();
}
await one('http://localhost:4180/nursegulf/practice/adult/', 'adult');
await one('http://localhost:4180/nursegulf/practice/fundamentals/', 'fundamentals');
const pg = await b.newPage();
await pg.setViewport({ width: 360, height: 640, isMobile: true, hasTouch: true });
await pg.goto('http://localhost:4180/nursegulf/review/adult/', { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(2500);
console.log('review: ' + JSON.stringify(await pg.evaluate(() => ({ blocks: document.querySelectorAll('.expl-block').length, lens: [...document.querySelectorAll('.expl-block p')].map((e) => e.textContent.trim().length).slice(0, 6), body: document.body.textContent.replace(/\s+/g,' ').slice(0, 160) }))));
await b.close();
