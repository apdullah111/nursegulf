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
}

// Keyed by file, code and message with the line and column stripped: a baseline of exact
// positions would call every shifted line a new error, which is how a real check earns a
// reputation for crying wolf and gets switched off.
const errors = raw
  .split('\n')
  .filter((l) => / error TS\d+/.test(l))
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
