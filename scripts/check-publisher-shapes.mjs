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

// THE SELF-TEST (main, 26 December 2026). This gate decides whether a publish is allowed to run, and
// nothing had ever made it refuse. Each shape is planted in a copy of the real files and the CLI is run
// against that copy, so what is asserted is the exit code and the sentence an operator sees. A shape that
// cannot be planted is a FAILURE of the self-test, not a pass: a test that cannot build its fault cannot
// see the fault.
if (process.argv.includes('--self-test')) {
  const os = await import('node:os');
  const path = await import('node:path');
  const { spawnSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const cases = [];
  const build = () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pub-shapes-'));
    fs.mkdirSync(path.join(root, 'deploy'), { recursive: true });
    fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
    fs.cpSync(path.join(repo, 'deploy', 'publishers'), path.join(root, 'deploy', 'publishers'), { recursive: true });
    fs.copyFileSync(path.join(repo, 'scripts', 'check-ownership.mjs'), path.join(root, 'scripts', 'check-ownership.mjs'));
    fs.copyFileSync(path.join(repo, 'deploy', 'ownership.txt'), path.join(root, 'deploy', 'ownership.txt'));
    return root;
  };
  const edit = (root, rel, fn) => {
    const p = path.join(root, rel);
    const before = fs.readFileSync(p, 'utf8');
    const after = fn(before);
    if (after === before) throw new Error(`could not plant a fault in ${rel}: the text it edits is not there`);
    fs.writeFileSync(p, after);
  };
  const run = (root) => {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--root', root], { encoding: 'utf8' });
    return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
  };
  const expect = (name, mutate, wantCode, wantText) => {
    const root = build();
    try {
      if (mutate) mutate(root);
      const r = run(root);
      const line = r.out.trim().split('\n').filter(Boolean).pop() || '';
      if (r.code !== wantCode) cases.push(`${name}: expected exit ${wantCode}, got ${r.code} - ${line.slice(0, 120)}`);
      else if (!r.out.includes(wantText)) cases.push(`${name}: expected "${wantText}", got "${line.slice(0, 120)}"`);
    } catch (e) {
      cases.push(`${name}: ${e.message}`);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  };
  const CF = 'deploy/publishers/publish-cfroot.sh';
  expect('a tree that holds all five shapes passes', null, 0, '5 shape(s) hold');
  expect('a carry loop that strips a path component is refused',
    (root) => edit(root, CF, (t) => t.replace('  COLLECTOR_MAIN_ONLY+=("$_p")', '  _p=${_p%/*}\n  COLLECTOR_MAIN_ONLY+=("$_p")')), 1, 'strips the last path component');
  expect('a carry loop that carries a directory row is refused',
    (root) => edit(root, CF, (t) => t.replace(`case "$_p" in *'/*') continue ;; esac`, `case "$_p" in *'/*') : ;; esac`)), 1, 'does not skip a directory row');
  expect('a sync set read from a literal list is refused',
    (root) => edit(root, CF, (t) => t.replace('_own sync', 'for d in public src scripts docs deploy tests; do')), 1, 'does not read its sync set');
  expect('a shell keyword glued to the next word is refused',
    (root) => edit(root, CF, (t) => t.replace("done < <(_own 'carry!')", "done < <(_own 'carry!')\ndonethen echo glued")), 1, 'shell keyword run into the next word');
  const DP = 'deploy/publishers/deploy-publish.sh';
  // THE FAULT IS PLANTED IN THE LAST EXIT TRAP, WHICH IS THE ONE THE SHELL RUNS (1 January 2027).
  // Deleting the early trap instead would leave the late one in place and the check would pass, which is
  // exactly the blind test this case exists to prevent.
  expect('a publisher whose LAST exit trap drops the cleanup is refused',
    (root) => edit(root, DP, (t) => {
      const lines = t.split('\n');
      const idx = lines.map((l, i) => (/^\s*trap\s/.test(l) && /\bEXIT\b/.test(l) ? i : -1)).filter((i) => i >= 0).pop();
      lines[idx] = lines[idx].replace(/\s*;?\s*_publish_cleanup/, '');
      return lines.join('\n');
    }), 1, 'does not call _publish_cleanup');
  // The EXIT trap alone is removed, not all three: a file that still cleans up on TERM and INT is
  // exactly the state the shipped script was in, and the check must refuse it.
  expect('a cf-root publisher whose EXIT trap drops the cleanup is refused',
    (root) => edit(root, CF, (t) => t.split('\n').filter((l) => !/^\s*trap\s+'_cfroot_cleanup'\s+EXIT\s*$/.test(l)).join('\n')),
    1, 'sets no EXIT trap, so a clean run leaves /tmp/publish-cfroot.lock behind');
  expect('an ownership manifest with no deploy sync row is refused',
    (root) => edit(root, 'deploy/ownership.txt', (t) => t.split('\n').filter((l) => !/^deploy\s+source\s+sync\s*$/.test(l)).join('\n')), 1, 'no sync row for deploy/');
  if (cases.length) {
    console.error('check-publisher-shapes: SELF-TEST FAILED - the gate does not refuse what it claims to');
    for (const c of cases) console.error('  ' + c);
    process.exit(2);
  }
  console.log('check-publisher-shapes: self-test passes - 8 case(s), seven planted shapes and a control');
  process.exit(0);
}

const root = (() => {
  const i = process.argv.indexOf('--root');
  return i > 0 ? process.argv[i + 1] : '.';
})();
const dir = (() => {
  const i = process.argv.indexOf('--dir');
  return i > 0 ? process.argv[i + 1] : `${root}/deploy/publishers`;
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
const co = fs.readFileSync(`${root}/scripts/check-ownership.mjs`, 'utf8');
if (!/origin\/source|nursegulf-publish\/source/.test(co)) {
  fail("check-ownership.mjs does not resolve a source-direction path against a source ref");
}
if (!/skipped\+\+/.test(co)) {
  fail("check-ownership.mjs does not count a skip; an unresolved path must be printed, not passed");
}

// 3. the sync set is derived from the manifest, and the manifest carries deploy/
//
// Until 25 December this asserted that a literal list in the publisher happened to contain `deploy`. It
// did, and that was the whole of the protection: a directory the build reads could be missing from the
// list and this shape would still pass, because it only ever asked about one name. tests/ was in exactly
// that position on 24 December. The shape now asserts the mechanism instead of one member of it - the
// sweep reads `_own sync`, the manifest has a sync row for deploy/ - and refuses the literal list by name,
// so the old form cannot come back and pass.
if (!/_own sync/.test(cf)) {
  fail('publish-cfroot.sh does not read its sync set from scripts/ownership.mjs (_own sync); the sweep is a second copy of a fact the manifest owns');
}
if (/for d in public src scripts docs deploy tests; do/.test(cf)) {
  fail('publish-cfroot.sh still carries the literal sweep list');
}
const own = fs.readFileSync(`${root}/deploy/ownership.txt`, 'utf8');
const syncRows = own.split('\n')
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#'))
  .map((l) => l.split(/\s+/))
  .filter((p) => p.length === 3 && p[2].split(',').includes('sync'))
  .map((p) => p[0]);
if (!syncRows.includes('deploy')) {
  fail('deploy/ownership.txt has no sync row for deploy/, so a build tree has no deploy/ownership.txt');
}
if (!syncRows.length) {
  fail('deploy/ownership.txt has no sync rows at all, so the publisher would sync nothing and build whatever the tree already held');
}

// 4. NO GLUED KEYWORDS. A shell keyword run together with the next word - `donethen`, `fielse`, `dodone` -
// is the shape a bad edit makes, and the publisher has printed command-not-found and then reported
// PUBLISH COMPLETE because of one. Asked for on 25 December after the patch that carries this check was
// already cut, so its absence there is expected rather than an oversight.
// SHAPE 4 ONLY LOOKS AT SHELL, NOT AT WHAT THE SHELL WRITES (25 December 2026). These publishers carry
// Python and JavaScript inside heredocs, where `else:`, `}, open(path, "w")` and `done` at the start of a
// line are the embedded language's own syntax. Linting them as shell flags correct code, and a lint that
// cries wolf is how a check gets switched off - the same lesson as `do` being a prefix of `done`. So the
// heredoc bodies are blanked first, keeping the line numbers so a finding still points at the file.
const shellOnly = (text) => {
  const out = [];
  let delim = null;
  for (const line of text.split('\n')) {
    if (delim) {
      const t = line.trim();
      if (t === delim || t === `${delim})` || t === `${delim};`) delim = null;
      out.push('');
      continue;
    }
    out.push(line);
    const m = line.match(/<<-?\s*'?"?([A-Za-z_][A-Za-z0-9_]*)'?"?/);
    if (m) delim = m[1];
  }
  return out.join('\n');
};
const KEYWORDS = new Set(['done', 'fi', 'esac', 'else', 'then', 'do', '}']);
const glued = shellOnly(cf).split('\n')
  .map((line, i) => ({ line, n: i + 1 }))
  // The FIRST WORD of the line, and only when it starts with a keyword but is not one. A regex on the
  // line alone cannot do this: `do` is a prefix of `done`, so `^(do)[^\s]` matches `done < <(...)` and
  // the first version of this lint flagged eighteen legitimate lines. A lint that cries wolf on correct
  // code is how a check gets switched off, so it compares words.
  .filter(({ line }) => {
    const w = line.trim().split(/\s+/)[0] || '';
    if (!w || KEYWORDS.has(w)) return false;
    // WHAT COUNTS AS GLUED (25 December 2026). The first version of this lint required a following
    // LETTER or underscore, on the reasoning that `done# comment` is ordinary shell. It is not: `done`
    // must be followed by whitespace or a word terminator, and `done#` makes bash look for a command
    // called `done#`. The shipped publisher carried exactly that line - `done# The HTML entry is a
    // template...` - printed "line 203: done#: command not found" into the publish log and walked on,
    // and this lint reported 4 shapes holding over it. A test built to catch a defect that cannot see
    // the defect is the same failure as a check that never runs.
    // The rule is now the shell's own: a keyword ends at whitespace, at end of line, or at one of the
    // characters that terminate a word in shell grammar - ; & | ( ) < > . Anything else, a letter, a
    // digit, # or a comma, runs it into a different word and is refused.
    const kw = ['esac', 'done', 'else', 'then', 'fi', 'do', '}']
      .sort((a, b) => b.length - a.length)
      .find((k) => w.startsWith(k));
    if (!kw || w.length === kw.length) return false;
    // `}` is the one keyword that legitimately appears inside the embedded Python these publishers
    // carry, where `}, open(path, "w"), indent=1)` starts a line and is not shell at all. So `}` keeps
    // the narrower test - a letter, digit or # after it - and the shell keywords get the full rule.
    if (kw === '}') return /[A-Za-z0-9_#]/.test(w[1]);
    return !/[;&|()<>]/.test(w[kw.length]);
  });
if (glued.length) {
  fail(`publish-cfroot.sh has a shell keyword run into the next word at line(s) ${glued.map((g) => g.n).join(', ')}: ${glued[0].line.slice(0, 60)}`);
}

// 5. THE LOCK FILE IS REMOVED BY THE RUN THAT HOLDS IT (1 January 2027).
// deploy-publish.sh opens /tmp/nursegulf-publish.lock and holds a flock on it, and every floor reads a
// file younger than 1800s as a LIVE publish and waits up to 900s for it. A trap that removes the file is
// therefore only worth anything if it is the trap the shell actually runs: _publish_cleanup was set on
// EXIT early and then REPLACED by a later `trap ... EXIT`, so a clean publish exited 0 and left both lock
// files behind. This asserts the LAST EXIT trap still calls the cleanup, and that publish-cfroot.sh has a
// trap that unlinks its own lock.
const dp = read('deploy-publish.sh');
const exitTraps = shellOnly(dp).split('\n').filter((l) => /^\s*trap\s/.test(l) && /\bEXIT\b/.test(l));
if (!exitTraps.length) {
  fail('deploy-publish.sh sets no EXIT trap, so nothing removes its lock file');
} else if (!/_publish_cleanup/.test(exitTraps[exitTraps.length - 1])) {
  fail('deploy-publish.sh\'s LAST EXIT trap does not call _publish_cleanup, so a later trap has replaced the one that unlinks /tmp/nursegulf-publish.lock');
}
if (!/rm -f "\$LOCK"/.test(cf)) {
  fail('publish-cfroot.sh never removes its own lock file; a 0-byte /tmp/publish-cfroot.lock outlives the run and every floor reads it as a live publish');
}
// THE EXIT TRAP IS THE ONE THAT MATTERS, and asking for "any trap" was the first version of this check -
// it passed on a file whose TERM and INT traps still called the cleanup while a clean exit ran none,
// which is the defect itself. A publish that finishes normally is the common case, so the shape is the
// LAST EXIT trap, exactly as for deploy-publish.sh above.
const cfExitTraps = shellOnly(cf).split('\n').filter((l) => /^\s*trap\s/.test(l) && /\bEXIT\b/.test(l));
if (!cfExitTraps.length) {
  fail('publish-cfroot.sh sets no EXIT trap, so a clean run leaves /tmp/publish-cfroot.lock behind');
} else if (!/_cfroot_cleanup/.test(cfExitTraps[cfExitTraps.length - 1])) {
  fail('publish-cfroot.sh\'s LAST EXIT trap does not call _cfroot_cleanup, so a clean run leaves /tmp/publish-cfroot.lock behind');
}

console.log(bad
  ? `publisher-shapes: ${bad} shape(s) broken`
  : `publisher-shapes: 5 shape(s) hold - directory rows carried whole, source paths resolved on the source side, the sync set derived from the manifest (${syncRows.length} rows, deploy/ among them), and the lock file removed by the run that holds it`);
process.exit(bad ? 1 : 0);
