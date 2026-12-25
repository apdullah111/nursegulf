#!/usr/bin/env node
/* Refuses a tracked file that is zero bytes.
 *
 * Why: on 15 December three `git show <sha>:<path> > <path>` commands ran against the wrong
 * repository, failed, and left package.json, check-keys-present.mjs and events_recheck.py EMPTY on
 * main. A redirect creates its target before the command runs, so the failure was invisible in the
 * diff of a file that had content a minute earlier. One line here would have caught it.
 *
 * An intentionally empty file is allowed, but it has to be named below with a reason, so the check
 * stays honest instead of becoming a check people disable.
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';

const ALLOWED = new Map([
  ['scripts/tsc-baseline.txt', 'a typecheck baseline with no known errors: the empty file IS the baseline'],
]);

let files = [];
try {
  files = execSync('git ls-files -z', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().split('\0').filter(Boolean);
} catch {
  console.log('empty-files: not a git checkout - nothing checked');
  process.exit(0);
}
const empty = files.filter((f) => {
  try { return fs.statSync(f).isFile() && fs.statSync(f).size === 0; } catch { return false; }
});
const unexpected = empty.filter((f) => !ALLOWED.has(f));
for (const f of empty) {
  console.log(unexpected.includes(f)
    ? `empty-files: FAIL ${f} is tracked and empty (0 bytes)`
    : `empty-files: allowed ${f} - ${ALLOWED.get(f)}`);
}
if (unexpected.length) {
  console.error(`empty-files: FAIL ${unexpected.length} tracked file(s) are zero bytes. A failed redirect or a truncated write leaves this; restore the content or remove the file.`);
  process.exit(1);
}
console.log(`empty-files: ${files.length} tracked file(s), none empty unexpectedly`);
