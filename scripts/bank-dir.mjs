/**
 * Where the question bank's files live. One place, so the next move is one line.
 *
 * Two directories, and they are not interchangeable:
 *
 *   BANK_INPUT   bank-input/    the 126 batch files. The build's INPUT. Each carries, per item,
 *                               correct_index, correct_indices, explanation_correct and
 *                               explanations_wrong - the answer key.
 *   BANK_SERVED  public/bank/   index.json and notes.json: the manifest and the study sheets a
 *                               reader's browser fetches.
 *
 * The batch files used to live in public/bank, one rsync away from the tree github.io serves. On
 * 14 December 2026 a publish shipped a dist built before scripts/strip-bank-exports ran, and all 126
 * were downloadable from github.io with no session for 46 minutes. The fix is not a better strip
 * step: it is that the input no longer sits anywhere a publish can reach. bank-input/ is at the repo
 * root, outside public/ (which the pages.dev half of a publish syncs) and outside dist/ (which the
 * github.io half rsyncs), so "a publish cannot carry the answer key" is now a property of where the
 * files are rather than of a step remembering to remove them.
 *
 * The batch file names are read from the directory itself. The served manifest's `files` key used to
 * carry exactly that list, and it was published with the manifest, so it named every batch file.
 *
 * The fallback: a scratch tree or an old checkout that still holds its batch files in public/bank
 * keeps working, because a directory that is not there is not a directory to read. Nothing in the
 * build relies on the fallback; it exists so a one-off script run against a copy of the tree does not
 * need its own layout.
 */
import fs from 'node:fs';
import path from 'node:path';

function inputDir() {
  if (fs.existsSync('bank-input')) return 'bank-input';
  // A scratch tree or an old checkout may still hold the batch files in public/bank. Only then.
  try {
    if (fs.readdirSync('public/bank').some((f) => /^batch-.*\.json$/.test(f))) return 'public/bank';
  } catch { /* no public/bank either */ }
  // Neither place has them: name the real input, so a check that walks nothing says which directory
  // it expected instead of dying on a missing path.
  return 'bank-input';
}
export const BANK_INPUT = inputDir();
export const BANK_SERVED = 'public/bank';

/** The batch files in a bank directory, sorted. `_fixtures.json` is not one of them. */
export function batchNames(dir = BANK_INPUT) {
  return fs.readdirSync(dir)
    .filter((f) => /^batch-.*\.json$/.test(f) && f !== '_fixtures.json')
    .sort();
}

/** The served manifest. Pass a directory to read a scratch tree's own copy instead. */
export function readIndex(dir = null) {
  const file = dir ? path.join(dir, 'index.json') : path.join(BANK_SERVED, 'index.json');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** The served study sheets. */
export function readNotes(dir = null) {
  const file = dir ? path.join(dir, 'notes.json') : path.join(BANK_SERVED, 'notes.json');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
