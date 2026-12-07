import puppeteer from 'puppeteer-core';
const URL = process.argv[2] || 'https://gulf-nursing-practice.surge.sh/';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox'] });
const pg = await b.newPage();
await pg.setViewport({ width: 390, height: 844, isMobile: true });
await pg.goto(URL, { waitUntil: 'networkidle0' });
const wait = ms => new Promise(r => setTimeout(r, ms));
await pg.evaluate(() => [...document.querySelectorAll('.tabbar button')].find(b => b.textContent.startsWith('Practice')).click());
await wait(400);
for (let i = 0; i < 6; i++) {
  await pg.evaluate(() => document.querySelectorAll('.opt')[0]?.click()); await wait(80);
  await pg.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Check answer')?.click()); await wait(250);
  // simulate the user scrolling down to reach the Next button
  await pg.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await wait(200);
  const before = await pg.evaluate(() => ({ y: Math.round(scrollY), h: document.body.scrollHeight, q: document.querySelector('.qtext')?.innerText.slice(0, 30) }));
  await pg.evaluate(() => [...document.querySelectorAll('button')].find(b => /Next question|See results/.test(b.textContent))?.click()); await wait(350);
  const after = await pg.evaluate(() => {
    const q = document.querySelector('.qtext');
    const r = q ? q.getBoundingClientRect() : null;
    return { y: Math.round(scrollY), h: document.body.scrollHeight, q: q?.innerText.slice(0, 30), qTop: r ? Math.round(r.top) : null, viewport: innerHeight };
  });
  console.log(i, 'before', JSON.stringify(before), 'after', JSON.stringify(after), 'visible?', after.qTop !== null && after.qTop < after.viewport);
}
await b.close();
