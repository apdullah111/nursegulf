import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const base = 'https://apdullah111.github.io/nursegulf/';
for (const path of ['practice/adult/', 'practice/fundamentals/', 'review/adult/']) {
  const ctx = await b.createBrowserContext(); const pg = await ctx.newPage();
  await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const cdp = await pg.target().createCDPSession();
  await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  const t0 = { v: 0 }; const rows = [];
  cdp.on('Network.requestWillBeSent', (e) => { if (!/\/assets\/.*\.js/.test(e.request.url)) return; if (!t0.v) t0.v = e.timestamp; rows.push({ id: e.requestId, f: e.request.url.split('/').pop(), at: Math.round((e.timestamp - t0.v) * 1000), bytes: 0 }); });
  cdp.on('Network.responseReceived', (e) => { const r = rows.find((x) => x.id === e.requestId); if (r && e.response.headers['content-length']) r.bytes = Number(e.response.headers['content-length']); });
  await pg.evaluateOnNewDocument(() => { localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} })); });
  const t0ms = Date.now();
  await pg.goto(base + path + '?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 60000 });
  let firstQ = null;
  for (let i = 0; i < 150; i++) { const ok = await pg.evaluate(() => { const el = document.querySelector('[class*="opt"], .q, .qcard, main button'); return !!el && document.body.innerText.length > 400; }); if (ok) { firstQ = Date.now() - t0ms; break; } await sleep(100); }
  await sleep(8000);
  const group = rows.filter((r) => /group/.test(r.f));
  console.log('== ' + path + ' js=' + rows.length + ' jsBytes=' + rows.reduce((s,r)=>s+(r.bytes||0),0) + ' groups=' + group.length + ' groupBytes=' + group.reduce((s,r)=>s+(r.bytes||0),0) + ' firstQ=' + firstQ);
  console.log('   ' + JSON.stringify(group.map((r) => r.f.replace(/-[A-Za-z0-9_-]{8}\.js$/,'') + '@' + r.at + '/' + (r.bytes||0))));
  if (path === 'practice/adult/') {
    const clicked = await pg.evaluate(() => { const btns = [...document.querySelectorAll('button')].filter((x) => /^[A-D]\b/.test(x.textContent.trim()) || x.className.includes('opt')); if (btns[0]) { btns[0].click(); return btns[0].textContent.trim().slice(0, 40); } return null; });
    await sleep(1500);
    const after = await pg.evaluate(() => { const t = document.body.innerText; const i = t.search(/Why|Because|Rationale|explanation/i); return { len: t.length, excerpt: i >= 0 ? t.slice(i, i + 260).replace(/\n+/g, ' | ') : t.slice(-320).replace(/\n+/g, ' | ') }; });
    console.log('   click=' + JSON.stringify(clicked) + ' after=' + JSON.stringify(after).slice(0, 480));
    await pg.screenshot({ path: '/downloads/live-practice-adult-360.png' });
  }
  await ctx.close();
}
await b.close();
