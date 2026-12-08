/* /sim/ at 360 on the live build: header and tab bar gone, brief paragraph above the fold. */
import puppeteer from 'puppeteer-core';
const B = 'https://apdullah111.github.io/nursegulf/sim/?cb=' + Date.now();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
const ctx = await b.createBrowserContext();
const pg = await ctx.newPage();
await pg.setViewport({ width: 360, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await pg.goto(B, { waitUntil: 'domcontentloaded', timeout: 45000 });
await sleep(2500);
const chrome = () => pg.evaluate(() => {
  const top = document.querySelector('header.top');
  const tab = document.querySelector('.tabbar');
  const vis = e => { if (!e) return 'absent'; const cs = getComputedStyle(e); const r = e.getBoundingClientRect();
    return cs.display === 'none' ? 'display:none' : (r.width > 0 && r.height > 0 ? `visible ${Math.round(r.width)}x${Math.round(r.height)}` : 'zero-size'); };
  return { header: vis(top), headerClass: top ? top.className : null, tabbar: vis(tab), tabbarClass: tab ? tab.className : null };
});
const out = { atLoad: await chrome() };
await pg.screenshot({ path: '/downloads/sim-360-picker.png' });
out.visibleText = await pg.evaluate(() => document.body.innerText.replace(/\n{2,}/g, '\n').slice(0, 700));
/* open the case: dismiss modal then Start */
await pg.evaluate(() => { const m = document.querySelector('.sim-modal'); const x = m && m.querySelector('button'); if (x) x.click(); });
await sleep(700);
await pg.evaluate(() => { const s = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Start'); if (s) s.click(); });
await sleep(1600);
out.afterStart = await chrome();
out.brief = await pg.evaluate(() => {
  const pick = sel => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect();
    return { sel, text: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 300), top: Math.round(r.top), bottom: Math.round(r.bottom), inFold: r.bottom <= innerHeight }; };
  const cands = ['.sim-brief', '.sim-case-brief', '[class*=brief]'].map(pick).filter(Boolean);
  const clock = [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && /compressed|clock/i.test(e.textContent || ''))
    .map(e => { const r = e.getBoundingClientRect(); return { text: e.textContent.replace(/\s+/g, ' ').trim().slice(0, 260), top: Math.round(r.top), bottom: Math.round(r.bottom), inFold: r.bottom <= innerHeight && r.top >= 0 }; });
  return { cands, clock: clock.slice(0, 3), innerHeight };
});
await pg.screenshot({ path: '/downloads/sim-360-brief.png' });
console.log(JSON.stringify(out, null, 1));
await ctx.close();
await b.close();
