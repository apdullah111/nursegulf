/* Cold signed-out 1280: one pointer click on Practice, then capture the create-account dialog. */
import puppeteer from 'puppeteer-core';
const B = 'https://apdullah111.github.io/nursegulf/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 1280, height: 900 });
await p.setCacheEnabled(false);
const waitFor = async (fn, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await p.evaluate(fn)) return true; } catch {} await sleep(200); } return false; };
await p.goto(B + '?cb=' + Date.now(), { waitUntil: 'load', timeout: 60000 });
await waitFor(() => !!([...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Practice')), 20000);
await sleep(2500);
const box = await p.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Practice'); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
await p.mouse.click(box.x, box.y);
const opened = await waitFor(() => !!document.querySelector('[role=dialog], dialog'), 12000);
await sleep(2500);
const dump = await p.evaluate(() => {
  const d = document.querySelector('[role=dialog], dialog');
  if (!d) return { none: true };
  const r = d.getBoundingClientRect();
  return {
    heading: (d.querySelector('h1,h2,h3') || {}).textContent,
    rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
    text: d.innerText.replace(/\n+/g, ' | ').slice(0, 700),
    inputs: [...d.querySelectorAll('input')].map(i => ({ type: i.type, placeholder: i.placeholder, label: i.getAttribute('aria-label') })),
    visible: getComputedStyle(d).opacity + '/' + getComputedStyle(d).display
  };
});
console.log('opened on one click:', opened);
console.log(JSON.stringify(dump, null, 1).slice(0, 1600));
await p.screenshot({ path: '/downloads/ng-create-account-1280.png' });
console.log('saved ng-create-account-1280.png');
await b.close();
