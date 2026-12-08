/* Walk the shipped dist's exam to a highlight item, answer it correctly through the UI,
   end the exam, and read the recorded score. */
import puppeteer from 'puppeteer-core';
import { spawn } from 'child_process';
const PORT = 5185, B = `http://localhost:${PORT}/nursegulf/mock/`;
const dev = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { const r = await fetch(B); if (r.ok) break; } catch {} await sleep(500); }
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 900 });
await p.setRequestInterception(true);
p.on('request', r => { if (/\/auth\/ng-(auth|redeem)\.js$/.test(r.url())) r.respond({ status: 200, contentType: 'text/javascript', body: ';' }); else r.continue(); });
await p.evaluateOnNewDocument(() => { localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'nclex', answers: {}, mocks: [], mistakes: {} })); localStorage.removeItem('ng.exam.v2'); });
await p.goto(B, { waitUntil: 'networkidle2' }); await sleep(1000);
await p.evaluate(() => { const c = [...document.querySelectorAll('.topic')].find(c => /Full simulation/.test(c.innerText)); const btn = c && [...c.querySelectorAll('button')].find(b => b.textContent.trim() === 'Start'); btn?.click(); });
await sleep(1500);
const pos = () => p.evaluate(() => (document.body.innerText.match(/(\d+) of (\d+)/) || [null, null, null]).slice(1));
console.log('start pos', JSON.stringify(await pos()));
for (let i = 0; i < 3; i++) { await p.evaluate(() => document.querySelector('.nc-next')?.click()); await sleep(400); }
console.log('after 3 next', JSON.stringify(await pos()));
// walk until a highlight item is on screen
let hit = null;
for (let i = 0; i < 90; i++) {
  const st = await p.evaluate(() => ({ seg: document.querySelectorAll('.nc .iv-hl-seg').length, pos: (document.body.innerText.match(/(\d+) of (\d+)/) || [])[1] }));
  if (st.seg > 0) { hit = st; break; }
  const advanced = await p.evaluate(() => { const n = document.querySelector('.nc-next'); if (!n || n.disabled) return false; n.click(); return true; });
  if (!advanced) { console.log('next blocked at', JSON.stringify(st)); break; }
  await sleep(300);
}
console.log('highlight found', JSON.stringify(hit));
if (hit) {
  // which item is on screen: match by its prompt text against the bank
  const info = await p.evaluate(async () => {
    const idx = await (await fetch('/nursegulf/bank/index.json')).json();
    const segs = [...document.querySelectorAll('.nc .iv-hl-seg')].map(e => e.textContent.trim());
    for (const f of (idx.files || [])) {
      if (f === '_fixtures.json') continue;
      const d = await (await fetch('/nursegulf/bank/' + f)).json();
      const arr = Array.isArray(d) ? d : (d.items || []);
      for (const it of arr) {
        if (it.item_type !== 'highlight') continue;
        const opts = (it.options || []).map(o => String(o).trim());
        if (opts.length && segs.length && opts.slice(0, segs.length).every((o, i) => o === segs[i])) {
          return { id: it.id, file: f, correctTexts: (it.correct_indices || []).map(i => opts[i]), opts: opts.length, segs: segs.length };
        }
      }
    }
    return { id: null, segs: segs.length, sample: segs.slice(0, 3) };
  });
  console.log('on-screen item', JSON.stringify(info));
  if (info.id) {
    const clicked = await p.evaluate((texts) => {
      const want = new Set(texts.map(s => String(s).trim()));
      let n = 0;
      document.querySelectorAll('.nc .iv-hl-seg').forEach(el => { if (want.has(el.textContent.trim())) { el.click(); n++; } });
      return n;
    }, info.correctTexts);
    console.log('segments clicked', clicked, 'of', (info.correctTexts || []).length);
    await sleep(600);
    // end the exam: Pause and exit, then confirm
    const trail = [];
    for (let i = 0; i < 8; i++) {
      const c = await p.evaluate(() => {
        const pats = [/^Pause and exit$/i, /^End exam$/i, /^Submit exam$/i, /^Submit$/i, /^Yes/i, /^End$/i, /^Finish$/i];
        for (const re of pats) { const b = [...document.querySelectorAll('button')].find(x => re.test(x.textContent.trim())); if (b) { b.click(); return b.textContent.trim(); } }
        return null;
      });
      if (!c) break;
      trail.push(c); await sleep(900);
    }
    const rec = await p.evaluate(() => { const st = JSON.parse(localStorage.getItem('ng.store.v2') || '{}'); return { mocks: (st.mocks || []).slice(-1), answers: Object.keys(st.answers || {}).length, body: document.body.innerText.slice(-200).replace(/\n+/g, ' | ') }; });
    console.log('trail', JSON.stringify(trail));
    console.log('record', JSON.stringify(rec));
  }
}
await b.close(); try { dev.kill('SIGTERM'); } catch {}
