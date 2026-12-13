#!/usr/bin/env node
// textcheck.js - classify every tile on /interview/ by the image path in its frame.
//
// WHY THIS EXISTS: a qualifying logo is rendered inside the same photo frame as a photograph, so a
// count of "photo" tiles that does not read the image path counts marks as photographs. This
// classifies by path, not by class name or by the presence of an <img>.
//
// WHAT IT PROVES: how many tiles carry a photograph (photos/*.webp), how many carry a mark
// (logos/*), how many carry no image at all, and how many images failed to load, on the served
// build, at 390x844 DPR2, cold.
//
// DOES NOT COVER: whether a photograph is suitable. It says nothing about faces, number plates,
// children, whether the hospital is what the picture is about, or whether a ledger row exists for a
// photograph. Those are read from the pixels and the ledger, not from here. A zero here is not a
// clean photo wall.
//
// USAGE: node textcheck.js [base]   (default https://nursegulf.pages.dev)

const { spawn } = require('child_process');
const fs = require('fs');

const BASE = (process.argv[2] || 'https://nursegulf.pages.dev').replace(/\/$/, '');
const PORT = 9333;
const PROFILE = '/tmp/ng/prof-textcheck';
const W = 390, H = 844, DPR = 2;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function targets() {
  for (let i = 0; i < 160; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json`);
      const list = await r.json();
      const page = list.find((t) => t.type === 'page');
      if (page && page.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch (e) { /* chrome not up yet */ }
    await sleep(150);
  }
  throw new Error('no chrome page target on port ' + PORT);
}

class CDP {
  constructor(ws) { this.ws = ws; this.id = 0; this.waiting = new Map(); this.events = []; }
  static async open(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    const c = new CDP(ws);
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.id && c.waiting.has(d.id)) {
        const { res, rej } = c.waiting.get(d.id);
        c.waiting.delete(d.id);
        d.error ? rej(new Error(JSON.stringify(d.error))) : res(d.result);
      } else if (d.method) c.events.push(d);
    };
    return c;
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.waiting.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async ev(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' :: ' + (r.exceptionDetails.exception || {}).description);
    return r.result.value;
  }
}

function classify(src) {
  if (!src) return 'none';
  const s = src.split('?')[0].toLowerCase();
  if (s.includes('/photos/') || s.endsWith('.webp')) return 'photograph';
  if (s.includes('/logos/') || /\.(png|svg|jpe?g|gif)$/.test(s)) return 'mark';
  return 'other';
}

(async () => {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.mkdirSync(PROFILE, { recursive: true });
  const chrome = spawn('/usr/bin/google-chrome', [
    '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars',
    '--disable-dev-shm-usage', `--window-size=${W},${H}`, `--force-device-scale-factor=${DPR}`, 'about:blank',
  ], { stdio: 'ignore' });

  let cdp;
  try {
    cdp = await CDP.open(await targets());
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: true });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

    const url = `${BASE}/interview/?cb=${Date.now()}`;
    await cdp.send('Page.navigate', { url });
    await sleep(9000);

    let text = await cdp.ev('document.body.innerText || ""');
    if (text.includes('TAP ANYWHERE')) {
      for (const type of ['mousePressed', 'mouseReleased']) {
        await cdp.send('Input.dispatchMouseEvent', { type, x: W / 2, y: H / 2, button: 'left', clickCount: 1 });
      }
      await sleep(1500);
      await cdp.send('Page.navigate', { url: `${BASE}/interview/?cb=${Date.now()}` });
      await sleep(7000);
    }

    // bring lazy images in: scroll to the bottom, back to the top, then let them settle
    await cdp.ev('window.scrollTo(0, document.body.scrollHeight)');
    await sleep(1200);
    await cdp.ev('window.scrollTo(0, 0)');
    await sleep(1200);

    const entry = await cdp.ev(`(function(){const s=[...document.scripts].map(x=>x.src).filter(Boolean).find(x=>/index-/.test(x));return (s||'').split('/').pop()})()`);
    const tiles = await cdp.ev(`JSON.stringify([...document.querySelectorAll('.ph-tile')].map(function(e){
      const img = e.querySelector('img');
      const frame = e.querySelector('.ph-shot') || e;
      return {
        src: img ? (img.getAttribute('src') || img.currentSrc || '') : '',
        alt: img ? (img.getAttribute('alt') || '') : '',
        w: img ? img.naturalWidth : 0,
        text: (e.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 60),
        frameCls: frame.className
      };
    }))`);
    const rows = JSON.parse(tiles);

    const byClass = { photograph: [], mark: [], other: [], none: [] };
    let broken = 0;
    for (const t of rows) {
      const k = classify(t.src);
      byClass[k].push(t);
      if (t.src && t.w === 0) broken++;
    }

    const stamp = new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z';
    console.log(`entry ${entry}  read ${stamp}  ${BASE}/interview/  390x844 DPR2 cold`);
    console.log(`tiles ${rows.length}  photographs ${byClass.photograph.length}  marks ${byClass.mark.length}  other ${byClass.other.length}  no image ${byClass.none.length}  images broken ${broken}`);
    if (byClass.mark.length) {
      console.log('MARKS IN A PHOTO FRAME (a mark shot, not a photograph):');
      for (const t of byClass.mark) console.log(`  ${t.src}  :: ${t.text}`);
    }
    if (byClass.none.length) {
      console.log('TILES WITH NO IMAGE:');
      for (const t of byClass.none) console.log(`  ${t.text}  (frame ${t.frameCls})`);
    }
    if (byClass.other.length) {
      console.log('IMAGES THAT ARE NEITHER photos/ NOR logos/:');
      for (const t of byClass.other) console.log(`  ${t.src}  :: ${t.text}`);
    }
    console.log('DOES NOT COVER: whether a photograph is suitable (faces, plates, children, subject), copy, or ledger rows. Read those from the pixels and the ledger.');
  } finally {
    try { if (cdp) cdp.ws.close(); } catch (e) {}
    chrome.kill('SIGKILL');
  }
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
