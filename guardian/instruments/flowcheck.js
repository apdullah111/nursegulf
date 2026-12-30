#!/usr/bin/env node
// flowcheck.js - does the practice flow and the mock flow actually work on a served host?
//
// WHY: a page that returns 200 and renders a heading can still have a dead question flow. This drives
// the real page: it reads the question, answers it, and reads whether the page reacted; then it starts
// a mock and reads whether a timed question appeared.
//
// WHAT IT CANNOT SAY: whether the answer is clinically right (that is the bank's business) or whether
// the timer is accurate. It reports what the page did, in counts and short strings.
//
// usage: node flowcheck.js <host>
const { open } = require('./cdp');
const HOSTS = { 'pages.dev': 'https://nursegulf.pages.dev', 'github.io': 'https://apdullah111.github.io/nursegulf' };

const host = process.argv[2];
const base = HOSTS[host];
if (!base) { console.error('usage: node flowcheck.js <pages.dev|github.io>'); process.exit(2); }

const TEXT = `(function(){var m=document.querySelector('main')||document.body;return m.innerText.replace(/\\n{2,}/g,'\\n').slice(0,3000);})()`;

(async () => {
  const out = { host };
  const page = await open({ profile: '/tmp/ng/flow-' + host.replace(/\W/g, '') + '-' + Date.now(), w: 390, h: 844, dpr: 2, port: 9800 });
  try {
    // ---- practice ----
    await page.nav(base + '/practice/', 45000);
    await new Promise((r) => setTimeout(r, 2500));
    const before = await page.ev(TEXT);
    out.practice = {
      chars: before.length,
      hasQuestion: /\?/.test(before),
      optionButtons: await page.ev(`[...document.querySelectorAll('button')].filter(b=>b.getClientRects().length && b.innerText.trim().length>15).length`),
      buttons: await page.ev(`JSON.stringify([...document.querySelectorAll('button')].filter(b=>b.getClientRects().length).map(b=>b.innerText.trim().slice(0,28)).slice(0,8))`),
    };
    const clicked = await page.ev(`(function(){
      var bs=[...document.querySelectorAll('button')].filter(b=>b.getClientRects().length && b.innerText.trim().length>15);
      if(!bs.length) return 'NO-OPTION-BUTTON';
      bs[0].click(); return bs[0].innerText.trim().slice(0,40);
    })()`);
    await new Promise((r) => setTimeout(r, 1800));
    const after = await page.ev(TEXT);
    out.practice.clicked = clicked;
    out.practice.textChanged = after !== before;
    out.practice.reacted = /correct|incorrect|why|rationale|explanation/i.test(after);
    out.practice.afterChars = after.length;
    out.practice.afterSnippet = after.slice(0, 220);

    // ---- mock ----
    await page.nav(base + '/mock/', 45000);
    await new Promise((r) => setTimeout(r, 2500));
    const mBefore = await page.ev(TEXT);
    out.mock = { chars: mBefore.length, snippet: mBefore.slice(0, 200) };
    const start = await page.ev(`(function(){
      var bs=[...document.querySelectorAll('button')].filter(b=>b.getClientRects().length);
      var s=bs.find(b=>/start|begin|mock|exam/i.test(b.innerText));
      if(!s) return 'NO-START-BUTTON';
      s.click(); return s.innerText.trim().slice(0,40);
    })()`);
    await new Promise((r) => setTimeout(r, 3000));
    const mAfter = await page.ev(TEXT);
    out.mock.started = start;
    out.mock.charsAfter = mAfter.length;
    out.mock.timer = (mAfter.match(/\b\d{1,3}:\d{2}\b/) || [null])[0];
    out.mock.hasQuestion = /\?/.test(mAfter);
    out.mock.snippet = mAfter.slice(0, 260);
  } catch (e) {
    out.error = String(e).slice(0, 200);
  } finally {
    try { await page.close(); } catch (e) {}
  }
  console.log(JSON.stringify(out));
})();
