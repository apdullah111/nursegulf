import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
const out = {};
const ctx = await b.createBrowserContext();
const pg = await ctx.newPage();
await pg.setViewport({ width: 360, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await pg.goto('https://apdullah111.github.io/nursegulf/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
await new Promise(r => setTimeout(r, 4500));      // past the one-second intro
const find = sel => pg.evaluate(s => {
  const els = [...document.querySelectorAll(s)].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  return els.map(e => { const r = e.getBoundingClientRect(); return { cls: e.className, text: (e.textContent || '').trim().slice(0, 30), box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] }; });
}, sel);
out.headerSignin = await find('header.top .signin-link');
out.heroSignin = await find('.hero-signin .signin-link');
await pg.screenshot({ path: '/downloads/signin-entry-360-rest.png' });
const press = async sel => {
  const t = await pg.evaluate(s => { const e = [...document.querySelectorAll(s)].find(x => x.getBoundingClientRect().width > 0); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
  if (!t) return 'no control';
  await pg.mouse.click(t.x, t.y);
  await new Promise(r => setTimeout(r, 1800));
  return pg.evaluate(() => [...new Set([...document.querySelectorAll('*')].filter(e => e.children.length === 0 && e.getBoundingClientRect().width > 0 && /Sign in with|Create your account|Password/i.test(e.textContent || '')).map(e => e.textContent.trim().slice(0, 40)))].slice(0, 3));
};
out.afterHeaderPress = await press('header.top .signin-link');
await pg.screenshot({ path: '/downloads/signin-entry-360-after-header.png' });
/* close any dialog, then try the hero one */
await pg.keyboard.press('Escape');
await new Promise(r => setTimeout(r, 800));
out.afterHeroPress = await press('.hero-signin .signin-link');
await pg.screenshot({ path: '/downloads/signin-entry-360-after-hero.png' });
/* the More sheet entry */
out.moreSheet = await pg.evaluate(async () => {
  const btn = [...document.querySelectorAll('.tabbar button')].find(x => /More/i.test(x.textContent || ''));
  if (!btn) return 'no More tab';
  btn.click();
  await new Promise(r => setTimeout(r, 900));
  return [...document.querySelectorAll('.more-item, .sheet-in button')].map(x => (x.textContent || '').trim().slice(0, 24)).slice(0, 8);
});
await pg.screenshot({ path: '/downloads/signin-entry-360-more.png' });
console.log(JSON.stringify(out, null, 1));
await ctx.close();
await b.close();
