/* /practice signed out: the ten-run allowance and the wall at eleven. */
import puppeteer from 'puppeteer-core';
const B = 'https://apdullah111.github.io/nursegulf';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
const out = {};
const gate = pg => pg.evaluate(() => [...document.querySelectorAll('*')].filter(e => e.children.length === 0 &&
  /Create your account|Your code comes by hand/i.test(e.textContent || '') && e.getBoundingClientRect().width > 0)
  .map(e => e.textContent.trim().slice(0, 30)).slice(0, 2));

/* A. what the options look like */
{
  const ctx = await b.createBrowserContext(); const pg = await ctx.newPage();
  await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await pg.goto(B + '/practice/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 45000 });
  await sleep(3200);
  out.counter = await pg.evaluate(() => (document.body.innerText.match(/Question \d+ of \d+[^\n]{0,30}/) || [])[0] || null);
  out.optionCandidates = await pg.evaluate(() => {
    const els = [...document.querySelectorAll('label, button, li, [role=radio], [class*=opt]')]
      .filter(e => e.getBoundingClientRect().height > 18).slice(0, 10)
      .map(e => ({ tag: e.tagName, cls: (e.className || '').toString().slice(0, 40), txt: (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50) }));
    return els;
  });
  await ctx.close();
}

/* B. ten answers already spent: the next click must ask for an account */
{
  const ctx = await b.createBrowserContext(); const pg = await ctx.newPage();
  await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await pg.evaluateOnNewDocument(() => {
    const answers = {}; for (let i = 1; i <= 10; i++) answers['probe-' + i] = { a: 0, ok: true };
    localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers, mocks: [], mistakes: {} }));
  });
  await pg.goto(B + '/practice/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 45000 });
  await sleep(3200);
  out.counterAtTen = await pg.evaluate(() => (document.body.innerText.match(/Question \d+ of \d+[^\n]{0,30}/) || [])[0] || null);
  out.gateBefore = await gate(pg);
  const t = await pg.evaluate(() => {
    const els = [...document.querySelectorAll('button, label, [role=radio], [class*=opt]')]
      .filter(e => !e.closest('.ng-root, .ng-auth-user, .ng-menu, .ng-toast'))
      .filter(e => { const r = e.getBoundingClientRect(); return r.width > 20 && r.height > 18; })
      .filter(e => !/^(NurseGulf|Home|Study|Practice|Mock exam|ICU simulator|Mistakes|Analytics|Jobs|CV check|Scholarships|Pathways|Menu|Search)$/i.test((e.textContent || '').trim()));
    const e = els[0]; if (!e) return null;
    e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, label: (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40), cls: (e.className || '').toString().slice(0, 30) };
  });
  out.clickedAtTen = t;
  if (t) { await pg.mouse.click(t.x, t.y); await sleep(2200); }
  out.gateAfter = await gate(pg);
  await ctx.close();
}
console.log(JSON.stringify(out, null, 1));
await b.close();
