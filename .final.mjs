import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 1. exam controls at 360 on the live build
const ctx = await b.createBrowserContext(); const pg = await ctx.newPage();
await pg.setViewport({ width: 360, height: 640, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await pg.evaluateOnNewDocument(() => { localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} })); localStorage.removeItem('ng.exam.v2'); });
await pg.goto('https://apdullah111.github.io/nursegulf/mock/?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(1800);
await pg.evaluate(() => { const c = [...document.querySelectorAll('.topic')].find((x) => /Full simulation/.test(x.innerText)); [...c.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Start')?.click(); });
await sleep(1800);
await pg.evaluate(() => document.querySelector('.sn-btn.next.wide')?.click());
await sleep(900);
const R = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height), Math.round(b.left), Math.round(b.right)]; };
console.log('clock: ' + JSON.stringify(await pg.evaluate((f) => { const R = eval(f); return R(document.querySelector('.sn-clockbtn')); }, R.toString())));
await pg.evaluate(() => [...document.querySelectorAll('.sn-ic')][1]?.click());
await sleep(700);
console.log('clear+tiles+circ: ' + JSON.stringify(await pg.evaluate((f) => { const R = eval(f); const t = document.querySelector('.sn-q.tile'); return { clear: R(document.querySelector('.sn-clear')), tile: t ? R(t) : null, circ: [...document.querySelectorAll('.sn-circ')].map(R) }; }, R.toString())));
await ctx.close();
// 2. ranked posting counts on /cv/ with a CV fed in
const pg2 = await b.newPage();
await pg2.setViewport({ width: 1200, height: 1200 });
await pg2.goto('https://apdullah111.github.io/nursegulf/cv/?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(2200);
const cv = 'Fatima Al-Sayed, Registered Nurse\nRiyadh, Saudi Arabia\nBSN, King Saud University, 2019\nExperience: 4 years in the ICU at King Fahd Hospital, cardiac and medical ICU.\nSCFHS professional registration: valid.\nSkills: mechanical ventilation, EMR (Epic), IV therapy, wound care.\nCertifications: BLS, ACLS.\n';
await pg2.click('textarea');
await pg2.type('textarea', cv, { delay: 1 });
await sleep(300);
await pg2.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /Read it/i.test(x.textContent)); b?.click(); });
await sleep(3500);
for (const dest of ['Saudi Arabia','United Arab Emirates','Qatar']) {
  await pg2.evaluate((n) => { const el = [...document.querySelectorAll('button,[role=button],label')].find((e) => (e.textContent||'').trim() === n); el?.click(); }, dest);
  await sleep(1600);
  const out = await pg2.evaluate(() => {
    const all = [...document.querySelectorAll('h1,h2,h3,h4,h5')];
    const h = all.find((x) => /Postings you match most closely/i.test(x.textContent));
    if (!h) return { found: false };
    // walk the siblings that follow until the next heading of the same or higher rank
    let n = 0; let el = h.parentElement ? h.parentElement.nextElementSibling : h.nextElementSibling;
    let hops = 0;
    const count = (root) => root ? root.querySelectorAll('article,li').length : 0;
    while (el && hops < 6 && !/^H[1-4]$/.test(el.tagName)) { n += count(el); el = el.nextElementSibling; hops++; }
    return { found: true, counted: n, hops, nextTag: el ? el.tagName : null };
  });
  console.log('== ' + dest + ' ' + JSON.stringify(out));
}
await b.close();
