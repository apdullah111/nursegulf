import puppeteer from 'puppeteer-core';
import { spawn } from 'child_process';
const PORT = 5188, B = `http://localhost:${PORT}/nursegulf/mock/`;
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
await sleep(1600);
const counts = () => p.evaluate(() => ({
  nc: document.querySelectorAll('.nc').length,
  ivopt: document.querySelectorAll('.iv-opt').length,
  ncIvopt: document.querySelectorAll('.nc .iv-opt').length,
  radios: document.querySelectorAll('input[type=radio]').length,
  nextCls: document.querySelectorAll('.nc-next').length,
  nextBtn: [...document.querySelectorAll('button')].filter(b => /^Next$/i.test(b.textContent.trim())).length,
  idx: (() => { try { const s = JSON.parse(localStorage.getItem('ng.exam.v2') || '{}'); return s.index; } catch { return 'x'; } })(),
  id: (() => { try { const s = JSON.parse(localStorage.getItem('ng.exam.v2') || '{}'); return (s.itemIds || [])[s.index]; } catch { return 'x'; } })(),
  firstOptTag: (() => { const e = document.querySelector('.iv-opt'); return e ? e.tagName + '.' + e.className : null; })()
}));
console.log('COUNTS1', JSON.stringify(await counts()));
await p.evaluate(() => { const e = document.querySelector('.iv-opt'); if (e) { const r = e.querySelector('input') || e; r.click(); } });
await sleep(500);
console.log('COUNTS2', JSON.stringify(await counts()), 'selNow', await p.evaluate(() => document.querySelectorAll('.iv-opt.sel, .iv-opt input:checked').length));
const adv = await p.evaluate(() => { const n = document.querySelector('.nc-next') || [...document.querySelectorAll('button')].find(b => /^Next$/i.test(b.textContent.trim())); if (!n) return 'no-next'; if (n.disabled) return 'disabled'; n.click(); return 'clicked'; });
await sleep(700);
console.log('ADV', adv, JSON.stringify(await counts()));
await b.close(); try { dev.kill('SIGTERM'); } catch {}
