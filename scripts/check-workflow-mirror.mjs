#!/usr/bin/env node
/* Fails when a workflow file that exists on both branches has drifted between them, and when a
 * workflow exists on only one branch and nothing says so.
 *
 * Why this exists: on 15 December two guards were added to main's .github/workflows/smoke.yml and
 * neither ever ran, because a push event runs the PUSHED ref's workflow file while a schedule event
 * runs the default branch's. main's copy had no build step; source's had one. Both files were real,
 * both looked canonical, and the guard went into the one that never executes.
 *
 * scripts/mirror-copies.json cannot catch this: it compares copies inside one tree against a
 * recorded sha and deliberately never reads another branch. This reads exactly one other ref - the
 * one CI already fetches for the jobs guard - and compares the workflow files.
 *
 * 22 DECEMBER, THE BLIND SPOT THIS NOW CLOSES. It enumerated `git ls-tree HEAD:.github/workflows`
 * and skipped any name the other ref did not carry, so it reported the size of the INTERSECTION as
 * if it were the size of the set. Measured that day: main had 10 workflow files, source had 7, six
 * existed on both, four were main-only and one was source-only - and the gate printed "6 workflow
 * file(s) identical" and exited 0 with five files out of step. A main-only file was never in HEAD's
 * list (smoke.yml triggers only on push to source, so HEAD is always source), and a source-only file
 * hit the `continue`. Both blind spots lived in the same run and neither was visible from the gate's
 * own output.
 *
 * So it now enumerates the UNION, prints the arithmetic, and treats a one-sided workflow as a NAMED
 * state rather than a skip or a failure: a file that exists on one branch only is legitimate - a
 * schedule event runs the default branch, and a workflow that builds the Vite source tree has nothing
 * to do on main - but it must be declared, because the declaration is what makes it named rather
 * than skipped. The declaration lives in scripts/mirror-copies.json under workflow_only_on, the same
 * file the gate's failure text already sends people to:
 *
 *   "workflow_only_on": {
 *     ".github/workflows/floors.yml": {
 *       "branch": "main",
 *       "why": "a schedule event runs the default branch, and the floor dispatches by workflow_dispatch"
 *     }
 *   }
 *
 * An undeclared one-sided workflow fails, and so does one whose declaration names the branch it is
 * missing from.
 *
 *   node scripts/check-workflow-mirror.mjs            # compares HEAD with FETCH_HEAD
 *   node scripts/check-workflow-mirror.mjs <ref>      # compares HEAD with <ref>
 *
 * When the other ref is not fetched the check says so and passes: a missing fetch is a fact about the
 * runner, not a divergence, and failing on it would make every local build red.
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';

const OTHER = process.argv[2] || 'FETCH_HEAD';
const DIR = '.github/workflows';
const PIN_FILE = 'scripts/mirror-copies.json';

const run = (cmd) => execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
const tip = (rev) => { try { return run(`git rev-parse ${rev}`).trim(); } catch { return null; } };

let other;
try { other = run(`git rev-parse --verify ${OTHER}`).trim(); } catch {
  console.log(`workflow mirror: ${OTHER} is not fetched in this tree - nothing compared`);
  process.exit(0);
}

const list = (rev) => {
  try {
    return run(`git ls-tree --name-only ${rev}:${DIR}`).split('\n').map((s) => s.trim()).filter(Boolean);
  } catch { return null; }
};
const ours = list('HEAD');
const theirs = list(other);
if (!ours || !theirs) {
  console.error(`workflow mirror: FAIL could not list ${DIR} on ${!ours ? 'HEAD' : OTHER}`);
  process.exit(1);
}

// WHICH BRANCH EACH SIDE IS, when the tips are readable. A declaration names a branch, and a gate
// that cannot tell which side it is looking at cannot check one.
const sideOf = (rev) => {
  const t = tip(rev);
  for (const b of ['main', 'source']) {
    const tb = tip(`origin/${b}`);
    if (t && tb && t === tb) return b;
  }
  return null;
};
const headSide = sideOf('HEAD');
const otherSide = sideOf(other);

let declarations = {};
let declarationProblem = null;
try {
  const doc = JSON.parse(fs.readFileSync(PIN_FILE, 'utf8'));
  declarations = doc.workflow_only_on || {};
} catch (e) {
  declarationProblem = `${PIN_FILE} could not be read (${e.message})`;
}

const common = [];
const oneSided = [];
for (const name of [...new Set([...ours, ...theirs])].sort()) {
  const path = `${DIR}/${name}`;
  const inOurs = ours.includes(name);
  const inTheirs = theirs.includes(name);
  if (inOurs && inTheirs) common.push(path);
  else oneSided.push([path, inOurs ? 'HEAD' : 'OTHER']);
}

let bad = 0;
let compared = 0;
for (const path of common) {
  const a = run(`git show HEAD:${path}`);
  const b = run(`git show ${other}:${path}`);
  compared += 1;
  if (a === b) { console.log(`workflow mirror: ok ${path}`); continue; }
  bad += 1;
  console.log(`workflow mirror: FAIL ${path} differs between HEAD and ${OTHER} (${other.slice(0, 10)})`);
  console.log(`  ours ${a.length} bytes, theirs ${b.length} bytes`);
}

let declaredHead = 0;
let declaredOther = 0;
for (const [path, side] of oneSided) {
  const where = side === 'HEAD' ? (headSide || 'HEAD') : (otherSide || OTHER);
  const d = declarations[path];
  if (!d || !d.branch) {
    bad += 1;
    console.log(`workflow mirror: FAIL ${path} exists only on ${where}, and nothing declares that it`
      + ` should. A workflow on one branch is a guard that runs from one ref and not the other;`
      + ` declare it in ${PIN_FILE} under workflow_only_on with the branch it belongs to and why, or`
      + ` make the two copies identical.${declarationProblem ? ' (' + declarationProblem + ')' : ''}`);
    continue;
  }
  const expected = d.branch === headSide ? 'HEAD' : (d.branch === otherSide ? 'OTHER' : null);
  if (expected && expected !== side) {
    bad += 1;
    console.log(`workflow mirror: FAIL ${path} is declared only on ${d.branch}, but it is missing`
      + ` from ${d.branch} and present on the other side. Fix the declaration or the branches.`);
    continue;
  }
  const note = expected ? '' : ` (side not verifiable here: HEAD is ${headSide || 'not a branch tip'},`
    + ` ${OTHER} is ${otherSide || 'not a branch tip'})`;
  console.log(`workflow mirror: declared ${path} only on ${d.branch} - ${d.why}${note}`);
  if (side === 'HEAD') declaredHead += 1; else declaredOther += 1;
}

console.log(`workflow mirror: ${ours.length} on ${headSide || 'HEAD'}, ${theirs.length} on`
  + ` ${otherSide || OTHER}, ${common.length} common, ${declaredHead} declared only on`
  + ` ${headSide || 'HEAD'}, ${declaredOther} declared only on ${otherSide || OTHER}`);
if (bad) {
  console.error(`workflow mirror: FAIL ${bad} finding(s). A push event runs the pushed ref's copy and`
    + ` a schedule event runs the default branch's, so a guard added to one of them does not run from`
    + ` the other. Make them identical in the same commit, or declare the one-sided file in`
    + ` ${PIN_FILE} under workflow_only_on with its branch and its reason.`);
  process.exit(1);
}
console.log(`workflow mirror: ${compared} workflow file(s) identical on both branches,`
  + ` ${declaredHead + declaredOther} declared one-sided, nothing unexplained`);
