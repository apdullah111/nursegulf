#!/usr/bin/env node
// The answer key must not be published. This asserts that it is absent, everywhere.
//
// bank/batch-NN.json are the build's INPUT: each one carries, per item, correct_index,
// correct_indices, explanation_correct and explanations_wrong. On 14 December 2026 a publish shipped
// a dist produced before scripts/strip-bank-exports ran, rsynced it into the tree github.io serves,
// and the answer key was downloadable with no session and no auth for 46 minutes - 126 files,
// 4.5 MB, one request per batch. It was removed by hand twice and nearly restored twice, both times
// by a change that fixed one tree and left the same file in the other.
//
// That is why this is a check and not a rule in a document. A file whose ABSENCE is the safety
// property needs an assertion, because absence is what nothing notices: every other check on this
// site fails when something is wrong, and none of them can see a file that should not exist.
//
// usage:
//   node scripts/check-bank-batches-absent.mjs            # this tree, plus both hosts
//   node scripts/check-bank-batches-absent.mjs --offline  # this tree only (build, CI, publish)
//   node scripts/check-bank-batches-absent.mjs --root DIR
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const offline = args.includes('--offline');
const rootArg = args.indexOf('--root');
const root = rootArg >= 0 ? args[rootArg + 1] : process.cwd();

/* Overridable so the unreadable case can be tested: BANK_CHECK_HOSTS='[["dead","http://127.0.0.1:9"]]'
   must exit 2 rather than reporting the key absent from a host it never reached. */
const HOSTS = process.env.BANK_CHECK_HOSTS
  ? JSON.parse(process.env.BANK_CHECK_HOSTS)
  : [
    ['github.io', 'https://apdullah111.github.io/nursegulf'],
    ['pages.dev', 'https://nursegulf.pages.dev'],
  ];

/* Where a batch file can hide: the main tree carries bank/, the source tree and a built tree carry
   public/bank/ and dist/bank/. A directory is checked rather than a fixed list so a new location is
   covered the day someone adds one. */
const DIRS = ['bank', 'public/bank', 'dist/bank', 'dist/public/bank'];

const problems = [];

for (const dir of DIRS) {
  const full = path.join(root, dir);
  if (!fs.existsSync(full)) continue;
  for (const name of fs.readdirSync(full)) {
    if (/^batch-\d+\.json$/.test(name)) problems.push(`${path.join(dir, name)} is in this tree`);
  }
}

/* Anything under public/ or dist/ that ENUMERATES the batch files is the same leak announced: a crawler
   that reads the list fetches each one. The property this check asserts is not "someone remembered to
   strip the files" but "nothing a publish can carry offers them as a list". The build's input lives in
   bank-input/ at the repo root, outside both trees.

   JSON only, and only an enumeration: the emitted bundle carries `file: "batch-01.json"` on each
   batch's data as provenance, which names an input file a reader cannot fetch. That is reported as a
   note below rather than a failure, so the next reader knows the difference was looked at. */
function walk(dir, out = []) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}
const notes = [];
for (const tree of ['public', 'dist']) {
  for (const file of walk(path.join(root, tree))) {
    const rel = path.relative(root, file);
    if (!/\.json$/.test(file)) {
      let text = '';
      try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
      const hits = text.match(/batch-\d+\.json/g);
      if (hits) notes.push(`${rel} mentions ${new Set(hits).size} batch file name(s) as provenance`);
      continue;
    }
    let d;
    try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { continue; }
    const names = JSON.stringify(d).match(/batch-\d+\.json/g) || [];
    const distinct = new Set(names);
    const listsThem = (Array.isArray(d.files) && d.files.length) || distinct.size >= 3;
    if (listsThem) problems.push(`${rel} enumerates ${distinct.size || d.files.length} batch file(s)`);
  }
}

/* An index that names the files is the same leak announced: a crawler that reads it fetches them. */
for (const dir of ['bank', 'public/bank', 'dist/bank']) {
  const p = path.join(root, dir, 'index.json');
  if (!fs.existsSync(p)) continue;
  try {
    const d = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (Array.isArray(d.files) && d.files.length) {
      problems.push(`${path.join(dir, 'index.json')} lists ${d.files.length} batch file(s) under "files"`);
    }
  } catch { /* an unparseable index is another check's problem */ }
}

/* UNREACHABLE IS NOT ABSENT. main's ruling, 21 December 2026. The old comment here said unreachable is
   not the same as present - true, and it drew the wrong conclusion: it discarded the host and the
   closing line still said the key was absent from both. The subject of this check is a NEGATIVE, and
   nothing else in the system asserts it, so "I could not look" must never be reported as the negative.
   Only a 200 or a 404 is evidence about a host; anything else - a 5xx, a timeout, a DNS failure - leaves
   the check unable to answer, and it exits 2 naming the host it could not read. */
const unreadable = [];
if (!offline) {
  for (const [name, base] of HOSTS) {
    let ok = true;
    try {
      const r = await fetch(`${base}/bank/batch-01.json?cb=${Date.now()}`);
      if (r.status === 200) problems.push(`${name} serves /bank/batch-01.json (HTTP 200, ${(await r.text()).length} bytes)`);
      else if (r.status !== 404) { unreadable.push(`${name} /bank/batch-01.json answered HTTP ${r.status}`); ok = false; }
    } catch (e) {
      unreadable.push(`${name} /bank/batch-01.json could not be read: ${e.message}`);
      ok = false;
    }
    try {
      const r = await fetch(`${base}/bank/index.json?cb=${Date.now()}`);
      if (r.ok) {
        const d = await r.json();
        if (Array.isArray(d.files) && d.files.length) problems.push(`${name} serves a bank/index.json listing ${d.files.length} batch file(s)`);
      } else if (r.status !== 404) {
        unreadable.push(`${name} /bank/index.json answered HTTP ${r.status}`);
        ok = false;
      }
    } catch (e) {
      unreadable.push(`${name} /bank/index.json could not be read: ${e.message}`);
      ok = false;
    }
    if (!ok) unreadable.push(`${name}: this host was not checked, so the key is NOT proved absent from it`);
  }
}

if (problems.length) {
  console.error('bank-batches: the answer key is present where it must not be.');
  for (const p of problems) console.error(`  - ${p}`);
  console.error('');
  console.error('These files are the build input, not published data: each carries correct_index,');
  console.error('correct_indices, explanation_correct and explanations_wrong for its items, so anyone who');
  console.error('downloads one has the answers. This is not a tidiness rule.');
  console.error('Fix: the build reads them from bank-input/ at the repo root, which no publish carries.');
  console.error('Delete them from the tree and from any dist being shipped, keep the index and every other');
  console.error('public/ or dist/ file free of a "files" list that names them, and make sure');
  console.error('scripts/strip-bank-exports.mjs ran on the build being published.');
  process.exit(1);
}

if (unreadable.length) {
  console.error('bank-batches: COULD NOT CHECK - a host could not be read, so this check cannot say the');
  console.error('answer key is absent from it. That is not the same as absent, and it is not a pass.');
  for (const u of unreadable) console.error(`  - ${u}`);
  console.error('');
  console.error('Exit 2: the check could not answer. Re-run when the hosts answer; the key is not proved');
  console.error('absent from a host until one of these reads succeeds.');
  process.exit(2);
}

console.log(`bank-batches: absent from ${root}${offline ? '' : ' and from both hosts'}`);
for (const n of notes) console.log(`  note: ${n} (provenance, not an enumeration; nothing there is served)`);
