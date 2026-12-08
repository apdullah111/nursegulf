/* Cold 1280: what the intro overlay does to the first click, and the create-account form. */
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
const state = () => p.evaluate(() => ({
  overlay: document.body.innerText.includes('TAP ANYWHERE TO SKIP'),
  gate: [...document.querySelectorAll('*')].some(e => e.children.length === 0 && /Key ID|activation code|Create your account/i.test(e.textContent || '') && e.getBoundingClientRect().width > 0),
  url: location.hash
}));
const practiceBox = () => p.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Practice'); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
console.log('cold state', JSON.stringify(await state()));
// click 1: on the Practice control
let bx = await practiceBox();
await p.mouse.click(bx.x, bx.y);
await sleep(2500);
console.log('after ONE click on Practice', JSON.stringify(await state()));
// click 2: on the Practice control again
bx = await practiceBox();
await p.mouse.click(bx.x, bx.y);
await sleep(2500);
console.log('after a SECOND click on Practice', JSON.stringify(await state()));
const form = await p.evaluate(() => {
  const t = document.body.innerText;
  const i = t.indexOf('Create your account');
  return { hasForm: i >= 0, slice: i >= 0 ? t.slice(i, i + 500).replace(/\n+/g, ' | ') : t.slice(0, 200).replace(/\n+/g, ' | '), inputs: [...document.querySelectorAll('input')].map(x => ({ ph: x.placeholder, al: x.getAttribute('aria-label') })) };
});
console.log('FORM', JSON.stringify(form).slice(0, 900));
await p.screenshot({ path: '/downloads/ng-create-account-1280.png' });
console.log('saved ng-create-account-1280.png');
await b.close();
