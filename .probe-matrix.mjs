import puppeteer from 'puppeteer-core';
import { spawn } from 'child_process';
const PORT = 5193, B = `http://localhost:${PORT}/nursegulf/mock/`;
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
const bank = await p.evaluate(async () => { const idx = await (await fetch('/nursegulf/bank/index.json')).json(); const all = {}; for (const f of (idx.files || [])) { if (f === '_fixtures.json') continue; const d = await (await fetch('/nursegulf/bank/' + f)).json(); for (const it of (Array.isArray(d) ? d : (d.items || []))) all[it.id] = it; } return all; });
const st = async () => p.evaluate(() => { const s = JSON.parse(localStorage.getItem('ng.exam.v2') || '{}'); return { i: s.index, id: (s.itemIds || [])[s.index] }; });
for (let step = 0; step < 130; step++) {
  const s = await st(); const it = bank[s.id]; if(step%20===0)console.log('walk',step,'idx',s.i,'type',it&&it.item_type);
  if (!it) break;
  const t = it.item_type;
  if (t === 'matrix') {
    const dump = await p.evaluate(() => {
      const m = document.querySelector('.nc .iv-matrix') || document.querySelector('.iv-matrix');
      const cells = [...document.querySelectorAll('.nc .iv-cell, .nc .iv-cell input, .nc .iv-cell button')].slice(0, 6).map(e => e.tagName + '.' + String(e.className) + (e.type ? '[' + e.type + ']' : ''));
      return { has: !!m, html: (m ? m.innerHTML : document.querySelector('.nc-main').innerHTML).slice(0, 700), cells };
    });
    console.log('MATRIX', JSON.stringify(dump, null, 1).slice(0, 1800));
    const rows = ((it.interaction && it.interaction.rows) || []).map(r => r.correct_column);
    const tries = await p.evaluate((rows) => {
      const out = [];
      const trs = [...document.querySelectorAll('.nc .iv-matrix tbody tr')];
      out.push('rows=' + trs.length);
      if (trs[0]) out.push('row0cells=' + trs[0].querySelectorAll('td,th').length);
      trs.forEach((tr, i) => {
        const tds = [...tr.querySelectorAll('td')];
        const want = rows[i];
        const cell = tds[want + 1] || tds[want];
        if (cell) { cell.click(); const btn = cell.querySelector('button,input'); if (btn) btn.click(); }
      });
      return out.join(' ');
    }, rows);
    console.log('TRIES', tries);
    await sleep(500);
    const after = await p.evaluate(() => ({ marks: document.querySelectorAll('.nc .iv-cell-mark').length, sel: document.querySelectorAll('.nc .sel, .nc [aria-checked=true], .nc .iv-cell.sel').length, nextDisabled: (document.querySelector('.nc-next') || {}).disabled }));
    console.log('AFTER', JSON.stringify(after));
    break;
  }
  const ci = it.correct_indices || [];
  await p.evaluate(({ t, ci }) => {
    const o = [...document.querySelectorAll('.nc .nc-opt')];
    if (t === 'mcq') { o[ci[0]] && o[ci[0]].click(); }
    else if (t === 'sata') { ci.forEach(i => o[i] && o[i].click()); }
    else if (t === 'cloze') { const s = document.querySelector('.nc .iv-select'); if (s) { s.value = String(ci[0]); s.dispatchEvent(new Event('change', { bubbles: true })); } }
  }, { t, ci });
  await sleep(140);
  await p.evaluate(() => { const n = document.querySelector('.nc-next') || [...document.querySelectorAll('button')].find(b => /^Next$/i.test(b.textContent.trim())); if (n && !n.disabled) n.click(); });
  await sleep(160);
}
await b.close(); try { dev.kill('SIGTERM'); } catch {}
