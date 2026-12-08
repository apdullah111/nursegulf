import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ctx = await b.createBrowserContext(); const pg = await ctx.newPage();
await pg.setViewport({ width: 360, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await pg.evaluateOnNewDocument(() => { localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} })); localStorage.removeItem('ng.exam.v2'); });
await pg.goto('http://localhost:4180/nursegulf/mock/', { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(1400);
await pg.evaluate(() => { const c = [...document.querySelectorAll('.topic')].find((x) => /Full simulation/.test(x.innerText)); [...c.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Start')?.click(); });
await sleep(1700);
await pg.evaluate(() => document.querySelector('.sn-btn.next.wide')?.click());
await sleep(900);
await pg.addStyleTag({ content: `
  .sn-hd{height:calc(52px + 47px)!important;padding:47px 8px 0!important}
  .sn-ft{height:calc(54px + 34px)!important;padding:0 8px 34px!important}
  .sn-review{top:calc(72px + 47px)!important}
`});
await sleep(400);
const plain = await pg.evaluate(() => { const R=(e)=>{const b=e.getBoundingClientRect();return [Math.round(b.left),Math.round(b.right),Math.round(b.top),Math.round(b.bottom)]};
  return { hd: R(document.querySelector('.sn-hd')), strip: R(document.querySelector('.sn-strip')), ft: R(document.querySelector('.sn-ft')), next: R(document.querySelector('.sn-btn.next')), vh: innerHeight }; });
console.log('with 47/34 insets: ' + JSON.stringify(plain));
await pg.evaluate(() => [...document.querySelectorAll('.sn-ic')][1]?.click());
await sleep(600);
const rev = await pg.evaluate(() => { const R=(e)=>{const b=e.getBoundingClientRect();return [Math.round(b.left),Math.round(b.right),Math.round(b.top),Math.round(b.bottom)]};
  const t=document.querySelector('.sn-q.tile'); const circ=[...document.querySelectorAll('.sn-circ')].map(R);
  return { review: R(document.querySelector('.sn-review')), tile: t?{w:Math.round(t.getBoundingClientRect().width),h:Math.round(t.getBoundingClientRect().height)}:null, circ, hd: R(document.querySelector('.sn-review-hd')) }; });
console.log('review: ' + JSON.stringify(rev));
await pg.screenshot({ path: '/downloads/sn-360-insets.png' });
const pg2 = await ctx.newPage();
await pg2.setViewport({ width: 360, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await pg2.goto('http://localhost:4180/nursegulf/?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(1200);
await pg2.addStyleTag({ content: 'header.top{padding-top:47px!important}' });
await sleep(300);
console.log('site header with 47 top: ' + JSON.stringify(await pg2.evaluate(() => { const h=document.querySelector('header.top'); const b=h.getBoundingClientRect(); const inner=h.querySelector('.top-in').getBoundingClientRect(); return { top:[Math.round(b.top),Math.round(b.bottom)], innerTop:Math.round(inner.top), bg:getComputedStyle(h).backgroundColor }; })));
await b.close();
