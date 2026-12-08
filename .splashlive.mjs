/* Splash frame check on the LIVE build, 360 and 1280, with screenshots saved. */
import puppeteer from 'puppeteer-core';
const B = 'https://apdullah111.github.io/nursegulf/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
for (const vp of [{ w: 360, h: 640, tag: '360' }, { w: 1280, h: 900, tag: '1280' }]) {
  const ctx = await b.createBrowserContext();
  const pg = await ctx.newPage();
  await pg.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: 1, isMobile: vp.w < 500, hasTouch: vp.w < 500 });
  await pg.setCacheEnabled(false);
  await pg.goto(B + '?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
  await sleep(1900);
  const r = await pg.evaluate(() => {
    const root = document.querySelector('#ng-intro');
    const sign = document.querySelector('#ng-intro .ngi-sign');
    const txt = e => e ? e.innerText.replace(/\s+/g, ' ').trim() : null;
    const rects = sign ? [...sign.getClientRects()].map(x => [Math.round(x.width), Math.round(x.height)]) : null;
    const c = document.createElement('canvas').getContext('2d');
    const s = (txt(sign) || '').slice(0, 12);
    c.font = '20px "NG Signature"'; const wSig = c.measureText(s).width;
    c.font = '20px serif'; const wSerif = c.measureText(s).width;
    const res = performance.getEntriesByType('resource').filter(x => /ng-signature/.test(x.name))
      .map(x => ({ start: Math.round(x.startTime), dur: Math.round(x.duration), size: x.transferSize }));
    const fcp = (performance.getEntriesByName('first-contentful-paint')[0] || {}).startTime;
    const box = sign ? sign.getBoundingClientRect() : null;
    return {
      on: !!root && getComputedStyle(root).display !== 'none',
      sentence: (txt(sign) || '').slice(0, 200),
      hasComma: /University\./.test(txt(sign) || ''),
      fullStop: /University\.$/.test((txt(sign) || '').trim()),
      signRects: rects,
      signLines: rects ? rects.length : null,
      family: getComputedStyle(sign).fontFamily.slice(0, 40),
      wSig: Math.round(wSig * 100) / 100, wSerif: Math.round(wSerif * 100) / 100,
      fontLoaded: document.fonts.check('20px "NG Signature"'),
      fontRes: res, fcp: Math.round(fcp || 0),
      signBox: box && { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height) }
    };
  });
  console.log(vp.tag, JSON.stringify(r));
  await pg.screenshot({ path: `/downloads/splash-${vp.tag}-live.png`, fullPage: false });
  await ctx.close();
}
await b.close();
