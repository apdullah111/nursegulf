#!/usr/bin/env node
/* Exercise the real SNLE component with synthetic questions in Chrome. No site login or attempt data. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';

// The synthetic page is a Vite test dependency, never part of the site's TypeScript project.
// Check the compiler's actual input list so a broad tsconfig edit cannot silently include it.
const root = fileURLToPath(new URL('../', import.meta.url));
const tsc = fileURLToPath(new URL('../node_modules/typescript/bin/tsc', import.meta.url));
const inputs = execFileSync(process.execPath, [tsc, '--project', 'tsconfig.json', '--listFilesOnly'],
  { cwd: root, encoding: 'utf8' }).replaceAll('\\', '/').split(/\r?\n/);
assert.ok(!inputs.some(file => /\/tests\/snle-dialog\/|\/scripts\/snle-dialog-test\.mjs$/.test(file)),
  'The synthetic SNLE fixture and its runner must stay outside the site TypeScript project');
console.log('SNLE compiler boundary: fixture and runner excluded from the site TypeScript project');

const server = await createServer({
  configFile: false,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0 },
  plugins: [{
    name: 'fixture-without-question-bank',
    // The fixture gives SnleExam its own items. This lookup belongs to the production loader,
    // which the fixture never calls. Stub only the generated lookup so a bare checkout can test.
    resolveId(id) { if (id === './generated/bank/groups') return '\0fixture-bank-groups'; },
    load(id) { if (id === '\0fixture-bank-groups') return 'export const GROUP_OF_SECTION = {}'; },
  }],
});
let browser;
try {
  await server.listen();
  const { port } = server.httpServer.address();
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  for (const width of [390, 1280]) {
    const page = await browser.newPage();
    try {
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.setViewport({ width, height: 844, deviceScaleFactor: 1 });
      await page.goto(`http://127.0.0.1:${port}/tests/snle-dialog/`, { waitUntil: 'load' });
      const confirm = '.sn-dlg[data-confirmation]';
      const first = `${confirm} button:first-of-type`;
      const at = selector => page.evaluate(sel => document.activeElement === document.querySelector(sel), selector);
      const client = await page.createCDPSession();
      const ax = async () => (await client.send('Accessibility.getFullAXTree')).nodes
        .filter(node => !node.ignored).map(node => [node.role?.value, node.name?.value]);
      const questionExposed = async () => (await ax()).some(([, name]) => name?.includes('background marker'));
      await page.waitForSelector('.sn-opt-box');
      assert.equal(await questionExposed(), true, 'fixture question must start in the accessibility tree');
      const opened = async (id, title) => {
        await page.waitForSelector(`${confirm}[aria-labelledby="sn-dlg-title-${id}"]`);
        const proof = await page.evaluate(selector => {
          const dlg = document.querySelector(selector);
          const titleId = dlg.getAttribute('aria-labelledby');
          const title = dlg.querySelector('.sn-dlg-hd');
          return {
            inert: ['sn-hd', 'sn-strip', 'sn-body', 'sn-ft'].every(c => document.querySelector(`.sn > .${c}`).inert),
            liveDialog: !dlg.closest('[inert]'),
            modal: dlg.getAttribute('aria-modal') === 'true',
            uniqueTitle: document.querySelectorAll(`#${titleId}`).length === 1 && document.getElementById(titleId) === title,
            focus: document.activeElement === dlg.querySelector('button'),
          };
        }, confirm);
        assert.deepEqual(proof, { inert: true, liveDialog: true, modal: true, uniqueTitle: true, focus: true }, id);
        assert.ok((await ax()).some(([role, name]) => role === 'alertdialog' && name === title), `accessible name for ${id}`);
        assert.equal(await questionExposed(), false, `background question still in the accessibility tree: ${id}`);
      };
      const closed = async (focus) => {
        await page.waitForSelector(confirm, { hidden: true });
        await page.waitForFunction(sel => document.activeElement === document.querySelector(sel), { timeout: 4000 }, focus)
          .catch(error => { throw new Error(`Closing the confirmation did not return focus to ${focus}`, { cause: error }); });
        assert.equal(await page.$('.sn > [inert]'), null, 'the closed confirmation must not leave inert siblings');
      };
      await page.click('.sn-exit');
      await opened('exit', 'Exit the exam?');
      await page.keyboard.down('Shift');
      try { await page.keyboard.press('Tab'); } finally { await page.keyboard.up('Shift'); }
      assert.equal(await at(`${confirm} button:last-of-type`), true, 'Shift+Tab must wrap first to last');
      await page.keyboard.press('Tab');
      assert.equal(await at(first), true, 'Tab must wrap last to first');
      await page.$eval('.sn-opt-box', button => button.focus());
      assert.equal(await at(first), true, 'inert background rejected programmatic focus');
      await page.keyboard.press('Escape');
      await closed('.sn-exit');
      assert.equal(await questionExposed(), true, 'background question returns on Escape');

      await page.click('.sn-finish');
      await opened('sec1', 'Confirm Finish section');
      await page.click(first);
      await opened('sec2', 'Confirm Finish section');
      await page.keyboard.press('Escape');
      await closed('.sn-finish');
      // The real phase transition removes the opener when the break replaces the paper.
      const finish = await page.$('.sn-finish');
      await page.click('.sn-finish');
      await opened('sec1', 'Confirm Finish section');
      await page.click(first);
      await opened('sec2', 'Confirm Finish section');
      await page.click(first);
      await page.waitForSelector('.sn-break');
      await closed('.sn-ft .sn-btn.next');
      assert.equal(await finish.evaluate(node => node.isConnected), false, 'fixture must really lose its opener');
      await page.click('.sn-ft .sn-btn.next');
      await page.click('.sn-finish');
      await opened('test1', 'Confirm Finish');
      await page.click(first);
      await opened('test2', 'Confirm Finish');
      await page.keyboard.press('Escape');
      await closed('.sn-finish');
      assert.deepEqual(errors, []);
      console.log(`SNLE ${width}px: five named confirmations; inert background; Shift+Tab and Tab wrap; opener and missing-opener focus restoration`);
    } finally { await page.close(); }
  }
} finally {
  await browser?.close();
  await server.close();
}
