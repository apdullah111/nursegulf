/**
 * The bank's fingerprint, in ONE place, because two programs have to agree on it exactly.
 *
 * WHAT IT IS. A sha256 over every batch file's NAME and BYTES, in name order, truncated to 16 hex
 * characters. A batch added, removed or edited changes it; a feed carry, a rebuilt bundle or a
 * different build machine does not.
 *
 * WHY TWO PROGRAMS NEED IT. The option-length gate decides whether to enforce the tied cap and the
 * shrink rule by comparing the bank it is judging against the bank that was PUBLISHED. That
 * comparison is only meaningful if the published record and the run asking the question compute the
 * same string from the same bytes, so the function lives here and both import it:
 *
 *   scripts/check-option-length.mjs   asks "is this bank the one that was published?"
 *   scripts/write-build-id.mjs        records it in dist/build-id.json at build time
 *
 * A COPY OF THIS FUNCTION IN EITHER PLACE WOULD BE THE BUG, not the convenience: two implementations
 * that drift by a separator produce a digest that never matches, which reads exactly like a bank that
 * changed on every publish - and a gate that always fires is a gate that gets switched off.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * @param {string} dir directory holding batch-*.json
 * @returns {string|null} 16 hex characters, or null when the directory holds no batch files
 */
export function bankDigest(dir) {
  let names;
  try {
    names = fs.readdirSync(dir).filter((f) => /^batch-.*\.json$/.test(f)).sort();
  } catch {
    return null;
  }
  if (!names.length) return null;
  const h = crypto.createHash('sha256');
  for (const f of names) {
    const raw = fs.readFileSync(path.join(dir, f));
    h.update(f);
    h.update('\0');
    h.update(raw);
    h.update('\0');
  }
  return h.digest('hex').slice(0, 16);
}
