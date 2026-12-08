import puppeteer from 'puppeteer-core';
const B = 'http://localhost:4180';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = []; const ok = (n, c, d = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${d ? ' :: ' + d : ''}`);

const open = async (track, kind) => {
  const p = await b.newPage();
  await p.setViewport({ width: 360, height: 780, deviceScaleFactor: 2 });
  await p.evaluateOnNewDocument((tk) => localStorage.setItem('ng.store.v2', JSON.stringify({ track: tk, answers: {}, mocks: [], mistakes: {} })), track);
  await p.goto(B + '/nursegulf/mock/', { waitUntil: 'networkidle2' }); await sleep(1400);
  await p.evaluate((want) => {
    const cards = [...document.querySelectorAll('.topic')];
    const card = want === 'case' ? cards.find((c) => /Case study set/i.test(c.innerText)) : cards[0];
    [...card.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Start')?.click();
  }, kind);
  await sleep(2400);
  return p;
};

// 1. the NCLEX dialog's own note element, read directly rather than from a truncated blob
{
  const p = await open('nclex', 'mock');
  const c = await p.evaluate(() => { const e = document.querySelector('.nc-pause'); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await p.mouse.click(c.x, c.y); await sleep(700);
  const note = await p.evaluate(() => {
    const n = document.querySelector('.nc-dlg-note');
    const d = document.querySelector('.nc-overlay');
    return { note: n ? n.textContent.trim() : null, noteColor: n ? getComputedStyle(n).color : null,
      full: d ? d.innerText.replace(/\s+/g, ' ') : null };
  });
  ok('NCLEX dialog carries the abandonment note', !!note.note && /not saved/i.test(note.note) && /cannot be resumed/i.test(note.note), JSON.stringify(note.note));
  ok('NCLEX dialog text names both directions', /saved and you can resume/i.test(note.full || '') && /not saved/i.test(note.full || ''), (note.full || '').slice(0, 240));
  await p.screenshot({ path: '/downloads/exam-interface/leave-dialog-nclex-detail.png' });
  await p.close();
}

// 2. the SNLE shell, with its own overlay class
{
  const p = await open('gulf', 'mock');
  const c = await p.evaluate(() => { const e = document.querySelector('.sn-exit'); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height }; });
  await p.mouse.click(c.x, c.y); await sleep(800);
  const d = await p.evaluate(() => {
    const o = document.querySelector('.sn-ov');
    return o ? { text: o.innerText.replace(/\s+/g, ' ').slice(0, 260), buttons: [...o.querySelectorAll('button')].map((x) => x.textContent.trim()) } : null;
  });
  ok('SNLE exit still confirms first', !!d, JSON.stringify(d && d.buttons));
  ok('SNLE confirm names what is lost', !!d && /abandons this attempt/i.test(d.text) && /not saved|not scored/i.test(d.text), (d && d.text || '').slice(0, 140));
  ok('SNLE offers staying', !!d && d.buttons.some((t) => /stay/i.test(t)), JSON.stringify(d && d.buttons));
  ok('SNLE does not offer a pause, so it is the one shell that only abandons', !!d && !d.buttons.some((t) => /save my place/i.test(t)), JSON.stringify(d && d.buttons));
  const stay = await p.evaluate(() => { const b = [...document.querySelectorAll('.sn-ov button')].find((x) => /stay/i.test(x.textContent)); if (b) { b.click(); return true; } return false; });
  await sleep(700);
  const still = await p.evaluate(() => ({ sn: !!document.querySelector('.sn'), exam: !!localStorage.getItem('ng.exam.v2') }));
  ok('staying keeps the exam running', stay && still.sn && still.exam, JSON.stringify(still));
  await p.screenshot({ path: '/downloads/exam-interface/leave-dialog-snle-detail.png' });
  // the x is small: report its size, do not silently accept it
  out.push(`NOTE SNLE exit target is ${Math.round(c.w)}x${Math.round(c.h)} at 360 and carries the word Exit`);
  await p.close();
}
console.log(out.join('\n'));
await b.close();
