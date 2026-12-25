#!/usr/bin/env node
/**
 * check-publisher-shapes.mjs - the three defects the ownership switch produced, asserted.
 *
 * The migration's reader and check were right on their first run; the publisher code written around
 * them was not, and each failure was caught by a guard refusing rather than by a test. These are the
 * three shapes, asserted against the committed copies in deploy/publishers/ so a future edit to that
 * code cannot quietly reintroduce them.
 *
 *   1. A directory row is never treated as a file and never stripped to its parent. Both halves of
 *      this were real: "main-only" was read as every main-direction path, so `courses` was handed to
 *      the placement step and git answered "/downloads/root-tree/courses: Is a directory"; and the
 *      path was then reduced with ${_p%/*}, turning forms/manifest.json into "forms".
 *   2. A source-direction path is resolved on the source side, never against main, and a skip is
 *      printed rather than counted in silence.
 *   3. The cf-root sync carries deploy/, because every publisher now reads deploy/ownership.txt and
 *      a tree without it fails its build.
 *
 * Usage: node scripts/check-publisher-shapes.mjs [--dir deploy/publishers]
 */
import fs from 'node:fs';

const dir = (() => {
  const i = process.argv.indexOf('--dir');
  return i > 0 ? process.argv[i + 1] : 'deploy/publishers';
})();

let bad = 0;
const fail = (m) => { console.log('publisher-shapes: FAIL ' + m); bad++; };
const read = (f) => fs.readFileSync(`${dir}/${f}`, 'utf8');

// 1. the carry! loop must not strip a path component, and must skip directory rows
const cf = read('publish-cfroot.sh');
// The last while-block before the carry! loop, so the protect loop above it (which legitimately
// strips a dir row's /*) is not part of the test.
const carryLoop = cf.match(/while IFS= read -r _p; do(?:(?!while IFS= read -r _p; do)[\s\S])*?done < <\(_own 'carry!'\)/);
if (!carryLoop) {
  fail("publish-cfroot.sh has no carry! loop reading from scripts/ownership.mjs");
} else {
  const body = carryLoop[0];
  if (/\$\{_p%\/\*\}/.test(body)) {
    fail("publish-cfroot.sh strips the last path component in the carry! loop (${_p%/*}); a path is carried whole");
  }
  if (!/\*'\/\*'\)\s*continue/.test(body)) {
    fail("publish-cfroot.sh does not skip a directory row in the carry! loop; a directory is not a main-only file");
  }
}

// 2. source-direction paths resolve on the source side
const co = fs.readFileSync('scripts/check-ownership.mjs', 'utf8');
if (!/origin\/source|nursegulf-publish\/source/.test(co)) {
  fail("check-ownership.mjs does not resolve a source-direction path against a source ref");
}
if (!/skipped\+\+/.test(co)) {
  fail("check-ownership.mjs does not count a skip; an unresolved path must be printed, not passed");
}

// 3. the sync set carries deploy/
if (!/for d in [^;]*\bdeploy\b[^;]*; do/.test(cf)) {
  fail("publish-cfroot.sh does not sync deploy/, so a build tree has no deploy/ownership.txt");
}

console.log(bad
  ? `publisher-shapes: ${bad} shape(s) broken`
  : 'publisher-shapes: 3 shape(s) hold - directory rows carried whole, source paths resolved on the source side, deploy/ synced');
process.exit(bad ? 1 : 0);
