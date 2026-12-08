/* Cold, signed-out probe on the live site: first-click gate, create-account screenshot,
   and the Jobs page payload at 390 wide with 4x CPU throttle and gzip. */
import puppeteer from 'puppeteer-core';
const B = 'https://apdullah111.github.io/nursegulf/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
await p.setCacheEnabled(false);
await p.emulateCPUThrottling(4);
await p.setExtraHTTPHeaders({ 'Accept-Encoding': 'gzip, deflate, br' });
const net = [];
p.on('response', async r => { try { const h = r.headers(); net.push({ url: r.url(), status: r.status(), type: r.request().resourceType(), len: Number(h['content-length'] || 0), enc: h['content-encoding'] || '' }); } catch {} });
await p.goto(B + '?cb=' + Date.now(), { waitUntil: 'load', timeout: 60000 });
await sleep(1200);
const home = net.reduce((a, r) => a + r.len, 0);
const homeReq = net.length;
console.log('HOME requests', homeReq, 'content-length total', home);
// one click on Practice, nothing else
const before = await p.evaluate(() => !!document.querySelector('[role=dialog], dialog'));
await p.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Practice'); b && b.click(); });
await sleep(1500);
const after = await p.evaluate(() => {
  const d = document.querySelector('[role=dialog], dialog');
  return { dialog: !!d, text: d ? d.innerText.slice(0, 400) : '', heading: d ? (d.querySelector('h1,h2,h3') || {}).textContent : '' };
});
console.log('FIRST CLICK: dialog before', before, 'after', after.dialog, 'heading', JSON.stringify(after.heading));
console.log('DIALOG TEXT', JSON.stringify(after.text).slice(0, 500));
await p.screenshot({ path: '/downloads/ng-firstclick-390.png' });
console.log('screenshot saved ng-firstclick-390.png');
// jobs page payload
net.length = 0;
await p.goto(B + 'jobs/?cb=' + Date.now(), { waitUntil: 'load', timeout: 60000 });
await sleep(1500);
const jlen = net.reduce((a, r) => a + r.len, 0);
const feeds = net.filter(r => /\.json/.test(r.url)).map(r => ({ f: r.url.split('/').pop().split('?')[0], len: r.len, enc: r.enc, st: r.status }));
console.log('JOBS requests', net.length, 'content-length total', jlen);
console.log('JOBS json', JSON.stringify(feeds));
const dom = await p.evaluate(() => ({ rows: document.querySelectorAll('a[href*="jobs/"], li, tr').length, text: document.body.innerText.slice(0, 160).replace(/\n+/g, ' | ') }));
console.log('JOBS dom', JSON.stringify(dom));
await p.screenshot({ path: '/downloads/ng-jobs-390.png' });
await b.close();
