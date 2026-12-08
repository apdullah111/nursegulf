/* Separating probe: does the intro overlay eat the tap, or does the interceptor need two clicks? */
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
  gateVisible: [...document.querySelectorAll('h1,h2,h3,div')].some(e => /^Create your account$/.test((e.textContent || '').trim()) && e.getBoundingClientRect().width > 100),
  hasKeyField: !!document.querySelector('input[placeholder="Paste your activation code"]')
}));
const practiceBox = () => p.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Practice'); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
console.log('cold', JSON.stringify(await state()));
// click an empty part of the intro overlay, away from any control
await p.mouse.click(40, 870);
await sleep(2000);
console.log('after a tap on empty overlay area', JSON.stringify(await state()));
// now exactly one click on Practice
const bx = await practiceBox();
await p.mouse.click(bx.x, bx.y);
await sleep(2500);
console.log('after ONE click on Practice post-overlay', JSON.stringify(await state()));
await p.screenshot({ path: '/downloads/ng-postoverlay-1280.png' });
await b.close();
