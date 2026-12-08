import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pg = await b.newPage();
await pg.setViewport({ width: 1200, height: 1400 });
await pg.goto('https://apdullah111.github.io/nursegulf/cv/?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(2000);
const controls = await pg.evaluate(() => [...document.querySelectorAll('button,[role=button],a,select,option')].map((e) => (e.textContent || e.value || '').trim()).filter(Boolean).slice(0, 30));
console.log('controls: ' + JSON.stringify(controls));
for (const name of ['Saudi Arabia', 'United Arab Emirates']) {
  const clicked = await pg.evaluate((n) => {
    const el = [...document.querySelectorAll('button,[role=button],a,label,option')].find((e) => (e.textContent || '').trim() === n);
    if (el) { el.click(); return true; }
    return false;
  }, name);
  await sleep(1800);
  const body = await pg.evaluate(() => document.body.innerText.replace(/\n{2,}/g, '\n'));
  console.log('== ' + name + ' clicked=' + clicked);
  console.log(body.slice(0, 2200));
  console.log('--');
}
await b.close();
