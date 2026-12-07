import puppeteer from 'puppeteer-core';
const URL = process.argv[2] || 'https://gulf-nursing-practice.surge.sh/';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome-stable', args: ['--no-sandbox'] });
const pg = await b.newPage();
await pg.setViewport({ width: 390, height: 844, isMobile: true });
pg.on('pageerror', e => console.log('PAGEERROR', String(e).slice(0, 300)));
pg.on('console', m => { if (m.type() === 'error') console.log('CONSOLE_ERR', m.text().slice(0, 200)); });
await pg.goto(URL, { waitUntil: 'networkidle0' });
const wait = ms => new Promise(r => setTimeout(r, ms));
const clickText = async t => pg.evaluate(x => { const e = [...document.querySelectorAll('button,a')].find(b => b.textContent.trim().startsWith(x) && b.getBoundingClientRect().width > 0); if (!e) return false; e.click(); return true; }, t);

await clickText('Practice'); await wait(400);
let stalls = 0;
for (let i = 0; i < 40; i++) {
  const state = await pg.evaluate(() => ({
    q: document.querySelector('.qtext')?.innerText?.slice(0, 40) || null,
    opts: document.querySelectorAll('.opt').length,
    checked: !!document.querySelector('.why'),
    next: [...document.querySelectorAll('button')].some(b => /Next question|See results/.test(b.textContent)),
  }));
  if (!state.opts) { console.log('STALL: no options at iteration', i, JSON.stringify(state)); stalls++; break; }
  const t0 = Date.now();
  await pg.evaluate(() => document.querySelectorAll('.opt')[Math.floor(Math.random() * 4)]?.click());
  await wait(80);
  const ok = await clickText('Check answer');
  if (!ok) { console.log('STALL: no Check answer at', i); stalls++; break; }
  await wait(120);
  const hasWhy = await pg.evaluate(() => !!document.querySelector('.why'));
  if (!hasWhy) { console.log('STALL: explanation missing at', i, JSON.stringify(await pg.evaluate(() => document.querySelector('.qtext')?.innerText))); stalls++; break; }
  const n = await pg.evaluate(() => { const e = [...document.querySelectorAll('button')].find(b => /Next question|See results/.test(b.textContent)); if (!e) return false; e.click(); return true; });
  if (!n) { console.log('STALL: no Next at', i); stalls++; break; }
  await wait(200);
  const dt = Date.now() - t0;
  const after = await pg.evaluate(() => ({ ring: !!document.querySelector('.score'), q: document.querySelector('.qtext')?.innerText?.slice(0, 30) || null }));
  if (dt > 3000) console.log('slow', i, dt);
  if (after.ring) { console.log('finished at', i + 1, 'questions, ring shown'); break; }
  if (!after.q) { console.log('STALL: blank after next at', i); stalls++; break; }
}
console.log('practice stalls:', stalls);

// mock run
await pg.evaluate(() => [...document.querySelectorAll('.tabbar button,.nav-d button')].find(b => b.offsetParent && b.textContent.startsWith('Mock')).click());
await wait(400);
await clickText('Full mock'); await wait(800);
let mstalls = 0;
for (let i = 0; i < 30; i++) {
  const has = await pg.evaluate(() => document.querySelectorAll('.opt').length);
  if (!has) { console.log('MOCK STALL at', i); mstalls++; break; }
  await pg.evaluate(() => document.querySelectorAll('.opt')[1]?.click());
  await wait(60);
  await clickText('Next'); await wait(150);
  const timer = await pg.evaluate(() => document.querySelector('.timer')?.innerText);
  if (!timer) { console.log('MOCK timer gone at', i); mstalls++; break; }
}
await clickText('Finish'); await wait(200);
await pg.evaluate(() => { const e = [...document.querySelectorAll('.mantine-Modal-body button')].find(b => b.textContent.trim() === 'Submit'); if (e) e.click(); });
await wait(800);
const results = await pg.evaluate(() => ({ score: document.querySelector('.score')?.innerText?.slice(0, 40) || null, reviews: document.querySelectorAll('.review').length }));
console.log('mock stalls:', mstalls, JSON.stringify(results));
await b.close();
