#!/usr/bin/env node
/* Can the header's account control actually be hit?
 *
 * WHY THIS EXISTS (2 January 2027, main). A probe clicked the signed-in account chip, got
 * clicked:true back, and then waited five seconds for a menu that never opened - the click had landed
 * on div.ng-overlay.ng-root, which covered the chip. Nothing in CI asks that question, so a control can
 * be covered for a whole deploy and every existing check stays green: the DOM has the button, the
 * accessibility tree has the button, and only a hit test at its own coordinates knows the reader cannot
 * press it.
 *
 * THE INSTRUMENT CARRIES ITS OWN RED CASE. elementFromPoint is only evidence if it can be shown to
 * notice a cover, so the same test injects a real div over the control's exact rect and requires the
 * hit to become that div, then removes it and requires the control back. A hit test that cannot fail is
 * a green light with nothing behind it.
 *
 * WHAT IT DOES NOT PROVE: that the control opens what it should, that the menu is usable, or anything
 * about a signed-in session - it runs signed out unless --url points at a page that is signed in. It
 * proves one thing: at the control's own centre, the topmost element is the control.
 *
 * Usage: node scripts/hit-test.mjs [--url http://127.0.0.1:4173/] [--width 1280]
 */
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';

const arg = (name, dflt) => {
  const i = process.argv.indexOf('--' + name);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
};
const width = Number(arg('width', '1280'));
const root = fileURLToPath(new URL('../', import.meta.url));

// IT SERVES ITSELF (2 January 2027). The first version pointed at a URL and expected a separate step to
// have a server up; that step died twice in CI - a bare vite build served by python rendered no buttons,
// and a backgrounded vite preview did not survive its own step - before the assertion ever ran. The
// snle-dialog test already solved this: start vite's own server inside the test, navigate to what it
// serves, close both in the finally. No step to die, no process to lose.
const server = await createServer({
  root,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, strictPort: false },
});
await server.listen();
const { port } = server.httpServer.address();
// THE APP LIVES UNDER ITS BASE PATH: the dev server answers / with a redirect to /nursegulf/ (source's
// base), and a test that navigates to / and waits for buttons would be waiting on a page that only
// arrives after the redirect. Navigating straight there removes the redirect from the question.
// A ROUTE, NOT THE ARRIVAL PAGE. The intro overlay (.ngi-stage) belongs to the arrival page and
// covers the whole viewport for its own few seconds - on the served site it clears, in a dev server with
// no fonts it can sit there. The header is on every route, so the test asks on one where the intro is
// not part of the page's job: /practice/.
const url = arg('url', `http://127.0.0.1:${port}/nursegulf/practice/`);

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
let chosen = null;
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport({ width, height: 844, deviceScaleFactor: 1 });
  await page.goto(url, { waitUntil: 'load', timeout: 45000 });
  await page.waitForFunction(() => document.querySelectorAll('button').length > 0, { timeout: 20000 });
  // THE ARRIVAL INTRO COVERS THE WHOLE VIEWPORT FOR A FEW SECONDS, and it is a real cover: on the first
  // run of this test the hit at the header's centre was div.ngi-stage, which is the intro, not a defect.
  // So the test waits for it to clear, and says so when it does not - a splash that never lifts is its
  // own finding and must not be mistaken for a covered control.
  const hadStage = await page.evaluate(() => !!document.querySelector('.ngi-stage'));
  const cleared = hadStage
    ? await page.waitForFunction(() => !document.querySelector('.ngi-stage'), { timeout: 15000 }).then(() => true).catch(() => false)
    : true;
  assert.equal(cleared, true, 'the arrival intro (.ngi-stage) was still covering the page after 15s');
  await new Promise(r => setTimeout(r, 600));

  // THE CONTROL. The account chip when signed in, the same slot's Sign in button when signed out -
  // whichever the header renders first, named in the output so the choice is never a guess.
  const found = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('header button, [role="banner"] button, nav button')];
    const pick = btns.find(b => /^(Sign in|Account:|Sign out)/i.test((b.getAttribute('aria-label') || b.textContent || '').trim()))
      || btns.find(b => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    if (!pick) return null;
    const r = pick.getBoundingClientRect();
    return {
      name: (pick.getAttribute('aria-label') || pick.textContent || '').trim().slice(0, 60),
      rect: { x: r.x, y: r.y, w: r.width, h: r.height },
    };
  });
  assert.ok(found, 'the header renders no control to hit-test - the page did not load, or the header changed shape');
  chosen = found;
  const cx = found.rect.x + found.rect.w / 2;
  const cy = found.rect.y + found.rect.h / 2;

  const hit = () => page.evaluate((x, y) => {
    const el = document.elementFromPoint(x, y);
    if (!el) return 'none';
    return el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(/\s+/)[0] : '');
  }, cx, cy);
  const isControl = () => page.evaluate((x, y) => {
    const el = document.elementFromPoint(x, y);
    const btn = [...document.querySelectorAll('header button, [role="banner"] button, nav button')]
      .find(b => /^(Sign in|Account:|Sign out)/i.test((b.getAttribute('aria-label') || b.textContent || '').trim()))
      || [...document.querySelectorAll('header button, [role="banner"] button, nav button')]
        .find(b => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    return !!(el && btn && (el === btn || btn.contains(el)));
  }, cx, cy);

  // 1. AT REST: the control, or something inside it.
  assert.equal(await isControl(), true,
    `at rest the hit at the control's centre is ${await hit()}, not the control "${found.name}" - it is covered`);

  // 2. THE COVER: a real div over its exact rect must take the hit. This is the red case, and it is why
  // the assertion above means anything.
  await page.evaluate((r) => {
    const cover = document.createElement('div');
    cover.id = 'ng-hit-test-cover';
    cover.className = 'ng-hit-test-cover';
    cover.style.cssText = `position:fixed;left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;z-index:2147483647;background:transparent`;
    document.body.appendChild(cover);
  }, found.rect);
  assert.equal(await hit(), 'div.ng-hit-test-cover', 'a div over the control did not take the hit, so this test cannot see a cover');

  // 3. COVER REMOVED: the control again.
  await page.evaluate(() => document.getElementById('ng-hit-test-cover')?.remove());
  assert.equal(await isControl(), true, 'with the cover removed the control is still not hit - it moved or was replaced');

  assert.deepEqual(errors, [], `the page raised ${errors.length} error(s): ${errors[0] || ''}`);
  console.log(`hit-test ${width}px: "${chosen.name}" at ${Math.round(chosen.rect.w)}x${Math.round(chosen.rect.h)} - `
    + 'control at rest, cover takes the hit, control back when removed');
} finally {
  await browser.close();
  await server.close();
}
