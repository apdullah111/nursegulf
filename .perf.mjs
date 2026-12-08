import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pg = await b.newPage();
await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
const cdp = await pg.target().createCDPSession();
await cdp.send('Network.enable');
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200 * 1024, uploadThroughput: 100 * 1024 });
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
let js = 0, bytes = 0; const urls = [];
pg.on('requestfinished', async (req) => {
  const u = req.url();
  if (!/\/assets\/.*\.js/.test(u)) return;
  js++; urls.push(u.split('/').pop());
  try { const r = await req.response(); const h = r ? r.headers()['content-length'] : 0; bytes += Number(h || 0); } catch {}
});
await pg.evaluateOnNewDocument(() => { localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} })); });
const t0 = Date.now();
await pg.goto('https://apdullah111.github.io/nursegulf/practice/adult/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 90000 });
let firstQ = null;
for (let i = 0; i < 400; i++) {
  const ok = await pg.evaluate(() => { const el = document.querySelector('[class*="opt"], .q, .qcard, main button'); return !!el && document.body.innerText.length > 400; });
  if (ok) { firstQ = Date.now() - t0; break; }
  await sleep(100);
}
await sleep(1500);
console.log(JSON.stringify({ url: 'https://apdullah111.github.io/nursegulf/practice/adult/', jsChunks: js, jsBytes: bytes, firstQuestionMs: firstQ, sample: urls.slice(0, 6), total: urls.length }));
await b.close();
