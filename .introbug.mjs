import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'] });
const pg = await b.newPage();
await pg.setViewport({ width: 360, height: 640, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const errs = []; pg.on('pageerror', e => errs.push(String(e).slice(0,140)));
await pg.goto('https://apdullah111.github.io/nursegulf/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
await new Promise(r => setTimeout(r, 800));
const s = await pg.evaluate(() => {
  const e = document.querySelector('#ng-intro');
  if (!e) return { absent: true };
  const cs = getComputedStyle(e); const r = e.getBoundingClientRect();
  const at = document.elementFromPoint(180, 320);
  return {
    display: cs.display, opacity: cs.opacity, zIndex: cs.zIndex, position: cs.position,
    rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
    visibility: cs.visibility, pointerEvents: cs.pointerEvents, transform: cs.transform.slice(0, 40),
    topAtCenter: at ? (at.id || at.className || at.tagName).toString().slice(0, 60) : null,
    parentZ: e.parentElement ? getComputedStyle(e.parentElement).zIndex : null,
    innerText: (e.innerText || '').replace(/\s+/g, ' ').slice(0, 120),
    childCount: e.children.length,
    firstChild: e.firstElementChild ? (e.firstElementChild.className || e.firstElementChild.tagName) : null
  };
});
console.log(JSON.stringify(s));
console.log('errors', JSON.stringify(errs.slice(0,3)));
await b.close();
