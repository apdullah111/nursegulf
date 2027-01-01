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
 *
 * A TREE WITH NO .github/workflows IS A LEGAL TREE, NOT A BROKEN ONE. cf-root carries no workflow file
 * on purpose - Cloudflare builds it and GitHub never runs CI there - and on 30 December 2026 the
 * cf-root leg of a publish died here on `scandir ENOENT .github/workflows`, which read as a broken
 * tree when the tree was fine and cost the primary host a rebuild cycle. No directory means no
 * workflow can push to main from here, so the set to check is empty and it holds trivially. An
 * unreadable directory that EXISTS is still an error, and readdirSync still throws for it.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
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
  // A tree with no workflows derives no files. It must pass rather than throw, and it must say so:
  // "0 of 0" is a decision, and a crash is not. Added 30 December 2026 after the cf-root leg died
  // on a missing directory.
  {
    const empty = check([]);
    if (empty.missing.length !== 0) {
      console.error('check-floor-holds: self-test FAILS - a tree with no workflow files must hold trivially');
      process.exit(1);
    }
    ok++;
  }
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

const HAS_DIR = existsSync(DIR);
if (!HAS_DIR) {
  console.log(`check-floor-holds: this tree has no ${DIR}, so no workflow here can push to main (0 of 0)`);
}
const files = (HAS_DIR ? readdirSync(DIR) : [])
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

// THE BOUND LIVES IN ONE PLACE (31 December 2026). The hold helper owns --max-wait and --max-age so
// that changing the number once changes it everywhere. On 30 December the helper was fixed and its
// comment said callers no longer passed them; all five dispatch scripts still did, so every floor kept
// giving up at three minutes into a publish and the comment was a claim the code did not honour. This
// asserts the callers instead of trusting the comment.
const CALLERS_DIR = 'scripts';
const stray = (existsSync(CALLERS_DIR) ? readdirSync(CALLERS_DIR).filter((f) => f.endsWith('.sh')) : [])
  .filter((f) => {
    if (f === 'publish-lock-hold.sh') return false;  // the helper owns the flags; it is not a caller
    const body = readFileSync(join(CALLERS_DIR, f), 'utf8');
    if (!body.includes('publish-lock-hold.sh')) return false;
    return /--max-wait|--max-age/.test(body);
  });
if (stray.length) {
  console.error(`check-floor-holds: ${stray.length} script(s) pass their own lock bounds to publish-lock-hold.sh:`);
  for (const f of stray) console.error(`  scripts/${f}`);
  console.error('  Fix: pass no --max-wait or --max-age. The helper owns both numbers; a caller that sets them');
  console.error('  silently shortens the wait for every floor that runs through it.');
  process.exit(1);
}
console.log(`check-floor-holds: no caller overrides the hold helper's bounds (${(existsSync(CALLERS_DIR) ? readdirSync(CALLERS_DIR).filter((f) => f.endsWith('.sh')) : []).length} script(s) read)`);
