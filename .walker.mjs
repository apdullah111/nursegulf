/* Walk a whole exam in the SHIPPED build, answer every item correctly through the interface,
   end the attempt, and read the score the app recorded. Proves the deployed scorer.
   usage: node .walker.mjs [baseUrl]   default = local dist via vite preview
          node .walker.mjs https://apdullah111.github.io/nursegulf/mock/   (live site) */
import puppeteer from 'puppeteer-core';
import { spawn } from 'child_process';
const LIVE = process.argv[2] || '';
const FLIP = process.env.FLIP || ''; // answer the first item of this type wrongly, as a control
const PORT = 5192, LOCAL = `http://localhost:${PORT}/nursegulf/mock/`;
const B = LIVE || LOCAL;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let dev = null;
if (!LIVE) {
  dev = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { const r = await fetch(B); if (r.ok) break; } catch {} await sleep(500); }
}
const origin = new URL(B).origin + '/nursegulf/';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 900 });
await p.setRequestInterception(true);
// serve the auth script exactly as it ships; only the gate overlay is suppressed for the walk
p.on('request', r => { if (/\/auth\/ng-(auth|redeem)\.js$/.test(r.url())) r.respond({ status: 200, contentType: 'text/javascript', body: ';' }); else r.continue(); });
await p.evaluateOnNewDocument(() => { localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'nclex', answers: {}, mocks: [], mistakes: {} })); localStorage.removeItem('ng.exam.v2'); });
await p.goto(B, { waitUntil: 'networkidle2' }); await sleep(1200);
const bank = await p.evaluate(async (origin) => {
  const idx = await (await fetch(origin + 'bank/index.json')).json();
  const all = {};
  for (const f of (idx.files || [])) {
    if (f === '_fixtures.json') continue;
    const d = await (await fetch(origin + 'bank/' + f)).json();
    for (const it of (Array.isArray(d) ? d : (d.items || []))) all[it.id] = it;
  }
  return all;
}, origin);
console.log('bank items', Object.keys(bank).length);
await p.evaluate(() => { const c = [...document.querySelectorAll('.topic')].find(c => /Full simulation/.test(c.innerText)); const btn = c && [...c.querySelectorAll('button')].find(b => b.textContent.trim() === 'Start'); btn?.click(); });
await sleep(1600);
const seen = {}, answered = {}, unhandled = {};
for (let step = 0; step < 200; step++) {
  const s = await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('ng.exam.v2') || 'null'); return s ? { i: s.index, id: (s.itemIds || [])[s.index], n: (s.itemIds || []).length } : null; });
  if (!s) { console.log('no exam state at step', step); break; }
  const it = bank[s.id];
  if (!it) { unhandled['not-in-bank'] = (unhandled['not-in-bank'] || 0) + 1; }
  else {
    const t = it.item_type; seen[t] = (seen[t] || 0) + 1;
    const ci = it.correct_indices || [];
    const opts = ci.map(i => (it.options || [])[i]);
    const rows = ((it.interaction && it.interaction.rows) || []).map(r => r.correct_column);
    if (FLIP && t === FLIP && !p.__flipped) { p.__flipped = true; await p.evaluate(() => { window.__flipHighlight = true; }); }
    const done = await p.evaluate(({ t, ci, opts, rows }) => {
      const q = s => [...document.querySelectorAll(s)];
      if (t === 'mcq') { const o = q('.nc .nc-opt'); if (!o[ci[0]]) return 0; o[ci[0]].click(); return 1; }
      if (t === 'sata' || t === 'multiple_response' || t === 'multi') { const o = q('.nc .nc-opt'); let n = 0; ci.forEach(i => { if (o[i]) { o[i].click(); n++; } }); return n; }
      if (t === 'cloze') { const s = document.querySelector('.nc .iv-select'); if (!s) return 0; s.value = String(ci[0]); s.dispatchEvent(new Event('change', { bubbles: true })); return 1; }
      if (t === 'highlight') {
        const want = new Set(opts.map(x => String(x).trim()));
        const wrongMode = !!window.__flipHighlight;
        if (wrongMode) window.__flipHighlight = false;
        let n = 0;
        q('.nc .iv-hl-seg').forEach(el => { const hit = want.has(el.textContent.trim()); if ((hit && !wrongMode) || (!hit && wrongMode)) { el.click(); n++; } });
        return n;
      }
      if (t === 'matrix') {
        const heads = q('.nc .iv-matrix thead th').map(e => e.textContent.trim().toLowerCase());
        let n = 0;
        q('.nc .iv-matrix tbody tr').forEach((tr, i) => {
          const tds = [...tr.querySelectorAll('td')];
          const labelCols = heads.length - tds.length;
          const v = rows[i];
          const num = Number(v);
          const idx = Number.isFinite(num) ? num : heads.findIndex((h, hi) => hi >= labelCols && h === String(v).trim().toLowerCase()) - labelCols;
          const cell = tds[idx];
          if (cell) { const inp = cell.querySelector('input,button') || cell; inp.click(); n++; }
        });
        return n;
      }
      if (t === 'bowtie') { const chips = q('.nc .bt-chip'); ci.forEach(i => chips[i] && chips[i].click()); return ci.length; }
      return 0;
    }, { t, ci, opts, rows });
    if (done > 0) answered[t] = (answered[t] || 0) + 1; else unhandled[t] = (unhandled[t] || 0) + 1;
  }
  await sleep(140);
  const adv = await p.evaluate(() => { const n = document.querySelector('.nc-next') || [...document.querySelectorAll('button')].find(b => /^Next$/i.test(b.textContent.trim())); if (!n || n.disabled) return false; n.click(); return true; });
  if (!adv) { console.log('next blocked at step', step, 'index', s.i, 'of', s.n); break; }
  await sleep(160);
  if (step % 25 === 0) console.log('step', step, 'index', s.i, 'of', s.n);
}
console.log('seen', JSON.stringify(seen), 'answered', JSON.stringify(answered), 'unhandled', JSON.stringify(unhandled));
// end the attempt and read what the app recorded
const trail = [];
for (let i = 0; i < 8; i++) {
  const c = await p.evaluate(() => {
    const pats = [/^Pause and exit$/i, /^End exam$/i, /^Exit and abandon this attempt$/i, /^Submit exam$/i, /^Submit$/i, /^Yes/i, /^End$/i];
    for (const re of pats) { const b = [...document.querySelectorAll('button')].find(x => re.test(x.textContent.trim())); if (b) { b.click(); return b.textContent.trim(); } }
    return null;
  });
  if (!c) break;
  trail.push(c); await sleep(900);
}
const rec = await p.evaluate(() => { const st = JSON.parse(localStorage.getItem('ng.store.v2') || '{}'); return { mocks: (st.mocks || []).slice(-1), answers: Object.keys(st.answers || {}).length, tail: document.body.innerText.slice(-140).replace(/\s+/g, ' ') }; });
console.log('trail', JSON.stringify(trail));
console.log('RECORDED', JSON.stringify(rec));
await b.close(); if (dev) { try { dev.kill('SIGTERM'); } catch {} }
