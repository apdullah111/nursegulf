/* Signed-out gate check, second pass: sim plays, mock gated, practice open for the free ten. */
import puppeteer from 'puppeteer-core';
const B = 'https://apdullah111.github.io/nursegulf';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
const out = {};

const gateState = pg => pg.evaluate(() => {
  const txt = document.body.innerText;
  const vis = [...document.querySelectorAll('*')].filter(e => e.children.length === 0 &&
    /Create your account|Key ID|activation code|Sign up|Your code comes by hand/i.test(e.textContent || '') &&
    e.getBoundingClientRect().width > 0).map(e => e.textContent.trim().slice(0, 60));
  return { gateTextVisible: vis.slice(0, 3), count: vis.length };
});
const clickable = pg => pg.evaluate(() => {
  const els = [...document.querySelectorAll('button, a[href], [role="button"]')]
    .filter(e => !e.closest('.ng-root, .ng-auth-user, .ng-menu, .ng-toast'))
    .filter(e => { const r = e.getBoundingClientRect(); return r.width > 20 && r.height > 20; })
    .filter(e => !/^(NurseGulf|Skip to content|Home)$/i.test((e.textContent || '').trim()));
  return els.slice(0, 6).map(e => ({ label: (e.textContent || '').trim().slice(0, 40) }));
});

/* 1. /mock signed out: a gated control must open the dialog */
{
  const ctx = await b.createBrowserContext();
  const pg = await ctx.newPage();
  await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await pg.goto(B + '/mock/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 45000 });
  await sleep(3000);
  out.mockControls = await clickable(pg);
  const t = await pg.evaluate(() => {
    const els = [...document.querySelectorAll('button, a[href], [role="button"]')]
      .filter(e => !e.closest('.ng-root, .ng-auth-user, .ng-menu, .ng-toast'))
      .filter(e => { const r = e.getBoundingClientRect(); return r.width > 20 && r.height > 20; })
      .filter(e => !/^(NurseGulf|Skip to content|Home)$/i.test((e.textContent || '').trim()));
    const e = els[0]; if (!e) return null;
    e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, label: (e.textContent || '').trim().slice(0, 40) };
  });
  out.mockClicked = t && t.label;
  if (t) { await pg.mouse.click(t.x, t.y); await sleep(2200); }
  out.mockAfterClick = await gateState(pg);
  await ctx.close();
}

/* 2. /practice signed out: the free ten are open, and the counter says so */
{
  const ctx = await b.createBrowserContext();
  const pg = await ctx.newPage();
  await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await pg.goto(B + '/practice/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 45000 });
  await sleep(3000);
  out.practiceBar = await pg.evaluate(() => document.querySelector('.practice-bar')?.innerText.replace(/\s+/g, ' ').trim().slice(0, 200) || null);
  out.practiceFreeText = await pg.evaluate(() => {
    const m = document.body.innerText.match(/[^\n]{0,60}(free|Free)[^\n]{0,60}/g);
    return m ? m.slice(0, 3) : null;
  });
  const t = await pg.evaluate(() => {
    const els = [...document.querySelectorAll('button, a[href], [role="button"]')]
      .filter(e => !e.closest('.ng-root, .ng-auth-user, .ng-menu, .ng-toast'))
      .filter(e => { const r = e.getBoundingClientRect(); return r.width > 20 && r.height > 20; })
      .filter(e => !/^(NurseGulf|Skip to content|Home)$/i.test((e.textContent || '').trim()));
    const e = els[0]; if (!e) return null;
    e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, label: (e.textContent || '').trim().slice(0, 40) };
  });
  out.practiceClicked = t && t.label;
  if (t) { await pg.mouse.click(t.x, t.y); await sleep(2200); }
  out.practiceAfterClick = await gateState(pg);
  out.practiceUrl = pg.url();
  await ctx.close();
}

/* 3. /sim signed out: the same probe as before, unchanged */
{
  const ctx = await b.createBrowserContext();
  const pg = await ctx.newPage();
  await pg.setViewport({ width: 360, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const cdp = await pg.target().createCDPSession();
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent',
    { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, radiusX: 6, radiusY: 6, force: 1 }] });
  const errs = [];
  pg.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await pg.goto(B + '/sim/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 45000 });
  await sleep(2500);
  await pg.evaluate(() => { const m = document.querySelector('.sim-modal'); const x = m && m.querySelector('button'); if (x) x.click(); });
  await sleep(600);
  await pg.evaluate(() => { const s = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Start'); if (s) s.click(); });
  await sleep(900);
  await pg.evaluate(() => { const t = document.querySelector('.sim-cabtab'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
  await sleep(400);
  await pg.evaluate(() => { const f = [...document.querySelectorAll('.sim-cats button')].find(x => /Lines and access/i.test(x.textContent)); if (f) f.click(); });
  await sleep(500);
  const g = await pg.evaluate(() => {
    const it = [...document.querySelectorAll('.sim-item')].find(x => /cannula/i.test(x.textContent));
    if (!it) return null; it.scrollIntoView({ block: 'center' });
    const gr = it.querySelector('.sim-grip'); if (!gr) return null;
    const r = gr.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  if (g) {
    await touch('touchStart', g.x, g.y); await sleep(400);
    const z = await pg.evaluate(() => { const el = document.querySelector('[data-drop="hand"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    if (z) {
      for (let i = 1; i <= 8; i++) { await touch('touchMove', g.x + (z.x - g.x) * i / 8, g.y + (z.y - g.y) * i / 8); await sleep(35); }
      await sleep(120); await touch('touchEnd', z.x, z.y); await sleep(900);
    }
  }
  out.simToast = await pg.evaluate(() => document.querySelector('.sim-toast')?.textContent?.trim() || null);
  out.simCaseStarted = await pg.evaluate(() => Array.from(document.querySelectorAll('.sim-log .l')).map(x => x.textContent.trim()).slice(-2));
  out.simGate = await gateState(pg);
  out.simPageErrors = errs.slice(0, 3);
  await ctx.close();
}
console.log(JSON.stringify(out, null, 1));
await b.close();
