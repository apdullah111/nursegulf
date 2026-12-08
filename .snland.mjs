import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ctx = await b.createBrowserContext(); const pg = await ctx.newPage();
await pg.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await pg.evaluateOnNewDocument(() => { localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} })); localStorage.removeItem('ng.exam.v2'); });
await pg.goto('http://localhost:4180/nursegulf/mock/', { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(1500);
await pg.evaluate(() => { const c = [...document.querySelectorAll('.topic')].find((x) => /Full simulation/.test(x.innerText)); [...c.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Start')?.click(); });
await sleep(1700);
await pg.evaluate(() => document.querySelector('.sn-btn.next.wide')?.click());
await sleep(900);
await pg.addStyleTag({ content: `
  .sn-hd{height:calc(52px + 0px)!important;padding:0 calc(8px + 47px) 0 calc(8px + 47px)!important}
  .sn-ft{height:calc(54px + 21px)!important;padding:0 calc(8px + 47px) 21px calc(8px + 47px)!important}
`});
await sleep(400);
console.log(JSON.stringify(await pg.evaluate(() => {
  const R=(e)=>{const b=e.getBoundingClientRect();return [Math.round(b.left),Math.round(b.right),Math.round(b.top),Math.round(b.bottom)]};
  return { vw: innerWidth, vh: innerHeight, gear: R(document.querySelector('.sn-ic')), next: R(document.querySelector('.sn-btn.next')), ft: R(document.querySelector('.sn-ft')), hd: R(document.querySelector('.sn-hd')), exit: R(document.querySelector('.sn-exit')) };
})));
await pg.screenshot({ path: '/downloads/sn-844-landscape-insets.png' });
await b.close();
