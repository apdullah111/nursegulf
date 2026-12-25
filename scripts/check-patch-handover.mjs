#!/usr/bin/env node
/* Handover gate: the last thing run before a patch leaves the lane.
 *
 * A patch can add a batch file and leave public/bank/index.json behind. Nothing in the patch looks
 * wrong and the batch itself is fine, but the tree then declares one total while walking another,
 * and the build guard stops a publish an hour later on somebody else's side. This checks the patch
 * in a clean clone first:
 *
 *   1. the patch touches public/bank/index.json at all,
 *   2. it applies cleanly to the clone it is checked against,
 *   3. after applying, the repo's own counter regenerates the index to exactly the bytes the patch
 *      committed - item total, case total and per-section counts all agree with the tree,
 *   4. the walked totals are printed, so the sender sees the numbers the lane will see.
 *
 * usage: check-patch-handover.mjs --patch FILE [--dir CLONE]
 * The clone must be of the branch the patch targets, with bank-input/ and public/bank/ present.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const argv = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const patch = opt('--patch');
const dir = path.resolve(opt('--dir') || '.');
if (!patch) { console.error('usage: check-patch-handover.mjs --patch FILE [--dir CLONE]'); process.exit(2); }

const fails = [];
const declared = { summary: {}, totals: {} };
let walked = 0;
let cases = 0;
const text = fs.readFileSync(patch, 'utf8');
const run = (cmd, args) => execFileSync(cmd, args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

function report() {
  console.log(`patch:    ${patch}`);
  console.log(`declared: ${declared.summary.items} items, ${declared.summary.cases} cases (gulf ${declared.totals.gulf}, nclex ${declared.totals.nclex})`);
  console.log(`walked:   ${walked} items, ${cases} cases`);
  if (fails.length) { console.log('handover check FAILED:'); for (const f of fails) console.log('  - ' + f); process.exit(1); }
  console.log('handover check ok');
  process.exit(0);
}

/* 1. the index is in the patch */
if (!/^diff --git a\/public\/bank\/index\.json b\/public\/bank\/index\.json$/m.test(text)) {
  fails.push('the patch does not touch public/bank/index.json');
  report();
}

/* 2. it applies */
try { run('git', ['apply', '--check', patch]); } catch (e) { fails.push('git apply --check failed: ' + String(e.stderr || e).trim().split('\n')[0]); report(); }
try { run('git', ['apply', patch]); } catch (e) { fails.push('git apply failed: ' + String(e.stderr || e).trim().split('\n')[0]); report(); }

/* 3. the repo's own counter must reproduce the committed index byte for byte */
const idx = path.join(dir, 'public/bank/index.json');
const before = sha(idx);
try {
  run('node', ['scripts/bank-bundle.mjs']);
  run('node', ['scripts/bank-counts.mjs']);
} catch (e) {
  fails.push('the bank build failed in the patched tree: ' + String(e.stderr || e).trim().split('\n')[0]);
}
if (sha(idx) !== before) fails.push('regenerating the counts changes public/bank/index.json, so the committed total does not describe the tree');

/* 4. walk the inputs independently of the file under test */
Object.assign(declared, JSON.parse(fs.readFileSync(idx, 'utf8')));
const bankInput = fs.existsSync(path.join(dir, 'bank-input')) ? 'bank-input' : 'public/bank';
const ids = new Set();
const caseIds = new Set();
for (const f of fs.readdirSync(path.join(dir, bankInput)).filter((n) => /^batch-.*\.json$/.test(n))) {
  const b = JSON.parse(fs.readFileSync(path.join(dir, bankInput, f), 'utf8'));
  for (const v of Object.values(b)) if (Array.isArray(v)) for (const it of v) {
    if (!it || !it.id) continue;
    ids.add(it.id);
    if (it.case_id) caseIds.add(it.case_id);
  }
}
walked = ids.size;
cases = caseIds.size;
if (declared.summary?.items !== walked) fails.push(`index.json declares ${declared.summary?.items} items but the tree walks ${walked}`);
if (declared.summary?.cases !== cases) fails.push(`index.json declares ${declared.summary?.cases} cases but the tree carries ${cases}`);
report();
