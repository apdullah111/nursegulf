import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const sec of ['adult','fundamentals']) {
  const ctx = await b.createBrowserContext(); const pg = await ctx.newPage();
  await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const got = [];
  pg.on('requestfinished', (r) => { const u = r.url(); const m = u.match(/(exam|review)-group-(\d+)-[^/]*\.js$/); if (m) got.push(m[1] + '-' + m[2]); });
  await pg.evaluateOnNewDocument(() => { localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} })); });
  await pg.goto('https://apdullah111.github.io/nursegulf/practice/' + sec + '/?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
  await sleep(3000);
  const shown = await pg.evaluate(() => { const t = document.body.innerText; const m = t.match(/Adult nursing|Fundamentals|Basic care|Health promotion/i); return m ? m[0] : t.slice(0, 60).replace(/\n/g,' '); });
  console.log(JSON.stringify({ section: sec, groups: got, page: shown }));
  await ctx.close();
}
await b.close();
