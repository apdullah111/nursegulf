import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage();
await pg.setViewport({ width: 360, height: 640, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await pg.goto('https://apdullah111.github.io/nursegulf/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
await new Promise(r => setTimeout(r, 600));
const s = await pg.evaluate(() => {
  const e = document.querySelector('#ng-intro');
  if (!e) return { absent: true };
  const sc = el => { const cs = getComputedStyle(el); return {
    pos: cs.position, z: cs.zIndex, op: cs.opacity, tr: cs.transform !== 'none', flt: cs.filter !== 'none',
    wc: cs.willChange, contain: cs.contain, isolation: cs.isolation, mixBlend: cs.mixBlendMode,
    perspective: cs.perspective !== 'none', backdrop: cs.backdropFilter !== 'none' }; };
  const chain = []; let a = e;
  while (a && a !== document.documentElement) { chain.push({ el: (a.id ? '#' + a.id : a.tagName.toLowerCase()) + (typeof a.className === 'string' && a.className ? '.' + a.className.split(' ')[0] : ''), ...sc(a) }); a = a.parentElement; }
  /* where does the intro sit in the body, and what paints over it? */
  const bg = document.querySelector('.BgLayer, [class*=BgLayer], canvas');
  const bgChain = []; let c = bg;
  while (c && c !== document.documentElement) { bgChain.push((c.id ? '#' + c.id : c.tagName.toLowerCase()) + (typeof c.className === 'string' && c.className ? '.' + c.className.split(' ')[0] : '')); c = c.parentElement; }
  const at = document.elementFromPoint(180, 320);
  return { chain, bgFound: bg ? bg.className.toString().slice(0, 40) : null, bgChain, topAt: at ? (at.id || at.className || at.tagName).toString().slice(0, 40) : null,
    introIndex: [...document.body.children].indexOf(e), bodyOrder: [...document.body.children].map(c => (c.id || c.tagName.toLowerCase())) };
});
console.log(JSON.stringify(s, null, 1));
await b.close();
