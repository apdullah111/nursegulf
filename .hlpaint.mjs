import puppeteer from 'puppeteer-core';
const B = 'https://apdullah111.github.io/nursegulf';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pg = await b.newPage();
await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await pg.evaluateOnNewDocument(() => localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} })));
await pg.goto(B + '/practice/?item=nclex-0001&cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
await sleep(4000);
await pg.evaluate(() => { document.querySelectorAll('.iv-hl-seg')[0].click(); });
await sleep(300);
await pg.evaluate(() => { document.querySelectorAll('.iv-hl-seg')[3].click(); });
await sleep(400);
await pg.evaluate(() => [...document.querySelectorAll('button')].find((x) => /^check/i.test(x.textContent.trim()))?.click());
await sleep(1600);
const info = await pg.evaluate(() => [...document.querySelectorAll('.iv-hl-seg')].map((e, i) => {
  const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
  return { i, cls: e.className, rect: { x: r.x, y: r.y, w: r.width, h: r.height }, bg: cs.backgroundColor, bb: cs.borderBottomWidth + ' ' + cs.borderBottomStyle + ' ' + cs.borderBottomColor, shadow: cs.boxShadow };
}));
console.log(JSON.stringify(info));
for (const s of info) {
  await pg.screenshot({ path: `/downloads/seg-${s.i}.png`, clip: { x: Math.max(0, s.rect.x), y: Math.max(0, s.rect.y), width: Math.min(390 - s.rect.x, s.rect.w), height: s.rect.h } });
}
await pg.screenshot({ path: '/downloads/hlfix-frame2.png' });
await b.close();
