import puppeteer from 'puppeteer-core';
const B = 'https://apdullah111.github.io/nursegulf';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mk = async () => { const pg = await b.newPage(); await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true }); await pg.evaluateOnNewDocument(() => localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} }))); return pg; };

let pg = await mk();
await pg.goto(B + '/practice/all/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
await sleep(4000);
console.log('URL after load: ' + pg.url().replace(B, ''));
const pa = await pg.evaluate(() => {
  const t = document.body.innerText.replace(/\s+/g, ' ');
  const all = [...document.querySelectorAll('*')].filter(e => /^All sections$/i.test(e.textContent.trim()) && e.children.length === 0);
  return { hasAllSections: /All sections/i.test(t), nodes: all.map(e => e.tagName + '.' + e.className), head: t.slice(0, 300) };
});
console.log(JSON.stringify(pa, null, 1));
await pg.close();

pg = await mk();
await pg.goto(B + '/practice/?item=nclex-0001&cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
await sleep(4000);
const m = await pg.evaluate(() => {
  const out = { url: location.pathname + location.search, opts: [] };
  const cands = [...document.querySelectorAll('button, [role=button], li, .opt, .option, .iv-opt')]
    .filter(e => e.offsetParent && e.getBoundingClientRect().height > 10 && /[A-Za-z]/.test(e.textContent));
  const seen = new Set();
  for (const e of cands) {
    if (seen.has(e.textContent.trim().slice(0, 30))) continue;
    seen.add(e.textContent.trim().slice(0, 30));
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    const tn = [...e.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
    let lines = [];
    if (tn) { const rg = document.createRange(); rg.selectNodeContents(tn); lines = [...rg.getClientRects()].map(x => Math.round(x.height * 10) / 10); }
    out.opts.push({ cls: e.tagName + '.' + (e.className || ''), h: Math.round(r.height * 10) / 10, lh: cs.lineHeight, pad: cs.paddingTop + '/' + cs.paddingBottom, lines });
  }
  return out;
});
console.log(JSON.stringify(m, null, 1));
await pg.screenshot({ path: '/downloads/practice-nclex-0001-before.png' });
await pg.close();
await b.close();
