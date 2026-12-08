import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage();
await pg.setViewport({ width: 360, height: 640, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await pg.goto('https://apdullah111.github.io/nursegulf/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
await new Promise(r => setTimeout(r, 900));
const s = await pg.evaluate(() => {
  const path = n => { const p = []; let x = n; while (x && p.length < 7) { p.push((x.id ? '#' + x.id : x.tagName.toLowerCase()) + (typeof x.className === 'string' && x.className ? '.' + x.className.split(' ')[0] : '')); x = x.parentElement; } return p.join(' < '); };
  const e = document.querySelector('#ng-intro');
  const at = document.elementFromPoint(180, 320);
  const cs = getComputedStyle(e);
  const dialogs = [...document.querySelectorAll('dialog')].map(d => ({ open: d.open, modal: d.matches(':modal'), cls: (d.className || '').slice(0, 30) }));
  return {
    topAt: at ? path(at) : null,
    intro: { contentVisibility: cs.contentVisibility, contain: cs.contain, willChange: cs.willChange, mixBlend: cs.mixBlendMode, clip: cs.clipPath, filter: cs.filter, isolation: cs.isolation, backdropFilter: cs.backdropFilter },
    dialogs,
    fullscreenEl: document.fullscreenElement ? path(document.fullscreenElement) : null,
    introIndexInBody: [...document.body.children].indexOf(e),
    bodyChildren: [...document.body.children].map(c => (c.id || c.tagName.toLowerCase()) + ':' + getComputedStyle(c).zIndex)
  };
});
console.log(JSON.stringify(s, null, 1));
await b.close();
