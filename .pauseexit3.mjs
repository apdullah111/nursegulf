/* After the ruling: every shell confirms before it destroys, the NCLEX shell pauses instead of
   discarding, the general shell has a labelled control, and the exit reads as a control.
   Serves /tmp/liveB. Refresh it after every build. */
import puppeteer from 'puppeteer-core';
const B = 'http://localhost:4180';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const out = []; const ok = (n, c, d = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${d ? ' :: ' + d : ''}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const probeControl = (p, sel) => p.evaluate((sel) => {
  const el = document.querySelector(sel); if (!el) return null;
  const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
  const cx = r.x + r.width / 2, cy = r.y + r.height / 2, hit = document.elementFromPoint(cx, cy);
  // composite any alpha in the text colour onto the nearest opaque backdrop before the ratio
  const parse = (s) => { const n = s.match(/[\d.]+/g).map(Number); return { r: n[0], g: n[1], b: n[2], a: n[3] ?? 1 }; };
  let back = el, bg = 'rgba(0, 0, 0, 0)';
  while (back && /rgba\(0, 0, 0, 0\)|transparent/.test(bg)) { bg = getComputedStyle(back).backgroundColor; back = back.parentElement; }
  const fg = parse(cs.color), bgl = parse(bg);
  const mix = { r: fg.r * fg.a + bgl.r * (1 - fg.a), g: fg.g * fg.a + bgl.g * (1 - fg.a), b: fg.b * fg.a + bgl.b * (1 - fg.a) };
  const lum = (c) => [c.r, c.g, c.b].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); })
    .reduce((acc, v, i) => acc + v * [0.2126, 0.7152, 0.0722][i], 0);
  const l1 = lum(mix), l2 = lum(bgl);
  const contrast = +(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05))).toFixed(2);
  return { text: el.textContent.trim().slice(0, 34), x: +cx.toFixed(1), y: +cy.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1),
    bottom: +r.bottom.toFixed(1), right: +r.right.toFixed(1), fontSize: cs.fontSize, weight: cs.fontWeight,
    contrast, painted: cs.visibility === 'visible' && cs.display !== 'none' && cs.opacity !== '0',
    inView: r.top >= -0.5 && r.bottom <= innerHeight + 0.5 && r.right <= innerWidth + 0.5 && r.left >= -0.5,
    hitOk: !!hit && (hit === el || el.contains(hit)) };
}, sel);

const dialog = (p) => p.evaluate(() => {
  const d = document.querySelector('.nc-overlay, .ex-overlay, .sn-ov');
  if (!d) return null;
  const r = d.querySelector('.nc-dlg, .ex-dialog, .sn-dlg')?.getBoundingClientRect();
  return { text: d.innerText.replace(/\s+/g, ' ').slice(0, 600),
    buttons: [...d.querySelectorAll('button')].map((x) => ({ t: x.textContent.trim(), cls: x.className })),
    box: r ? { w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom) } : null,
    inView: r ? r.top >= -0.5 && r.bottom <= innerHeight + 0.5 : false };
});
const clickText = (p, t) => p.evaluate((t) => {
  const b = [...document.querySelectorAll('.nc-overlay button, .ex-overlay button, .sn-ov button')].find((x) => x.textContent.trim() === t);
  if (!b) return false; const r = b.getBoundingClientRect();
  b.click(); return { x: Math.round(r.x), y: Math.round(r.y) };
}, t);
const state = (p) => p.evaluate(() => ({
  nc: !!document.querySelector('.nc'), sn: !!document.querySelector('.sn'), ex: !!document.querySelector('.ex-shell'),
  path: location.pathname, exam: !!localStorage.getItem('ng.exam.v2'),
  resume: /Resume/i.test(document.body.innerText),
  bar: (() => { const t = document.querySelector('.tabbar'); return t ? getComputedStyle(t).display : 'absent'; })(),
}));

