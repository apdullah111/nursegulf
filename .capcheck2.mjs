import puppeteer from 'puppeteer-core';
const B = 'https://apdullah111.github.io/nursegulf';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'] });
const state = pg => pg.evaluate(() => ({
  overlay: !!document.querySelector('.ng-overlay:not([hidden])'),
  badge: (() => { const e = document.querySelector('.ng-free'); return e ? e.textContent : null; })(),
  q: (document.body.innerText.match(/Question\s*\d+\s*of\s*\d+/) || [''])[0],
}));
for (const w of [390, 360]) {
  const pg = await b.newPage();
  await pg.setViewport({ width: w, height: 844, deviceScaleFactor: 1, isMobile: w < 500, hasTouch: w < 500 });
  await pg.goto(B + '/practice/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
  await pg.evaluate(() => localStorage.setItem('ng.store.v2', JSON.stringify({ answers: Object.fromEntries(Array.from({length:14},(_,i)=>['seeded'+i,{c:0}])) })));
  await pg.reload({ waitUntil: 'domcontentloaded' });
  await new Promise(r => setTimeout(r, 4500));
  const s0 = await state(pg);
  // answer two questions: click the first option, then Next/Continue
  for (let k = 0; k < 2; k++) {
    await pg.evaluate(() => {
      const opts = [...document.querySelectorAll('button,li,a')].filter(e => e.offsetParent && !/ng-/.test(e.className) && e.textContent.trim().length > 12 && e.closest('main'));
      if (opts[0]) opts[0].click();
    });
    await new Promise(r => setTimeout(r, 900));
    await pg.evaluate(() => {
      const nx = [...document.querySelectorAll('button')].find(e => e.offsetParent && /^(Next|Continue|Check|Submit)/i.test(e.textContent.trim()));
      if (nx) nx.click();
    });
    await new Promise(r => setTimeout(r, 900));
  }
  const s1 = await state(pg);
  await pg.screenshot({ path: `/downloads/practice-nocap-${w}.png` });
  console.log(w, 'practice before:', JSON.stringify(s0), '-> after 2 answers:', JSON.stringify(s1));
  const mp = await b.newPage();
  await mp.setViewport({ width: w, height: 844, deviceScaleFactor: 1, isMobile: w < 500, hasTouch: w < 500 });
  await mp.goto(B + '/mock/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
  await new Promise(r => setTimeout(r, 4500));
  const m0 = await state(mp);
  await mp.evaluate(() => { const btn = [...document.querySelectorAll('button')].find(e => e.textContent.trim() === 'Start'); if (btn) btn.click(); });
  await new Promise(r => setTimeout(r, 1600));
  const m1 = await state(mp);
  await mp.screenshot({ path: `/downloads/mock-after-start-${w}.png` });
  console.log(w, 'mock on load:', JSON.stringify(m0), '-> after Start:', JSON.stringify(m1));
  await pg.close(); await mp.close();
}
await b.close();
