import puppeteer from 'puppeteer-core';
const B = 'https://apdullah111.github.io/nursegulf';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'] });
const vis = () => {
  const el = [...document.querySelectorAll('*')].find(e => /Create your account|Sign in to/.test(e.textContent || '') && e.children.length < 12 && e.getBoundingClientRect().height > 200 && e.getBoundingClientRect().width > 200);
  return !!el && getComputedStyle(el).display !== 'none';
};
for (const w of [390, 360]) {
  const pg = await b.newPage();
  await pg.setViewport({ width: w, height: 844, deviceScaleFactor: 1, isMobile: w < 500, hasTouch: w < 500 });
  // practice: seed 14 answers so the old cap would have bitten
  await pg.goto(B + '/practice/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
  await pg.evaluate(() => localStorage.setItem('ng.store.v2', JSON.stringify({ answers: Object.fromEntries(Array.from({length:14},(_,i)=>['seeded'+i,{c:0}])) })));
  await pg.reload({ waitUntil: 'domcontentloaded' });
  await new Promise(r => setTimeout(r, 4000));
  const badge = await pg.evaluate(() => { const e = document.querySelector('.ng-free'); return e ? { text: e.textContent, shown: e.getBoundingClientRect().width > 0 } : null; });
  const before = await pg.evaluate(vis);
  // click the first answer control, then a second one
  const clicked = await pg.evaluate(() => {
    const btns = [...document.querySelectorAll('button')].filter(e => !e.className.includes('ng-') && e.offsetParent && e.textContent.trim().length > 8);
    if (!btns.length) return null;
    btns[0].click(); return btns[0].textContent.trim().slice(0, 40);
  });
  await new Promise(r => setTimeout(r, 1800));
  const after = await pg.evaluate(vis);
  const q = await pg.evaluate(() => (document.body.innerText.match(/Question\s*\d+[^\n]*/) || [''])[0]);
  console.log(w, 'practice badge:', JSON.stringify(badge), '| dialog on load:', before, '| clicked:', JSON.stringify(clicked), '| dialog after answer:', after, '|', q);
  await pg.screenshot({ path: `/downloads/practice-nocap-${w}.png` });
  // mock picker
  const mp = await b.newPage();
  await mp.setViewport({ width: w, height: 844, deviceScaleFactor: 1, isMobile: w < 500, hasTouch: w < 500 });
  await mp.goto(B + '/mock/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
  await new Promise(r => setTimeout(r, 4000));
  const onLoad = await mp.evaluate(vis);
  const picker = await mp.evaluate(() => { const h = document.querySelector('h1'); const l = [...document.querySelectorAll('p')].find(e => /Sitting a mock needs/.test(e.textContent)); return { h1: h && h.textContent, line: !!l, lineVisible: l ? l.getBoundingClientRect().height > 0 : false }; });
  await mp.screenshot({ path: `/downloads/mock-picker-first-${w}.png` });
  const startLabel = await mp.evaluate(() => { const btn = [...document.querySelectorAll('button')].find(e => e.textContent.trim() === 'Start'); if (!btn) return null; btn.click(); return 'clicked Start'; });
  await new Promise(r => setTimeout(r, 1500));
  const afterStart = await mp.evaluate(vis);
  await mp.screenshot({ path: `/downloads/mock-after-start-${w}.png` });
  console.log(w, 'mock: dialog on load:', onLoad, '| picker:', JSON.stringify(picker), '|', startLabel, '| dialog after Start:', afterStart);
  await pg.close(); await mp.close();
}
await b.close();