const start = async (p, track, kind) => {
  if (kind === 'case') {
    await p.goto(B + '/nursegulf/cases/', { waitUntil: 'networkidle2' }); await sleep(1300);
    await p.evaluate(() => { const c = [...document.querySelectorAll('.topic')][0]; (c?.querySelector('button') || c)?.click(); });
    await sleep(900);
    await p.evaluate(() => [...document.querySelectorAll('button')].find((x) => /practise this case/i.test(x.textContent))?.click());
  } else {
    await p.goto(B + '/nursegulf/mock/', { waitUntil: 'networkidle2' }); await sleep(1300);
    await p.evaluate((want) => {
      const cards = [...document.querySelectorAll('.topic')];
      const card = want === 'case' ? cards.find((c) => /Case study set/i.test(c.innerText)) : cards[0];
      [...card.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Start')?.click();
    }, kind);
  }
  await sleep(2400);
};

const scenarios = [
  { name: 'NCLEX mock', track: 'nclex', kind: 'mock', ctl: '.nc-pause', pause: 'Leave and save my place', danger: 'Exit and abandon this attempt' },
  { name: 'NCLEX case set', track: 'nclex', kind: 'case', ctl: '.nc-pause', pause: 'Leave and save my place', danger: 'Exit and abandon this attempt' },
  { name: 'Gulf mock (SNLE)', track: 'gulf', kind: 'mock', ctl: '.sn-exit', pause: null, danger: 'Exit and abandon' },
  { name: 'Gulf case set', track: 'gulf', kind: 'case', ctl: '.ex-exit', pause: 'Leave and save my place', danger: 'Exit and abandon this attempt' },
];

for (const sc of scenarios) {
  const p = await b.newPage();
  await p.setViewport({ width: 360, height: 780, deviceScaleFactor: 2 });
  p.on('pageerror', (e) => out.push('PAGEERROR ' + sc.name + ' :: ' + String(e).slice(0, 140)));
  await p.evaluateOnNewDocument((tk) => localStorage.setItem('ng.store.v2', JSON.stringify({ track: tk, answers: {}, mocks: [], mistakes: {} })), sc.track);
  await start(p, sc.track, sc.kind);
  const s0 = await state(p);
  ok(`${sc.name}: the exam is running`, s0.nc || s0.sn || s0.ex, JSON.stringify(s0));

  const c = await probeControl(p, sc.ctl);
  ok(`${sc.name}: the exit is a labelled control`, !!c, JSON.stringify(c));
  if (!c) { await p.close(); continue; }
  ok(`${sc.name}: "${c.text}" is in view and uncovered at 360`, c.inView && c.hitOk && c.painted,
    `x=${c.x} y=${c.y} ${c.w}x${c.h} bottom=${c.bottom} right=${c.right}`);
  ok(`${sc.name}: contrast is at least 4.5:1`, c.contrast >= 4.5, `${c.contrast}:1, ${c.fontSize}/${c.weight}`);
  ok(`${sc.name}: target is at least 24px tall`, c.h >= 24, `${c.w}x${c.h}`);

  await p.mouse.click(c.x, c.y); await sleep(800);
  const d = await dialog(p);
  ok(`${sc.name}: it confirms before anything is destroyed`, !!d, JSON.stringify(d && d.buttons));
  if (!d) { await p.close(); continue; }
  ok(`${sc.name}: the confirm names what leaving keeps`, /saved|resume/i.test(d.text), d.text.slice(0, 120));
  ok(`${sc.name}: the confirm names what abandoning loses`, /not saved|cannot be resumed|nothing .* scored/i.test(d.text), '');
  /* the SNLE dialog keeps its own styling on your ruling, so only the shells we built are asked
     for the danger class; every shell has to name the destructive choice as its own button */
  ok(`${sc.name}: the destructive choice is its own button`, d.buttons.some((x) => x.t === sc.danger && (sc.ctl === '.sn-exit' || /danger/.test(x.cls))), JSON.stringify(d.buttons));
  ok(`${sc.name}: the dialog fits 360x780`, d.inView && d.box.w <= 360, JSON.stringify(d.box));
  await p.screenshot({ path: `/downloads/exam-interface/leave-dialog-${sc.track}-${sc.kind}.png` });

  // the safe path first: pause, then resume
  if (sc.pause) {
    await clickText(p, sc.pause); await sleep(1300);
    const a1 = await state(p);
    ok(`${sc.name}: leaving keeps the attempt`, a1.exam, 'ng.exam.v2 ' + (a1.exam ? 'present' : 'DELETED'));
    ok(`${sc.name}: the mock screen offers it back`, a1.resume, JSON.stringify(a1));
    ok(`${sc.name}: you are out of the shell`, !a1.nc && !a1.sn && !a1.ex, a1.path);
    ok(`${sc.name}: the tab bar is back`, a1.bar !== 'absent', a1.bar);
    const resumed = await p.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^Resume$/i.test(x.textContent.trim())); if (b) { b.click(); return true; } return false; });
    await sleep(2200);
    const a2 = await state(p);
    ok(`${sc.name}: Resume reopens the same attempt`, resumed && (a2.nc || a2.sn || a2.ex), JSON.stringify(a2));
    // now the destructive path, from inside the resumed attempt
    const c2 = await probeControl(p, sc.ctl);
    if (c2) {
      await p.mouse.click(c2.x, c2.y); await sleep(700);
      await clickText(p, sc.danger); await sleep(1300);
      const a3 = await state(p);
      ok(`${sc.name}: abandoning deletes the attempt`, !a3.exam && !a3.resume, JSON.stringify(a3));
      ok(`${sc.name}: abandoning still lands you on the mock screen`, /\/mock\/?$/.test(a3.path), a3.path);
    }
  } else {
    await clickText(p, 'Stay in the exam'); await sleep(600);
    const a1 = await state(p);
    ok(`${sc.name}: staying returns to the exam`, (a1.nc || a1.sn || a1.ex) && a1.exam, JSON.stringify(a1));
    const c2 = await probeControl(p, sc.ctl);
    await p.mouse.click(c2.x, c2.y); await sleep(700);
    await clickText(p, sc.danger); await sleep(1300);
    const a3 = await state(p);
    ok(`${sc.name}: its abandon path still confirms and clears the attempt`, !a3.exam && /\/mock\/?$/.test(a3.path), JSON.stringify(a3));
  }
  await p.close();
}
console.log(out.join('\n'));
console.log(`\n${out.filter((x) => x.startsWith('PASS')).length}/${out.filter((x) => !x.startsWith('PAGEERROR')).length} PASS`);
await b.close();
