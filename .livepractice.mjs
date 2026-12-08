/* Signed out /practice: does it serve ten items and then ask for an account? */
import puppeteer from 'puppeteer-core';
const B = 'https://apdullah111.github.io/nursegulf';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
const ctx = await b.createBrowserContext();
const pg = await ctx.newPage();
await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
const out = {};
const gate = () => pg.evaluate(() => {
  const vis = [...document.querySelectorAll('*')].filter(e => e.children.length === 0 &&
    /Create your account|Your code comes by hand|Activation code/i.test(e.textContent || '') &&
    e.getBoundingClientRect().width > 0).map(e => e.textContent.trim().slice(0, 40));
  return vis.slice(0, 2);
});
await pg.goto(B + '/practice/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 45000 });
await sleep(3000);
out.startButtons = await pg.evaluate(() => [...document.querySelectorAll('button')].map(x => (x.textContent || '').trim().slice(0, 24)).filter(Boolean).slice(0, 12));
/* click the first Start */
const s = await pg.evaluate(() => {
  const e = [...document.querySelectorAll('button')].find(x => /^Start/i.test((x.textContent || '').trim()));
  if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, label: e.textContent.trim().slice(0, 20) };
});
out.startClicked = s && s.label;
if (s) { await pg.mouse.click(s.x, s.y); await sleep(3000); }
out.afterStart = await pg.evaluate(() => ({
  url: location.pathname,
  counter: (document.body.innerText.match(/[^\n]{0,40}(free|Free|left)[^\n]{0,40}/g) || []).slice(0, 4),
  buttons: [...document.querySelectorAll('button')].map(x => (x.textContent || '').trim().slice(0, 20)).filter(Boolean).slice(0, 10),
  question: (document.querySelector('.q, .question, [class*=question]')?.innerText || '').replace(/\s+/g, ' ').slice(0, 120)
}));
/* answer cycles */
const trace = [];
for (let i = 1; i <= 12; i++) {
  const g = await gate();
  if (g.length) { trace.push({ i, gate: g }); break; }
  const step = await pg.evaluate(() => {
    const opts = [...document.querySelectorAll('label, [role=radio], .opt, button')]
      .filter(e => e.getBoundingClientRect().height > 20 && /^(A|B|C|D)\b/.test((e.textContent || '').trim()));
    const o = opts[0];
    if (o) { o.scrollIntoView({ block: 'center' }); const r = o.getBoundingClientRect(); return { kind: 'option', x: r.x + r.width / 2, y: r.y + r.height / 2, label: (o.textContent || '').trim().slice(0, 30) }; }
    const bt = [...document.querySelectorAll('button')].find(x => /Check|Submit|Next|Continue|Reveal/i.test(x.textContent || '') && x.getBoundingClientRect().height > 20);
    if (bt) { bt.scrollIntoView({ block: 'center' }); const r = bt.getBoundingClientRect(); return { kind: 'button', x: r.x + r.width / 2, y: r.y + r.height / 2, label: (bt.textContent || '').trim().slice(0, 30) }; }
    return null;
  });
  if (!step) { trace.push({ i, step: 'nothing clickable' }); break; }
  await pg.mouse.click(step.x, step.y);
  await sleep(1200);
  /* if a Check appeared, press it */
  const adv = await pg.evaluate(() => {
    const bt = [...document.querySelectorAll('button')].find(x => /Check|Submit|Next|Continue/i.test(x.textContent || '') && x.getBoundingClientRect().height > 20 && !x.disabled);
    if (!bt) return null; bt.scrollIntoView({ block: 'center' }); const r = bt.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, label: bt.textContent.trim().slice(0, 20) };
  });
  if (adv) { await pg.mouse.click(adv.x, adv.y); await sleep(1400); }
  const st = await pg.evaluate(() => ({
    n: (document.body.innerText.match(/(\d+)\s*(of|\/)\s*(\d+)/) || [])[0] || null,
    free: (document.body.innerText.match(/[^\n]{0,30}free[^\n]{0,30}/i) || [])[0] || null
  }));
  trace.push({ i, clicked: step.kind + ':' + step.label, adv: adv && adv.label, ...st });
  if (trace.length && trace[trace.length - 1].gate) break;
}
out.trace = trace.slice(0, 14);
out.finalGate = await gate();
await ctx.close();
console.log(JSON.stringify(out, null, 1));
await b.close();
