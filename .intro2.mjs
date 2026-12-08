import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage();
await pg.setViewport({ width: 360, height: 640, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await pg.goto('https://apdullah111.github.io/nursegulf/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
await new Promise(r => setTimeout(r, 900));
const s = await pg.evaluate(() => {
  const e = document.querySelector('#ng-intro');
  const at = document.elementFromPoint(180, 320);
  const path = n => { const p = []; let x = n; while (x && p.length < 6) { p.push((x.id ? '#' + x.id : x.tagName.toLowerCase()) + (typeof x.className === 'string' && x.className ? '.' + x.className.split(' ')[0] : '')); x = x.parentElement; } return p.join(' < '); };
  const anc = []; let a = e;
  while (a && anc.length < 5) { const cs = getComputedStyle(a); anc.push({ el: path(a).split(' < ')[0], z: cs.zIndex, pos: cs.position, op: cs.opacity, tr: cs.transform !== 'none', ov: cs.overflow }); a = a.parentElement; }
  const sign = document.querySelector('#ng-intro .ngi-sign');
  return {
    introPath: path(e), topAt: at ? path(at) : null, topZ: at ? getComputedStyle(at).zIndex : null, anc,
    introBg: getComputedStyle(e).backgroundColor,
    signColor: sign ? getComputedStyle(sign).color : null,
    bodyFirst: document.body.firstElementChild ? path(document.body.firstElementChild) : null
  };
});
console.log(JSON.stringify(s, null, 1));
await pg.screenshot({ path: '/downloads/splash-live-900.png' });
await b.close();
