import puppeteer from 'puppeteer-core';
const B = 'https://apdullah111.github.io/nursegulf';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function shot(path, file, act) {
  const pg = await b.newPage();
  await pg.setViewport({ width: 360, height: 640, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await pg.evaluateOnNewDocument(() => localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} })));
  await pg.goto(B + path + '?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
  await sleep(2600);
  const info = act ? await act(pg) : {};
  await pg.screenshot({ path: file });
  await pg.close();
  return info;
}
const eye = await shot('/study/', '/downloads/live-study-360.png', async (pg) => pg.evaluate(() => {
  const d = document.querySelector('.eyebrow .dot');
  const cs = d ? getComputedStyle(d, '::after') : null;
  return { dot: !!d, after: cs ? { content: cs.content, animation: cs.animationName, dur: cs.animationDuration, bg: cs.backgroundImage.slice(0, 40) } : null, h1: document.querySelector('h1')?.textContent.trim().slice(0, 60) };
}));
console.log('study: ' + JSON.stringify(eye));
console.log('cv: ' + JSON.stringify(await shot('/cv/', '/downloads/live-cv-360.png', async (pg) => pg.evaluate(() => ({ h1: document.querySelector('h1')?.textContent.trim().slice(0, 60), hasFileInput: !!document.querySelector('input[type=file]'), inLabel: !!document.querySelector('label input[type=file]') })))));
async function practise(section, file) {
  return shot('/practice/' + section + '/', file, async (pg) => {
    const stem = await pg.evaluate(() => document.querySelector('.iv-q, .iv-stem')?.textContent.trim().slice(0, 70) || '');
    await pg.click('label.iv-opt'); await sleep(300); await pg.click('button.btn.p'); await sleep(1000);
    const out = await pg.evaluate(() => {
      const p = document.querySelector('.expl-block.expl-right p');
      const wrong = [...document.querySelectorAll('.expl-block.expl-wrong p')].map((e) => e.textContent.trim().slice(0, 60));
      return { len: p?.textContent.trim().length || 0, text: (p?.textContent || '').trim().slice(0, 120), wrong };
    });
    return { stem, ...out };
  });
}
const a = await practise('adult', '/downloads/live-practice-adult-expl-360.png');
console.log('adult: ' + JSON.stringify(a));
const f = await practise('fundamentals', '/downloads/live-practice-fund-360.png');
console.log('fundamentals: ' + JSON.stringify(f));
await b.close();
