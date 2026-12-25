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

const dir = (() => {
  const i = process.argv.indexOf('--dir');
  return i > 0 ? process.argv[i + 1] : 'deploy/publishers';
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
const co = fs.readFileSync('scripts/check-ownership.mjs', 'utf8');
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
const own = fs.readFileSync('deploy/ownership.txt', 'utf8');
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

console.log(bad
  ? `publisher-shapes: ${bad} shape(s) broken`
  : `publisher-shapes: 4 shape(s) hold - directory rows carried whole, source paths resolved on the source side, the sync set derived from the manifest (${syncRows.length} rows, deploy/ among them)`);
process.exit(bad ? 1 : 0);
