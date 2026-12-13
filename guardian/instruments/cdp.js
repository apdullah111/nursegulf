#!/usr/bin/env node
// cdp.js - the shared headless-Chrome driver every node instrument requires.
//
// WHY THIS EXISTS: each browser instrument used to carry its own copy of the launch and evaluate
// code, so a fix in one never reached the others. This is the one copy.
//
// WHAT IT PROVES: nothing on its own. It is the transport.
// DOES NOT COVER: anything about the page. Whatever an instrument reads through it is that
// instrument's business, and its blind spots are its own.
//
// USAGE (from another instrument):
//   const { open } = require('./cdp');
//   const page = await open({ profile: '/tmp/ng/prof-x' });
//   await page.nav(url, 9000);
//   const text = await page.ev('document.body.innerText.length');
//   await page.close();

const { spawn } = require('child_process');
const fs = require('fs');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function findTarget(port) {
  for (let i = 0; i < 200; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json`);
      const list = await r.json();
      const page = list.find((t) => t.type === 'page');
      if (page && page.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch (e) { /* chrome not listening yet */ }
    await sleep(150);
  }
  throw new Error('no chrome page target on port ' + port);
}

class Session {
  constructor(ws) { this.ws = ws; this.id = 0; this.waiting = new Map(); this.events = []; }
  static async open(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    const s = new Session(ws);
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.id && s.waiting.has(d.id)) {
        const { res, rej } = s.waiting.get(d.id);
        s.waiting.delete(d.id);
        d.error ? rej(new Error(JSON.stringify(d.error))) : res(d.result);
      } else if (d.method) s.events.push(d);
    };
    return s;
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
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' :: ' + ((r.exceptionDetails.exception || {}).description || ''));
    return r.result.value;
  }
}

async function open({ port = 9333, profile = '/tmp/ng/prof-default', w = 390, h = 844, dpr = 2, fresh = true } = {}) {
  if (fresh) fs.rmSync(profile, { recursive: true, force: true });
  fs.mkdirSync(profile, { recursive: true });
  const chrome = spawn('/usr/bin/google-chrome', [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars',
    '--disable-dev-shm-usage', `--window-size=${w},${h}`, `--force-device-scale-factor=${dpr}`, 'about:blank',
  ], { stdio: 'ignore' });

  const s = await Session.open(await findTarget(port));
  await s.send('Page.enable');
  await s.send('Runtime.enable');
  await s.send('Network.enable');
  await s.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: true });
  await s.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await s.send('Network.setCacheDisabled', { cacheDisabled: true });

  return {
    session: s,
    ev: (e) => s.ev(e),
    send: (m, p) => s.send(m, p),
    async nav(url, waitMs = 7000) { await s.send('Page.navigate', { url }); await sleep(waitMs); },
    async tap(x, y) {
      for (const type of ['mousePressed', 'mouseReleased']) {
        await s.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
      }
    },
    async splash(url, waitMs = 9000) {
      // the intro splash covers the home frame until it is tapped; every browser instrument has to
      // get past it or it measures the credit screen
      await this.nav(url, waitMs);
      const text = await s.ev('document.body.innerText || ""');
      if (text.includes('TAP ANYWHERE')) {
        await this.tap(w / 2, h / 2);
        await sleep(1500);
        await this.nav(url, 7000);
      }
    },
    async close() { try { s.ws.close(); } catch (e) {} chrome.kill('SIGKILL'); },
  };
}

module.exports = { open, sleep };
