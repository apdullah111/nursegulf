import puppeteer from 'puppeteer-core';
const B = 'https://apdullah111.github.io/nursegulf';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
for (const w of [390, 360]) {
  const pg = await b.newPage();
  await pg.setViewport({ width: w, height: 844, deviceScaleFactor: 1, isMobile: w < 500, hasTouch: w < 500 });
  await pg.goto(B + '/mock/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
  await new Promise(r => setTimeout(r, 3500));
  const info = await pg.evaluate(() => {
    const el = [...document.querySelectorAll('p,div,span')].find(e => e.textContent.trim().startsWith('Sitting a mock needs'));
    const r = el ? el.getBoundingClientRect() : null;
    const btn = [...document.querySelectorAll('button,a')].find(e => /start|begin|ابدأ/i.test(e.textContent));
    const br = btn ? btn.getBoundingClientRect() : null;
    return { line: el ? el.textContent : null, box: r && [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
      before_start: r && br ? Math.round(r.y) < Math.round(br.y) : null, start: br && [Math.round(br.x), Math.round(br.y), Math.round(br.width), Math.round(br.height)],
      in_first_view: r ? r.y + r.height <= 844 : null, h1: document.querySelector('h1')?.textContent };
  });
  console.log(w, JSON.stringify(info));
  await pg.screenshot({ path: `/downloads/mock-copy-${w}.png` });
  await pg.close();
}
await b.close();
