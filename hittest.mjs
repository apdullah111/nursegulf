import puppeteer from 'puppeteer-core';
const URL = process.argv[2] || 'https://gulf-nursing-practice.surge.sh/';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox'] });
const pg = await b.newPage();
await pg.setViewport({ width: 390, height: 700, isMobile: true }); // small phone with browser chrome
await pg.goto(URL, { waitUntil: 'networkidle0' });
const wait = ms => new Promise(r => setTimeout(r, ms));
await pg.evaluate(() => [...document.querySelectorAll('.tabbar button')].find(b => b.textContent.startsWith('Practice')).click());
await wait(400);
await pg.evaluate(() => document.querySelectorAll('.opt')[0]?.click()); await wait(80);
await pg.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Check answer')?.click()); await wait(250);
await pg.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await wait(250);
const hit = await pg.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find(b => /Next question|See results/.test(b.textContent));
  const r = btn.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const el = document.elementFromPoint(cx, cy);
  const tab = document.querySelector('.tabbar')?.getBoundingClientRect();
  return { btn: { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height) }, cx: Math.round(cx), cy: Math.round(cy),
    hitTag: el?.tagName, hitText: el?.textContent?.trim().slice(0, 30), tabTop: tab ? Math.round(tab.top) : null, vh: innerHeight };
});
console.log(JSON.stringify(hit, null, 1));
// real mouse click at that point
await pg.mouse.click(hit.cx, hit.cy);
await wait(400);
console.log('after real click, question is:', await pg.evaluate(() => document.querySelector('.qtext')?.innerText.slice(0, 40)));
await b.close();
