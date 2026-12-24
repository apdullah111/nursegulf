#!/usr/bin/env node
/**
 * Fails the build on a NEW type error.
 *
 * Why: `vite build` strips types without checking them, so a record can violate its own declared
 * shape and the build stays green. That is how an unimported constant shipped once: the app threw
 * on /practice/ at runtime and the build had passed.
 *
 * The tree already carries 35 pre-existing errors (missing vite/client types, css side-effect
 * imports, a duplicate identifier in Sim.tsx, a few real ones). Fixing them all is a separate job,
 * so this compares against scripts/tsc-baseline.txt and fails only on errors that are not in it.
 * The baseline is a floor, not an excuse: shrink it, never grow it. `node scripts/typecheck.mjs
 * --write-baseline` re-records it, and that should be a deliberate act with a reason in the commit.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const BASELINE = path.join(ROOT, 'scripts', 'tsc-baseline.txt');

let raw = '';
try {
  raw = execFileSync('npx', ['--no-install', 'tsc', '--noEmit'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
} catch (e) {
  raw = `${e.stdout || ''}${e.stderr || ''}`;
  /* WHY THIS BRANCH EXISTS (24 Dec 2026). tsc exits non-zero for exactly one reason this script
     wants to hear: it found type errors. Any other failure - no binary, dependencies not installed,
     a crash - means the checker never ran. The old code took whatever came back, found no
     "error TS" line in it, and printed "typecheck ok: no new type errors" with exit 0, so a tree
     that was never checked was reported as clean. Observed in a fresh worktree with no
     node_modules/.bin/tsc present: exit 0 in 1.2 seconds, on a gate whose whole purpose is to fail
     the build on a type error. A gate that is green when the checker is absent is worse than no
     gate, because everything downstream trusts it. */
  if (!/error TS\d+/.test(raw)) {
    console.error('typecheck: THE CHECKER DID NOT RUN - `npx --no-install tsc --noEmit` failed without reporting a single type error.');
    console.error(`  exit status ${e.status === undefined ? 'none' : e.status}, signal ${e.signal || 'none'}`);
    const said = raw.trim();
    if (said) console.error('  it said: ' + said.split('\n').slice(0, 6).join('\n           '));
    console.error('  Nothing was checked, so this is not a clean tree. Install the dependencies and run it again.');
    process.exit(1);
  }
}

// Keyed by file, code and message with the line and column stripped: a baseline of exact
// positions would call every shifted line a new error, which is how a real check earns a
// reputation for crying wolf and gets switched off.
/* A diagnostic that starts a line is a diagnostic too: config-level failures such as
   "error TS2688: Cannot find type definition file" have no file name in front of them, and the
   old filter required a space before "error", so it never counted one. That is the same defect as
   the guard below, one layer down - a check that cannot see a failure reports it as a pass. */
const errors = raw
  .split('\n')
  .filter((l) => /error TS\d+/.test(l))
  .map((l) => l.trim().replace(/\(\d+,\d+\)/, ''))
  .sort();

if (process.argv.includes('--write-baseline')) {
  fs.writeFileSync(BASELINE, errors.join('\n') + (errors.length ? '\n' : ''));
  console.log(`typecheck: baseline written with ${errors.length} known error(s)`);
  process.exit(0);
}

const known = new Set(
  fs.existsSync(BASELINE)
    ? fs.readFileSync(BASELINE, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean)
    : []
);
const fresh = errors.filter((e) => !known.has(e));

if (fresh.length) {
  console.error(`typecheck: ${fresh.length} new type error(s) - the build does not ship these.\n`);
  for (const e of fresh) console.error('  ' + e);
  console.error(`\n  ${errors.length} error(s) total, ${known.size} known in scripts/tsc-baseline.txt.`);
  process.exit(1);
}

console.log(`typecheck ok: no new type errors (${errors.length} known, ${known.size} in the baseline)`);
