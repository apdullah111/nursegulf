import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const path of ['practice/adult/', 'practice/fundamentals/', 'review/adult/']) {
  const ctx = await b.createBrowserContext(); const pg = await ctx.newPage();
  await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const cdp = await pg.target().createCDPSession();
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  const t0 = { v: 0 }; const rows = [];
  cdp.on('Network.requestWillBeSent', (e) => {
    if (!/\/assets\/.*\.js/.test(e.request.url)) return;
    if (!t0.v) t0.v = e.timestamp;
    rows.push({ f: e.request.url.split('/').pop(), at: Math.round((e.timestamp - t0.v) * 1000), init: e.initiator ? e.initiator.type : '?', bytes: 0 });
  });
  cdp.on('Network.loadingFinished', (e) => {
    const r = rows.find((x) => x.id === e.requestId);
    if (r) r.bytes = e.encodedDataLength;
  });
  cdp.on('Network.responseReceived', (e) => {
    const r = rows.find((x) => x.f === e.response.url.split('/').pop());
    if (r && e.response.headers['content-length']) r.bytes = Number(e.response.headers['content-length']);
  });
  await pg.evaluateOnNewDocument(() => { localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} })); });
  await pg.goto('https://apdullah111.github.io/nursegulf/' + path + '?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(9000);
  const group = rows.filter((r) => /group/.test(r.f));
  const total = rows.reduce((s, r) => s + (r.bytes || 0), 0);
  const groupBytes = group.reduce((s, r) => s + (r.bytes || 0), 0);
  console.log('== ' + path + '  jsFiles=' + rows.length + ' jsBytes=' + total + ' groupChunks=' + group.length + ' groupBytes=' + groupBytes);
  console.log('   ' + JSON.stringify(rows.map((r) => r.f + '@' + r.at + 'ms/' + (r.bytes || 0) + 'B/' + r.init)));
  await ctx.close();
}
await b.close();
