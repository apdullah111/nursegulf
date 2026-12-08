import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader'] });
const dump = async (base, path, w) => {
  const pg = await b.newPage();
  await pg.setViewport({ width: w, height: 800, deviceScaleFactor: 1, isMobile: w < 500, hasTouch: w < 500 });
  await pg.goto(base + path, { waitUntil: 'domcontentloaded', timeout: 40000 });
  await new Promise(r => setTimeout(r, 3000));
  const out = await pg.evaluate(() => {
    const key = e => { const c = (typeof e.className === 'string' ? e.className : '').split(' ').filter(Boolean).slice(0,2).join('.'); return e.tagName.toLowerCase() + (c ? '.' + c : '') + '|' + (e.textContent || '').trim().slice(0, 24); };
    const m = {};
    for (const e of document.querySelectorAll('body *')) {
      const r = e.getBoundingClientRect(); if (!r.width && !r.height) continue;
      if (/hs-num|hero-stat|hs-orb|hs-disc/.test(String(e.className))) continue;
      const k = key(e); if (m[k]) continue;
      m[k] = [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    }
    return m;
  });
  await pg.close(); return out;
};
for (const path of ['/', '/pathways/']) for (const w of [360, 390, 1280]) {
  const a = await dump('http://localhost:8811/nursegulf', path, w), c = await dump('http://localhost:8812/nursegulf', path, w);
  let widthChanged = [], heightOnly = 0, xChanged = 0;
  for (const k in c) { if (!a[k]) continue; const A = a[k], C = c[k];
    if (A[2] !== C[2]) widthChanged.push([k, A.join(','), C.join(',')]);
    else if (A[3] !== C[3]) heightOnly++;
    else if (A[0] !== C[0]) xChanged++; }
  console.log(`== ${path} @${w}: width-changed=${widthChanged.length} height-changed=${heightOnly} x-only-changed=${xChanged}`);
  if (widthChanged.length) console.log('  ', JSON.stringify(widthChanged.slice(0,8)));
}
await b.close();
