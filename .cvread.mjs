import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pg = await b.newPage();
await pg.setViewport({ width: 1200, height: 1400 });
await pg.goto('https://apdullah111.github.io/nursegulf/cv/?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(2500);
const out = await pg.evaluate(() => {
  const txt = document.body.innerText.replace(/\n{2,}/g, '\n');
  const lines = txt.split('\n');
  const hits = [];
  lines.forEach((l, i) => { if (/Saudi|UAE|United Arab|Qatar/i.test(l)) hits.push(lines.slice(Math.max(0, i - 1), i + 3).join(' | ')); });
  return { title: document.title, len: txt.length, head: txt.slice(0, 400), hits: hits.slice(0, 12) };
});
console.log(JSON.stringify(out, null, 1).slice(0, 4000));
await pg.screenshot({ path: '/downloads/cv-live-1200.png', fullPage: false });
await b.close();
