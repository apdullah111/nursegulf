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
      const k = key(e); if (m[k]) continue;
      m[k] = [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    }
    return { map: m, doc: document.documentElement.scrollHeight };
  });
  await pg.close(); return out;
};
for (const path of ['/', '/pathways/']) for (const w of [360, 390, 1280]) {
  const a = await dump('http://localhost:8811/nursegulf', path, w), c = await dump('http://localhost:8812/nursegulf', path, w);
  const moved = [], added = [], removed = [];
  for (const k in c.map) { if (!a.map[k]) added.push(k); else if (a.map[k].join(',') !== c.map[k].join(',')) moved.push([k, a.map[k].join(','), c.map[k].join(',')]); }
  for (const k in a.map) if (!c.map[k]) removed.push(k);
  console.log(`\n== ${path} @${w}  doc ${a.doc} -> ${c.doc}  nodes ${Object.keys(a.map).length} -> ${Object.keys(c.map).length}`);
  console.log('moved(' + moved.length + '):', JSON.stringify(moved.slice(0, 12)));
  if (added.length) console.log('added:', JSON.stringify(added.slice(0, 5)));
  if (removed.length) console.log('removed:', JSON.stringify(removed.slice(0, 5)));
}
await b.close();
