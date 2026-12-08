import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const URL = 'http://localhost:4180/nursegulf/mock/';

const start = async (pg) => {
  for (let i = 0; i < 40; i++) {
    const ready = await pg.evaluate(() => {
      const c = [...document.querySelectorAll('.topic')].find((x) => /Full simulation/.test(x.innerText));
      const btn = c && [...c.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Start');
      return !!btn && !btn.disabled;
    });
    if (ready) break;
    await sleep(250);
  }
  await pg.evaluate(() => {
    const c = [...document.querySelectorAll('.topic')].find((x) => /Full simulation/.test(x.innerText));
    const btn = c && [...c.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Start');
    btn?.click();
  });
  await sleep(1600);
  // the intro screen: start the sitting
  const began = await pg.evaluate(() => {
    const btn = document.querySelector('.sn-btn.next.wide');
    if (!btn) return false;
    btn.click();
    return true;
  });
  await sleep(900);
  return began;
};

const measure = (pg) => pg.evaluate(() => {
  const R = (e) => { const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) }; };
  const cs = (e) => getComputedStyle(e);
  const byText = (sel, txt) => [...document.querySelectorAll(sel)].find((e) => e.textContent.trim().replace(/\s+/g, ' ').startsWith(txt));

  const ft = document.querySelector('.sn-ft');
  const next = document.querySelector('.sn-btn.next');
  const back = document.querySelector('.sn-btn.back');
  const fin = document.querySelector('.sn-finish');
  const exit = document.querySelector('.sn-exit');
  const rail = document.querySelector('.sn-rail');
  const scroll = document.querySelector('.sn-rail-scroll');
  const cells = [...document.querySelectorAll('.sn-q')];
  const icons = [...document.querySelectorAll('.sn-ic')];
  const flag = document.querySelector('.sn-flag');
  const cue = document.querySelector('.sn-rail-cue');
  const opts = [...document.querySelectorAll('.sn-opt-box')];
  const main = document.querySelector('.sn-main');

  const lum = (c) => {
    const m = c.match(/[\d.]+/g).slice(0, 3).map((v) => {
      const s = Number(v) / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2];
  };
  const ratio = (a, bb) => { const L1 = lum(a), L2 = lum(bb); return Math.round(((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)) * 100) / 100; };

  const mainR = main ? main.getBoundingClientRect() : null;
  const lastOpt = opts[opts.length - 1];
  return {
    vw: innerWidth, vh: innerHeight,
    docScrollW: document.documentElement.scrollWidth,
    ft: ft ? { rect: R(ft), h: cs(ft).height, pb: cs(ft).paddingBottom } : null,
    next: next ? { rect: R(next), color: cs(next).color, bg: cs(next).backgroundColor, ratio: ratio(cs(next).color, cs(next).backgroundColor), fs: cs(next).fontSize, fw: cs(next).fontWeight } : null,
    back: back ? { rect: R(back), color: cs(back).color, bg: cs(back).backgroundColor, ratio: ratio(cs(back).color, cs(back).backgroundColor) } : null,
    finish: fin ? { rect: R(fin), txt: fin.textContent.trim() } : null,
    exit: exit ? { rect: R(exit), txt: exit.textContent.trim() } : null,
    icons: icons.map((e) => R(e)),
    flag: flag ? R(flag) : null,
    rail: rail ? { rect: R(rail), dataMore: rail.getAttribute('data-more'), overflowX: scroll.scrollWidth - scroll.clientWidth, scrollW: scroll.scrollWidth, clientW: scroll.clientWidth } : null,
    cell0: cells[0] ? R(cells[0]) : null,
    cellCount: cells.length,
    cue: cue ? { rect: R(cue), display: cs(cue).display } : null,
    opts: opts.length,
    lastOpt: lastOpt && mainR ? { rect: R(lastOpt), fullyVisible: lastOpt.getBoundingClientRect().bottom <= mainR.bottom + 0.5 && lastOpt.getBoundingClientRect().top >= mainR.top - 0.5 } : null,
    mainRect: mainR ? R(main) : null,
    header: document.querySelector('.sn-hd') ? R(document.querySelector('.sn-hd')) : null,
    headerOverflow: (() => { const h = document.querySelector('.sn-hd'); return h ? h.scrollWidth - h.clientWidth : null; })(),
    railOverflowPage: document.documentElement.scrollWidth - innerWidth,
  };
});

for (const vp of [{ width: 320, height: 568 }, { width: 344, height: 720 }, { width: 360, height: 640 }, { width: 360, height: 844 }]) {
  const ctx = await b.createBrowserContext();
  const pg = await ctx.newPage();
  await pg.setViewport({ ...vp, isMobile: vp.width < 500, hasTouch: vp.width < 500, deviceScaleFactor: 2 });
  await pg.evaluateOnNewDocument(() => {
    localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: {}, mocks: [], mistakes: {} }));
    localStorage.removeItem('ng.exam.v2');
  });
  await pg.goto(URL, { waitUntil: 'networkidle2', timeout: 60000 });
  await sleep(1400);
  const began = await start(pg);
  const m = await measure(pg);
  console.log('== ' + vp.width + 'x' + vp.height + ' began=' + began);
  console.log(JSON.stringify(m));
  await pg.screenshot({ path: '/downloads/sn-' + vp.width + 'x' + vp.height + '.png' });
  if (vp.width === 360 && vp.height === 844) {
    // a notch cannot be emulated here, so stand in a 34px bottom inset by hand and check the bar
    // grows and the controls clear it, which is the geometry the env() rule produces
    await pg.addStyleTag({ content: '.sn-ft{height:calc(54px + 34px)!important;padding-bottom:34px!important}' });
    await sleep(300);
    const sim = await pg.evaluate(() => {
      const R = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)]; };
      return { ft: R(document.querySelector('.sn-ft')), next: R(document.querySelector('.sn-btn.next')), vh: innerHeight };
    });
    console.log('   inset simulation (34px): ' + JSON.stringify(sim));
    await pg.screenshot({ path: '/downloads/sn-360-inset-sim.png' });
  }
  await ctx.close();
}
await b.close();
