import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
const ctx = await b.createBrowserContext();
const pg = await ctx.newPage();
await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
const errs = [];
pg.on('pageerror', e => errs.push(String(e).slice(0, 140)));
pg.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 140)); });
await pg.goto('https://apdullah111.github.io/nursegulf/practice/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
await new Promise(r => setTimeout(r, 3500));
const out = {};
out.scripts = await pg.evaluate(() => [...document.querySelectorAll('script[src]')].map(s => s.getAttribute('src')).filter(s => /auth|redeem/.test(s)));
out.authAtLoad = await pg.evaluate(() => typeof window.NurseGulfAuth);
out.ownUi = await pg.evaluate(() => {
  const root = document.querySelector('.ng-root');
  if (!root) return { present: false };
  const btn = [...root.querySelectorAll('button, a')].map(x => ({ t: (x.textContent || '').trim().slice(0, 20), r: x.getBoundingClientRect().width > 0 }));
  return { present: true, buttons: btn.slice(0, 8) };
});
/* force-load the module and see whether it defines the global */
out.forced = await pg.evaluate(() => new Promise(res => {
  const s = document.createElement('script');
  s.src = '/nursegulf/auth/ng-auth.js?probe=' + Date.now();
  s.onload = () => res({ loaded: true, type: typeof window.NurseGulfAuth, keys: window.NurseGulfAuth ? Object.keys(window.NurseGulfAuth).slice(0, 8) : null });
  s.onerror = () => res({ loaded: false });
  document.head.appendChild(s);
}));
out.errors = errs.slice(0, 4);
console.log(JSON.stringify(out, null, 1));
await ctx.close();
await b.close();
