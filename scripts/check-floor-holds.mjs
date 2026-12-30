#!/usr/bin/env node
/**
 * check-floor-holds.mjs - a workflow that commits to main must hold the publish lock first.
 *
 * WHY (29 December 2026). Twice in one morning a floor pushed to main while a publish was mid-flight:
 * the publisher reads main, writes its assets commit, reads main again, and a push in that window makes
 * the tree "1 behind, 1 ahead". On the second one the publisher rebased, restarted, and stopped on its
 * own lock - main took the build, cf-root did not, and github.io served a new build-id.json over the
 * old HTML until a person closed it by hand. The hold helper already existed (scripts/publish-lock-hold.sh,
 * wired into the dispatch scripts); the workflows that commit state to main never called it.
 *
 * WHAT THIS ASSERTS. Any workflow that pushes to main calls scripts/publish-lock-hold.sh somewhere in
 * the same file. It does not check the arguments - the helper's own rules bound the wait and never drop
 * a carry - it checks that the hold is wired at all, which is the part a person forgets.
 *
 * The check reads the files, so a workflow that gains a main push tomorrow fails this until it holds.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = process.argv[2] || '.github/workflows';
const HOLD = 'publish-lock-hold.sh';
const MAIN_PUSH = /git push[^\n]*(HEAD:main|\borigin\s+main\b|refs\/heads\/main)/;

export function check(files) {
  const missing = [];
  const holding = [];
  for (const [name, text] of files) {
    if (!MAIN_PUSH.test(text)) continue;
    if (text.includes(HOLD)) holding.push(name);
    else missing.push(name);
  }
  return { missing, holding };
}

function selfTest() {
  const cases = [
    ['commits to main and holds', 'git push origin HEAD:main', 'bash scripts/publish-lock-hold.sh --lock-ref origin refs/locks/publish', true],
    ['commits to main and does not hold', 'git push origin HEAD:main', 'git commit -m x', false],
    ['pushes only to source, no hold needed', 'git push origin HEAD:source', 'git commit -m x', true],
  ];
  let ok = 0;
  for (const [name, push, other, want] of cases) {
    const text = `run: |\n  ${other}\n  ${push}\n`;
    const { missing } = check([['fixture.yml', text]]);
    const got = missing.length === 0;
    if (got !== want) {
      console.error(`check-floor-holds: self-test FAILS - ${name}: expected ${want ? 'pass' : 'fail'}, got ${got ? 'pass' : 'fail'}`);
      process.exit(1);
    }
    ok++;
  }
  console.log(`check-floor-holds: self-test passes - ${ok} case(s), including a main push that does not hold (the red case)`);
}

if (process.argv.includes('--self-test')) {
  selfTest();
  process.exit(0);
}

const files = readdirSync(DIR)
  .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
  .map((f) => [f, readFileSync(join(DIR, f), 'utf8')]);
const { missing, holding } = check(files);
if (missing.length) {
  console.error(`check-floor-holds: ${missing.length} workflow(s) push to main without holding the publish lock:`);
  for (const f of missing) console.error(`  ${f}`);
  console.error('  Fix: call scripts/publish-lock-hold.sh before the commit, so main cannot move under a publish.');
  process.exit(1);
}
console.log(`check-floor-holds: every workflow that pushes to main holds the publish lock (${holding.length} of ${files.length})`);
