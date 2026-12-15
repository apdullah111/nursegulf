#!/usr/bin/env node
/* Fails when a workflow file that exists on both branches has drifted between them.
 *
 * Why this exists: on 15 December two guards were added to main's .github/workflows/smoke.yml and
 * neither ever ran, because a push event runs the PUSHED ref's workflow file while a schedule event
 * runs the default branch's. main's copy had no build step; source's had one. Both files were real,
 * both looked canonical, and the guard went into the one that never executes.
 *
 * scripts/mirror-copies.json cannot catch this: it compares copies inside one tree against a
 * recorded sha and deliberately never reads another branch. This reads exactly one other ref - the
 * one CI already fetches for the jobs guard - and compares the workflow files that exist on both.
 *
 *   node scripts/check-workflow-mirror.mjs            # compares HEAD with FETCH_HEAD
 *   node scripts/check-workflow-mirror.mjs <ref>      # compares HEAD with <ref>
 *
 * When the other ref is not fetched the check says so and passes: a missing fetch is a fact about the
 * runner, not a divergence, and failing on it would make every local build red.
 */
import { execSync } from 'node:child_process';

const OTHER = process.argv[2] || 'FETCH_HEAD';
const DIR = '.github/workflows';

const run = (cmd) => execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString();

let other;
try { other = run(`git rev-parse --verify ${OTHER}`).trim(); } catch {
  console.log(`workflow mirror: ${OTHER} is not fetched in this tree - nothing compared`);
  process.exit(0);
}

const names = run(`git ls-tree --name-only HEAD:${DIR}`).split('\n').map((s) => s.trim()).filter(Boolean);
let bad = 0;
let compared = 0;
for (const name of names) {
  const path = `${DIR}/${name}`;
  let theirs;
  try { theirs = run(`git show ${other}:${path}`); } catch { continue; }
  const ours = run(`git show HEAD:${path}`);
  compared += 1;
  if (ours === theirs) { console.log(`workflow mirror: ok ${path}`); continue; }
  bad += 1;
  console.log(`workflow mirror: FAIL ${path} differs between HEAD and ${OTHER} (${other.slice(0, 10)})`);
  console.log(`  ours ${ours.length} bytes, theirs ${theirs.length} bytes`);
}
if (!compared) console.log(`workflow mirror: no workflow file exists on both HEAD and ${OTHER}`);
if (bad) {
  console.error(`workflow mirror: FAIL ${bad} workflow file(s) differ. A push event runs the pushed ref's copy and a schedule event runs the default branch's, so a guard added to one of them does not run from the other. Make them identical in the same commit, or say in scripts/mirror-copies.json which tree is the original and why.`);
  process.exit(1);
}
console.log(`workflow mirror: ${compared} workflow file(s) identical on HEAD and ${OTHER}`);
