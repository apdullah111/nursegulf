import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
const out = {};
for (const w of [390, 360]) {
  const ctx = await b.createBrowserContext();
  const pg = await ctx.newPage();
  await pg.setViewport({ width: w, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await pg.goto('https://apdullah111.github.io/nursegulf/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
  await new Promise(r => setTimeout(r, 4000));   // past the intro
  const r = await pg.evaluate(() => {
    const vis = e => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 4 && b.height > 4 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const all = [...document.querySelectorAll('button, a, [role=button], .ng-auth-user, .ng-root *')];
    const cands = all.filter(vis).map(e => ({ t: (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28), tag: e.tagName, cls: (typeof e.className === 'string' ? e.className : '').slice(0, 26), aria: e.getAttribute('aria-label') || '', box: (() => { const b = e.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; })() }))
      .filter(o => o.t || o.aria);
    const authish = cands.filter(o => /sign in|log in|account|profile|my account|redeem|activation/i.test(o.t + ' ' + o.aria + ' ' + o.cls));
    return { totalVisible: cands.length, authish: authish.slice(0, 10), ngRoot: (document.querySelector('.ng-root')?.innerText || '').replace(/\s+/g, ' ').slice(0, 80), headerText: (document.querySelector('header.top')?.innerText || '').replace(/\s+/g, ' ').slice(0, 80) };
  });
  await pg.screenshot({ path: `/downloads/signin-rest-${w}.png` });
  /* press the first auth-ish control if there is one */
  if (r.authish.length) {
    const c = r.authish[0];
    const t = await pg.evaluate(t => {
      const vis = e => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 4 && b.height > 4 && cs.display !== 'none'; };
      const e = [...document.querySelectorAll('button, a, [role=button], .ng-auth-user')].filter(vis).find(x => (x.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28) === t);
      if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }, c.t);
    if (t) { await pg.mouse.click(t.x, t.y); await new Promise(x => setTimeout(x, 2000)); }
  }
  out[w] = { ...r, dialog: await pg.evaluate(() => [...new Set([...document.querySelectorAll('*')].filter(e => e.children.length === 0 && e.getBoundingClientRect().width > 0 && /Sign in|Create your account|Password/i.test(e.textContent || '')).map(e => e.textContent.trim().slice(0, 40)))].slice(0, 5)) };
  await pg.screenshot({ path: `/downloads/signin-after-${w}.png` });
  await ctx.close();
}
console.log(JSON.stringify(out, null, 1));
await b.close();
