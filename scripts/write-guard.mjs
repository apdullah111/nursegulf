/* A writer refuses to write nothing.
 *
 * WHY. `check-no-empty-files` runs at step 0 of `build:site`, and every writer runs after it:
 * merge-directory, photo-widths, bank-bundle, bank-counts, photo-wall, sitemap, the forms build and
 * prerender. A writer that truncates a tracked file therefore ships a blank page or an empty dataset
 * that no check ever sees, because the only check for it had already run. On 15 December three failed
 * redirects left package.json and two scripts at zero bytes; the check that exists for that class was
 * written afterwards and placed before the writers, so it catches a bad commit and cannot catch a bad
 * build.
 *
 * The fix that cannot be forgotten is at the point of writing. The function that writes refuses an
 * empty payload rather than trusting a check placed earlier in the order, which is the same rule
 * `bank-counts.mjs` now applies to the source it reads.
 *
 * WHAT COUNTS AS EMPTY. Nothing, or only whitespace. A file whose whole content is a newline reads as
 * blank to a person and to a parser, and both are what a failed template or a missing input produces.
 * A writer with a legitimate empty output writes with `fs.writeFileSync` directly and says why in a
 * comment, so the decision is visible in review instead of assumed.
 */
import fs from 'node:fs';

/** Write `text` to `file`, refusing an empty payload. Returns the byte length written. */
export function writeText(file, text, what = file) {
  if (typeof text !== 'string' || text.trim() === '') {
    throw new Error(`refusing to write ${what}: the content is empty, and an empty file ships as a blank page or an empty dataset`);
  }
  fs.writeFileSync(file, text);
  return Buffer.byteLength(text);
}

/** Write `value` as pretty JSON, refusing a payload that serialises to nothing. */
export function writeJson(file, value, what = file) {
  const text = JSON.stringify(value, null, 2);
  if (typeof text !== 'string') {
    throw new Error(`refusing to write ${what}: the value serialises to nothing`);
  }
  return writeText(file, text + '\n', what);
}
