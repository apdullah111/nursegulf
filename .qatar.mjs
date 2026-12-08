import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pg = await b.newPage();
await pg.setViewport({ width: 1200, height: 1200 });
await pg.goto('https://apdullah111.github.io/nursegulf/cv/?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(2500);
const cv = 'Fatima Al-Sayed, Registered Nurse\nRiyadh, Saudi Arabia\nBSN, King Saud University, 2019\nExperience: 4 years in the ICU at King Fahd Hospital, cardiac and medical ICU.\nSCFHS professional registration: valid.\nSkills: mechanical ventilation, EMR (Epic), IV therapy, wound care.\nCertifications: BLS, ACLS.\n';
await pg.click('textarea'); await pg.type('textarea', cv, { delay: 1 }); await sleep(300);
await pg.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /Read it/i.test(x.textContent)); b?.click(); });
await sleep(3500);
for (const dest of ['Qatar','Saudi Arabia','United Arab Emirates']) {
  await pg.evaluate((n) => { const el = [...document.querySelectorAll('button,[role=button],label')].find((e) => (e.textContent||'').trim() === n); el?.click(); }, dest);
  await sleep(1600);
  const out = await pg.evaluate(() => {
    const txt = document.body.innerText;
    const lines = txt.split('\n').map((l) => l.trim()).filter((l) => /postings|readable|holds|Worth knowing|No requirement file|cannot be ranked/i.test(l));
    const anchors = [...document.querySelectorAll('a[href]')].filter((a) => { const t = a.textContent.trim(); return t.length > 25 && /job|http/i.test(a.getAttribute('href') || ''); });
    const sa = (txt.match(/\((\d+) of (\d+) readable\)/) || []);
    return { lines: lines.slice(0, 6), rankedLinks: anchors.length, readable: sa[1] ? sa[1] + ' of ' + sa[2] : null };
  });
  console.log('== ' + dest + ' ' + JSON.stringify(out));
}
await b.close();
