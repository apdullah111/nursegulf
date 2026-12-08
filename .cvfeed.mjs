import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pg = await b.newPage();
await pg.setViewport({ width: 1200, height: 1200 });
await pg.goto('https://apdullah111.github.io/nursegulf/cv/?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
await sleep(2500);
const has = await pg.evaluate(() => ({ ta: !!document.querySelector('textarea'), file: !!document.querySelector('input[type=file]') }));
console.log('inputs: ' + JSON.stringify(has));
if (has.ta) {
  const cv = 'Fatima Al-Sayed, Registered Nurse\nRiyadh, Saudi Arabia\nBSN, King Saud University, 2019\nExperience: 4 years in the ICU at King Fahd Hospital, cardiac and medical ICU.\nSCFHS professional registration: valid.\nSkills: mechanical ventilation, EMR (Epic), IV therapy, wound care.\nCertifications: BLS, ACLS.\n';
  await pg.click('textarea');
  await pg.evaluate(() => { const t = document.querySelector('textarea'); t.focus(); t.value = ''; });
  await pg.type('textarea', cv, { delay: 1 });
  await sleep(400);
  await pg.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /Read it/i.test(x.textContent)); b?.click(); });
  await sleep(3500);
}
for (const dest of ['Saudi Arabia','United Arab Emirates','Qatar']) {
  await pg.evaluate((n) => { const el = [...document.querySelectorAll('button,[role=button],label')].find((e) => (e.textContent||'').trim() === n); el?.click(); }, dest);
  await sleep(1500);
  const lines = await pg.evaluate(() => document.body.innerText.split('\n').map((l)=>l.trim()).filter((l) => /postings|readable|ranked|holds no|ranked|can be read|cannot be read|feed/i.test(l)));
  console.log('== ' + dest + ' :: ' + JSON.stringify(lines.slice(0, 8)));
}
await pg.screenshot({ path: '/downloads/cv-live-fed.png', fullPage: false });
await b.close();
