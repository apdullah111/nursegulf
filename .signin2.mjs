import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
const ctx = await b.createBrowserContext();
const pg = await ctx.newPage();
await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await pg.goto('https://apdullah111.github.io/nursegulf/practice/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
await new Promise(r => setTimeout(r, 3500));
const out = {};
out.ngRootHtml = await pg.evaluate(() => (document.querySelector('.ng-root')?.innerHTML || '').slice(0, 200));
/* press the module's own Sign in the way the page's control does */
out.opened = await pg.evaluate(() => {
  try { window.NurseGulfAuth.open('signin'); return 'called open(signin)'; } catch (e) { return 'open threw: ' + String(e).slice(0, 80); }
});
await new Promise(r => setTimeout(r, 1800));
out.dialog = await pg.evaluate(() => {
  const vis = [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && e.getBoundingClientRect().width > 0 &&
    /Sign in|Create your account|Password|Email|activation code/i.test(e.textContent || '')).map(e => e.textContent.replace(/\s+/g, ' ').trim().slice(0, 60));
  const inputs = [...document.querySelectorAll('input')].filter(i => i.getBoundingClientRect().width > 0).map(i => (i.type || 'text') + ':' + (i.name || i.id || i.placeholder || '').slice(0, 24));
  return { visibleText: [...new Set(vis)].slice(0, 8), inputs: inputs.slice(0, 6) };
});
console.log(JSON.stringify(out, null, 1));
await pg.screenshot({ path: '/downloads/live-signin-dialog-390.png' });
await ctx.close();
await b.close();
