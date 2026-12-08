/* Signed-out gate check on the LIVE site: /sim/ must play, /practice must gate. */
import puppeteer from 'puppeteer-core';
const B = 'https://apdullah111.github.io/nursegulf';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
const out = {};

/* ---------- 1. /sim/ signed out ---------- */
{
  const ctx = await b.createBrowserContext();          // no cookies, no storage: a real signed-out visitor
  const pg = await ctx.newPage();
  await pg.setViewport({ width: 360, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const cdp = await pg.target().createCDPSession();
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent',
    { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, radiusX: 6, radiusY: 6, force: 1 }] });
  await pg.goto(B + '/sim/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 45000 });
  await sleep(2500);
  out.simGateTextAtLoad = await pg.evaluate(() => /Create your account|Key ID|activation code/i.test(document.body.innerText));
  await pg.evaluate(() => { const m = document.querySelector('.sim-modal'); const x = m && m.querySelector('button'); if (x) x.click(); });
  await sleep(600);
  await pg.evaluate(() => { const s = Array.from(document.querySelectorAll('button')).find(x => x.textContent.trim() === 'Start'); if (s) s.click(); });
  await sleep(900);
  await pg.evaluate(() => { const t = document.querySelector('.sim-cabtab'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
  await sleep(400);
  await pg.evaluate(() => { const f = Array.from(document.querySelectorAll('.sim-cats button')).find(x => /Lines and access/i.test(x.textContent)); if (f) f.click(); });
  await sleep(500);
  const g = await pg.evaluate(() => {
    const it = Array.from(document.querySelectorAll('.sim-item')).find(x => /cannula/i.test(x.textContent));
    if (!it) return null; it.scrollIntoView({ block: 'center' });
    const gr = it.querySelector('.sim-grip'); if (!gr) return null;
    const r = gr.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  out.simGrip = g;
  if (g) {
    await touch('touchStart', g.x, g.y); await sleep(400);
    const z = await pg.evaluate(() => { const el = document.querySelector('[data-drop="hand"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    if (z) {
      for (let i = 1; i <= 8; i++) { await touch('touchMove', g.x + (z.x - g.x) * i / 8, g.y + (z.y - g.y) * i / 8); await sleep(35); }
      await sleep(120); await touch('touchEnd', z.x, z.y); await sleep(900);
    }
    out.simToast = await pg.evaluate(() => document.querySelector('.sim-toast')?.textContent?.trim() || null);
    out.simLog = await pg.evaluate(() => Array.from(document.querySelectorAll('.sim-log .l')).map(x => x.textContent.trim()).slice(-2));
  }
  out.simGateDialogOpen = await pg.evaluate(() => [...document.querySelectorAll('*')].some(e => e.children.length === 0 && /Create your account|Key ID|activation code/i.test(e.textContent || '') && e.getBoundingClientRect().width > 0));
  await ctx.close();
}

/* ---------- 2. /practice signed out ---------- */
{
  const ctx = await b.createBrowserContext();
  const pg = await ctx.newPage();
  await pg.setViewport({ width: 360, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await pg.goto(B + '/practice/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 45000 });
  await sleep(3000);
  out.practiceBar = await pg.evaluate(() => document.querySelector('.practice-bar')?.innerText.replace(/\s+/g, ' ').trim().slice(0, 160) || null);
  const target = await pg.evaluate(() => {
    const els = Array.from(document.querySelectorAll('button, a[href], [role="button"]'))
      .filter(e => !e.closest('.ng-root, .ng-auth-user, .ng-menu, .ng-toast'))
      .filter(e => { const r = e.getBoundingClientRect(); return r.width > 8 && r.height > 8; });
    const e = els[0]; if (!e) return null;
    const r = e.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, label: (e.textContent || '').trim().slice(0, 40) };
  });
  out.practiceFirstControl = target;
  if (target) { await pg.mouse.click(target.x, target.y); await sleep(2000); }
  out.practiceGateOpen = await pg.evaluate(() => {
    const txt = document.body.innerText;
    const dialog = document.querySelector('.ng-root dialog, .ng-root [role="dialog"], .ng-auth-dialog, .ng-modal');
    return { gateText: /Create your account|Key ID|activation code|Sign up/i.test(txt), dialogPresent: !!dialog };
  });
  await ctx.close();
}
console.log(JSON.stringify(out, null, 1));
await b.close();
