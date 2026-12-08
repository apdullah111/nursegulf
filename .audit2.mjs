import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const base = process.argv[2] || 'http://localhost:4180/nursegulf/';
for (const path of ['practice/adult/', 'practice/fundamentals/', 'review/adult/']) {
  const ctx = await b.createBrowserContext(); const pg = await ctx.newPage();
  await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const cdp = await pg.target().createCDPSession();
  await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  const t0 = { v: 0 }; const rows = [];
  cdp.on('Network.requestWillBeSent', (e) => { if (!/\/assets\/.*\.js/.test(e.request.url)) return; if (!t0.v) t0.v = e.timestamp; rows.push({ id: e.requestId, f: e.request.url.split('/').pop(), at: Math.round((e.timestamp - t0.v) * 1000), init: e.initiator ? e.initiator.type : '?', bytes: 0 }); });
  cdp.on('Network.responseReceived', (e) => { const r = rows.find((x) => x.id === e.requestId); if (r && e.response.headers['content-length']) r.bytes = Number(e.response.headers['content-length']); });
  await pg.evaluateOnNewDocument(() => { localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} })); });
  const t0ms = Date.now();
  await pg.goto(base + path + '?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 60000 });
  let firstQ = null;
  for (let i = 0; i < 120; i++) { const ok = await pg.evaluate(() => { const el = document.querySelector('[class*="opt"], .q, .qcard, main button'); return !!el && document.body.innerText.length > 400; }); if (ok) { firstQ = Date.now() - t0ms; break; } await sleep(100); }
  await sleep(8000);
  const group = rows.filter((r) => /group/.test(r.f));
  console.log('== ' + path + ' js=' + rows.length + ' jsBytes=' + rows.reduce((s,r)=>s+(r.bytes||0),0) + ' groups=' + group.length + ' groupBytes=' + group.reduce((s,r)=>s+(r.bytes||0),0) + ' firstQ=' + firstQ + 'ms');
  console.log('   ' + JSON.stringify(group.map((r) => r.f.split('-').slice(0,2).join('-') + '@' + r.at + '/' + (r.bytes||0))));
  await ctx.close();
}
await b.close();
