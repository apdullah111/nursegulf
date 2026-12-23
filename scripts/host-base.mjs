/**
 * The path base this tree builds with: '/' on the host that serves the site at its root, '/nursegulf/'
 * on the host that serves it from a subpath.
 *
 * WHY THIS IS A MODULE AND NOT A LITERAL. Until 23 December 2026 the base was typed into
 * vite.config.ts and scripts/prerender.mjs, and the two hosts need different values: github.io serves
 * the site under /nursegulf/, Cloudflare Pages serves cf-root at the root. So when a build-config
 * change was pinned and carried between the trees, the carry took the wrong base with it - cf-root
 * c7c81839e put '/nursegulf/' into every asset URL on pages.dev, nothing resolved, and the primary
 * host showed its "did not finish loading" screen from 13:43:22Z to 13:50:16Z.
 *
 * A file that must differ between hosts will be carried wrong eventually, so the difference is now an
 * INPUT and the files that read it are byte-identical on both branches. Resolution order, highest
 * first:
 *
 *   1. SITE_BASE in the environment - how a check, a proof run, or a local build states the answer.
 *   2. deploy/host-base in this tree - a one-line file the root-serving tree carries and the subpath
 *      tree does not, so a config carried between the two still builds correctly on both.
 *   3. '/nursegulf/' - the subpath default, which is what a plain source checkout is.
 *
 * The value is never guessed from the branch name, the remote URL or a hostname at build time: a tree
 * that cannot say which host it is gets the subpath, which is the safe direction because it is what
 * the source tree builds with and a wrong base is refused by scripts/check-base.mjs before a page is
 * written.
 */
import fs from 'node:fs';

const MARKER = new URL('../deploy/host-base', import.meta.url);

/** A path base is '/' or '/path/'. Anything else is a typo that would 404 every asset on the site. */
function checkBase(value, where) {
  const v = String(value).trim();
  if (v === '/') return v;
  if (!/^\/[A-Za-z0-9._~-]+(\/[A-Za-z0-9._~-]+)*\/$/.test(v)) {
    throw new Error(`host-base: ${where} says "${v}", which is not a path base of the form / or /path/`);
  }
  return v;
}

/** Where the answer came from, so a refusal can name it rather than just the value. */
export function hostBaseInfo(fallback = '/nursegulf/') {
  const env = (process.env.SITE_BASE || '').trim();
  if (env) return { base: checkBase(env, 'SITE_BASE in the environment'), from: 'SITE_BASE in the environment' };
  if (fs.existsSync(MARKER)) {
    return { base: checkBase(fs.readFileSync(MARKER, 'utf8'), 'deploy/host-base'), from: 'deploy/host-base' };
  }
  return { base: checkBase(fallback, 'the built-in fallback'), from: `the built-in fallback (${fallback})` };
}

export function hostBase(fallback = '/nursegulf/') {
  return hostBaseInfo(fallback).base;
}

/** The marker's path, so a check can say where it looked rather than only that it found nothing. */
export function hostBaseMarker() {
  return MARKER;
}
