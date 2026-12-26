#!/usr/bin/env node
// THE BANK IS BUILT FROM ITS INPUTS, SO THE BRANCH THAT BUILDS IT MUST CARRY THEM.
//
// 21 December: batch 140 landed on source and on github.io, and cf-root never received
// bank-input/batch-140.json. cf-root's build then regenerated the bank from the inputs it had, so
// pages.dev served 3,362 items while github.io served 3,368 - the six new items existed only in the
// generated file, and the host that rebuilds from inputs could not see them.
//
// The publisher's own carry check did not catch it, and could not: it verifies the commit it just
// made, so a file the publish intended to change but never staged is invisible to it. This check
// asks the other question - does the branch the build will read hold every input this tree builds
// from - and it asks it of the bytes, not of a path list.
//
// usage: node scripts/check-cfroot-bank-inputs.mjs --tree /downloads/pub --ref origin/cf-root
//        exit 0 every input present and identical, 1 a missing or different input, 2 usage
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { copyIdentity, describeCopy } from './copy-id.mjs';
import path from 'node:path';

const args = process.argv.slice(2);
const get = (flag) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : null; };
const tree = get('--tree');
const ref = get('--ref');
if (!tree || !ref) { console.error('usage: check-cfroot-bank-inputs.mjs --tree <tree> --ref <ref>'); process.exit(2); }

// The tree being compared is named by its own HEAD (scripts/copy-id.mjs, 25 December 2026), so a copy
// left behind by an earlier run cannot pass for this one.
const copy = copyIdentity(tree);
if (!copy.ok) {
  console.error(`check-cfroot-bank-inputs: NOT-RUN ${copy.error}; nothing was compared`);
  process.exit(2);
}
const dir = path.join(tree, 'bank-input');
if (!fs.existsSync(dir)) { console.error(`check-cfroot-bank-inputs: no ${dir} to compare`); process.exit(2); }

const walk = (d, base = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
  const rel = base ? `${base}/${e.name}` : e.name;
  return e.isDirectory() ? walk(path.join(d, e.name), rel) : [rel];
});

const files = walk(dir).filter((f) => f.endsWith('.json')).sort();
const missing = [];
const different = [];
for (const rel of files) {
  const local = fs.readFileSync(path.join(dir, rel));
  let remote;
  try {
    remote = execFileSync('git', ['-C', tree, 'show', `${ref}:bank-input/${rel}`], { maxBuffer: 1 << 28 });
  } catch {
    missing.push(rel);
    continue;
  }
  if (Buffer.compare(local, remote) !== 0) different.push(rel);
}

const show = (xs, n = 8) => xs.slice(0, n).join(', ') + (xs.length > n ? `, ... (${xs.length} total)` : '');
if (missing.length) console.error(`check-cfroot-bank-inputs: ${missing.length} input(s) this tree builds from are ABSENT on ${ref}: ${show(missing)}`);
if (different.length) console.error(`check-cfroot-bank-inputs: ${different.length} input(s) differ between this tree and ${ref}: ${show(different)}`);
if (missing.length || different.length) {
  console.error('  The bank on that branch was built from fewer or older inputs than this tree, so the two hosts would serve different counts.');
  process.exit(1);
}
console.log(`check-cfroot-bank-inputs: ${files.length} bank input(s) present and identical on ${ref} (${describeCopy(copy)})`);
