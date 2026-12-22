#!/usr/bin/env node
/* Proves the write guard refuses, and that the writers which can ship a blank file go through it.
 *
 * THE FAILURE IT STANDS FOR. `check-no-empty-files` runs at step 0 of `build:site`; every writer runs
 * after it. On 22 December a build wrote a manifest after its guards had passed, which is the same
 * shape: the only check for empty output runs before the last thing that writes output. A writer that
 * truncates `public/sitemap.xml` to nothing ships a sitemap that announces no pages, and nothing in
 * the build reads it afterwards.
 *
 * WHAT THIS ASSERTS.
 *   1. writeText refuses an empty string, and names the file it refused.
 *   2. writeText refuses whitespace-only content, because a file of one newline is blank too.
 *   3. writeText writes real content and reports its byte length.
 *   4. writeJson refuses a value that serialises to nothing.
 *   5. Every writer named in GUARDED imports the guard and has no bare writeFileSync left for its
 *      output path - the wiring cannot be dropped by a later edit without failing here.
 *
 * Exit 0 all hold, 1 a case failed, 2 the test could not run.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeText, writeJson } from './write-guard.mjs';

const GUARDED = ['sitemap.mjs', 'merge-directory.mjs', 'photo-widths.mjs', 'photo-wall.mjs', 'bank-counts.mjs'];

const failures = [];
const ok = (name) => console.log(`empty-write: ok ${name}`);
const fail = (name, why) => { failures.push(`${name}: ${why}`); console.log(`empty-write: FAIL ${name} - ${why}`); };

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'empty-write-'));
try {
  const target = path.join(root, 'out.txt');

  try {
    writeText(target, '');
    fail('refuses an empty string', 'it wrote instead of throwing');
  } catch (e) {
    if (!/refusing to write/.test(e.message) || !e.message.includes('out.txt')) fail('refuses an empty string', `message did not name the file: ${e.message}`);
    else if (fs.existsSync(target)) fail('refuses an empty string', 'it threw but still created the file');
    else ok('refuses an empty string');
  }

  try {
    writeText(target, '  \n\t ');
    fail('refuses whitespace only', 'it wrote instead of throwing');
  } catch { ok('refuses whitespace only'); }

  try {
    const n = writeText(target, 'hello');
    const size = fs.statSync(target).size;
    if (n !== 5 || size !== 5) fail('writes real content', `reported ${n} bytes, file is ${size}`);
    else ok('writes real content');
  } catch (e) { fail('writes real content', e.message); }

  try {
    writeJson(path.join(root, 'out.json'), undefined);
    fail('refuses a value that serialises to nothing', 'it wrote instead of throwing');
  } catch { ok('refuses a value that serialises to nothing'); }

  for (const name of GUARDED) {
    const file = path.join('scripts', name);
    if (!fs.existsSync(file)) { fail(`wiring: ${name}`, 'the writer is not in the tree'); continue; }
    const src = fs.readFileSync(file, 'utf8');
    const imports = /from '\.\/write-guard\.mjs'/.test(src);
    const bare = /fs\.writeFileSync\(/.test(src);
    if (!imports) fail(`wiring: ${name}`, 'does not import the write guard');
    else if (bare) fail(`wiring: ${name}`, 'still has a bare fs.writeFileSync for its output');
    else ok(`wiring: ${name}`);
  }
} catch (e) {
  console.error(`empty-write: could not run - ${e.message}`);
  process.exit(2);
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`empty-write: FAIL ${failures.length} case(s)`);
  process.exit(1);
}
console.log(`empty-write: ${GUARDED.length} writer(s) guarded, every case holds`);
