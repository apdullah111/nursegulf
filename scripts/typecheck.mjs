#!/usr/bin/env node
/**
 * Fails the build on a NEW type error.
 *
 * Why: `vite build` strips types without checking them, so a record can violate its own declared
 * shape and the build stays green. That is how an unimported constant shipped once: the app threw
 * on /practice/ at runtime and the build had passed.
 *
 * THIS TREE TYPECHECKS CLEAN. The baseline file exists so a known error can be recorded deliberately
 * rather than by loosening the gate, and it is EMPTY on source, main and cf-root as of 24 December
 * 2026. It was empty before that too, but for the wrong reason: it had been written by a run in which
 * TypeScript never executed, and the header here still claimed 35 pre-existing errors that no longer
 * existed. An empty baseline is the better state; the sentence claiming 35 was the defect.
 *
 * So: the gate fails on any type error, `node scripts/typecheck.mjs --write-baseline` records the
 * current errors as known, and that should be a deliberate act with a reason in the commit. Shrink
 * the baseline, never grow it, and do not grow it to make a red run green.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const BASELINE = path.join(ROOT, 'scripts', 'tsc-baseline.txt');

/* THE PROJECT'S OWN CHECKER, NOT WHATEVER npx FINDS (24 December 2026). `npx --no-install tsc` was
   measured finding a tsc in a worktree with no node_modules at all - a global or cached one - so this
   gate could report on a toolchain the build does not use. That is the same defect as the guard below,
   one layer down: a check measuring something other than the thing it claims to measure. The checker
   is resolved from this tree's own node_modules and from nowhere else. Absent means the gate did not
   run, and says so, even when some other tsc is sitting on the PATH waiting to answer. */
const TSC_CANDIDATES = ['node_modules/typescript/bin/tsc', 'node_modules/.bin/tsc'];
const tscPath = TSC_CANDIDATES.map((p) => path.join(ROOT, p)).find((p) => fs.existsSync(p));
if (!tscPath) {
  console.error('typecheck: THE CHECKER DID NOT RUN - this tree has no TypeScript in node_modules.');
  console.error(`  looked for ${TSC_CANDIDATES.join(' and ')} under ${ROOT}`);
  console.error('  npx is deliberately not used: it can find a tsc that is not the one this build uses,');
  console.error('  and a gate that passes on a stranger\'s toolchain is not a gate.');
  console.error('  Nothing was checked, so this is not a clean tree. Install the dependencies and run it again.');
  process.exit(1);
}

/* Run the file itself, so a checker that is a native binary and a checker that is a JavaScript file
   with a shebang are both run the way their author intended. If the file cannot be executed at all -
   no shebang, no exec bit - run it through node rather than reporting a failure that is about the
   launcher and not about the types. */
const runChecker = () => {
  const opts = { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] };
  try {
    return execFileSync(tscPath, ['--noEmit'], opts);
  } catch (e) {
    if (e.status === null || e.status === undefined) return execFileSync(process.execPath, [tscPath, '--noEmit'], opts);
    throw e;
  }
};

let raw = '';
try {
  raw = runChecker();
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
    console.error('typecheck: THE CHECKER DID NOT RUN - the project\'s tsc failed without reporting a single type error.');
    console.error(`  ran ${path.relative(ROOT, tscPath)}: exit status ${e.status === undefined ? 'none' : e.status}, signal ${e.signal || 'none'}`);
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
