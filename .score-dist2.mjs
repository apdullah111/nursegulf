/* Prove the SHIPPED dist scores a highlight item, using the app's own scorer.
   Start the full sim in the built dist, fill ng.exam.v2.answers from the bank's own correct
   answers, walk to the end, submit, read the score the app recorded. Then a control where one
   highlight answer is deliberately wrong, which must cost exactly one mark. */
import puppeteer from 'puppeteer-core';
import { spawn } from 'child_process';
const PORT = 5184, B = `http://localhost:${PORT}/nursegulf/mock/`;
const dev = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { const r = await fetch(B); if (r.ok) break; } catch {} await sleep(500); }
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });

const run = async (flipHighlight, verbose) => {
  const p = await b.newPage(); await p.setViewport({ width: 1280, height: 900 });
  await p.setRequestInterception(true);
  p.on('request', r => { if (/\/auth\/ng-(auth|redeem)\.js$/.test(r.url())) r.respond({ status: 200, contentType: 'text/javascript', body: ';' }); else r.continue(); });
  await p.evaluateOnNewDocument(() => { localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'nclex', answers: {}, mocks: [], mistakes: {} })); localStorage.removeItem('ng.exam.v2'); });
  await p.goto(B, { waitUntil: 'networkidle2' }); await sleep(1000);
  await p.evaluate(() => { const c = [...document.querySelectorAll('.topic')].find(c => /Full simulation/.test(c.innerText)); const btn = c && [...c.querySelectorAll('button')].find(b => b.textContent.trim() === 'Start'); btn?.click(); });
  await sleep(1500);
  const res = await p.evaluate(async (flip) => {
    const bank = {};
    const idx = await (await fetch('/nursegulf/bank/index.json')).json();
    for (const f of (idx.files || [])) {
      if (f === '_fixtures.json') continue;
      const d = await (await fetch('/nursegulf/bank/' + f)).json();
      const arr = Array.isArray(d) ? d : (d.items || []);
      for (const it of arr) bank[it.id] = it;
    }
    const s = JSON.parse(localStorage.getItem('ng.exam.v2'));
    const ids = s.itemIds || [];
    const types = {}; let flipped = null;
    for (const id of ids) {
      const it = bank[id]; if (!it) continue;
      const t = it.item_type; types[t] = (types[t] || 0) + 1;
      const ci = it.correct_indices || [];
      let a;
      if (t === 'highlight') { a = (flip && flipped === null) ? [...ci, 9999] : [...ci]; if (flip && flipped === null) flipped = id; }
      else if (t === 'matrix') { a = ((it.interaction && it.interaction.rows) || []).map(r => r.correct_column); }
      else if (t === 'cloze') { a = ci[0]; }
      else { a = [...ci]; }
      s.answers[id] = a;
    }
    localStorage.setItem('ng.exam.v2', JSON.stringify(s));
    return { n: ids.length, types, flipped, answersWritten: Object.keys(s.answers).length };
  }, flipHighlight);
  // step to the last item and finish
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('ng.exam.v2')); s.index = (s.itemIds || []).length - 1; localStorage.setItem('ng.exam.v2', JSON.stringify(s)); });
  await p.reload({ waitUntil: 'networkidle2' }); await sleep(1800);
  if (verbose) {
    const dbg = await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('ng.exam.v2') || '{}'); return { phase: s.phase, index: s.index, of: (s.itemIds || []).length, answers: Object.keys(s.answers || {}).length, buttons: [...document.querySelectorAll('button')].map(x => x.textContent.trim()).filter(Boolean).slice(0, 16) }; });
    console.log('  pre-submit', JSON.stringify(dbg));
  }
  const trail = [];
  for (let i = 0; i < 10; i++) {
    const clicked = await p.evaluate(() => {
      const pats = [/^Submit exam$/i, /^Submit$/i, /^Finish$/i, /^Yes/i, /^End exam$/i, /^Finish exam$/i, /^Review$/i, /^End$/i, /^Confirm/i];
      for (const re of pats) { const b = [...document.querySelectorAll('button')].find(x => re.test(x.textContent.trim())); if (b) { b.click(); return b.textContent.trim(); } }
      const n = document.querySelector('.nc-next'); if (n && !n.disabled) { n.click(); return 'next'; }
      return null;
    });
    if (!clicked) break;
    trail.push(clicked);
    await sleep(1100);
  }
  const score = await p.evaluate(() => { const st = JSON.parse(localStorage.getItem('ng.store.v2') || '{}'); return (st.mocks || []).slice(-1)[0] || null; });
  const tail = verbose ? (await p.evaluate(() => document.body.innerText)).slice(-300).replace(/\n+/g, ' | ') : '';
  await p.close();
  return { ...res, trail, score, tail };
};
const a = await run(false, true);
console.log('CORRECT-ALL', JSON.stringify(a));
const c = await run(true, false);
console.log('ONE-HIGHLIGHT-WRONG', JSON.stringify(c));
await b.close(); try { dev.kill('SIGTERM'); } catch {}
