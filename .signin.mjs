import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
const ctx = await b.createBrowserContext();
const pg = await ctx.newPage();
await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
const errs = [];
pg.on('pageerror', e => errs.push(String(e).slice(0, 120)));
await pg.goto('https://apdullah111.github.io/nursegulf/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
await new Promise(r => setTimeout(r, 3000));
const out = {};
out.authGlobal = await pg.evaluate(() => ({ type: typeof window.NurseGulfAuth, keys: window.NurseGulfAuth && typeof window.NurseGulfAuth === 'object' ? Object.keys(window.NurseGulfAuth).slice(0, 8) : null }));
out.signInControl = await pg.evaluate(() => {
  const e = [...document.querySelectorAll('button, a, [role=button]')].find(x => /^(Sign in|Log in|Sign In)$/i.test((x.textContent || '').trim()));
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, label: e.textContent.trim(), inOwnUi: !!e.closest('.ng-root') };
});
if (out.signInControl) { await pg.mouse.click(out.signInControl.x, out.signInControl.y); await new Promise(r => setTimeout(r, 2200)); }
out.dialog = await pg.evaluate(() => {
  const vis = [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && e.getBoundingClientRect().width > 0 &&
    /Sign in|Create your account|Email|Password|activation code/i.test(e.textContent || '')).map(e => e.textContent.replace(/\s+/g, ' ').trim().slice(0, 50));
  const inputs = [...document.querySelectorAll('input')].filter(i => i.getBoundingClientRect().width > 0).map(i => i.type + ':' + (i.name || i.id || ''));
  return { visibleText: [...new Set(vis)].slice(0, 6), inputs: inputs.slice(0, 5) };
});
out.errors = errs.slice(0, 3);
console.log(JSON.stringify(out, null, 1));
await pg.screenshot({ path: '/downloads/live-signin-390.png' });
await ctx.close();
await b.close();
