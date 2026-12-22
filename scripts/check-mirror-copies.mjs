#!/usr/bin/env node
// One file in more than one place, with nothing checking the copies agree, is how a served mirror
// falls behind the code that runs it. The held_out_count revert on 12 December, the gate set that
// missed a newly added gate, and the scholarship date parser on 13 December were the same shape.
//
// This gate is blunt on purpose. It does not decide which copy is right. Every copy named in
// scripts/mirror-copies.json that exists in this tree must equal the recorded sha256, which is the
// hash the copies last agreed on. When one differs the gate names every copy and its hash, and
// refuses.
//
// 20 DECEMBER, main's ruling: for a pair whose authoritative side is MAIN, the tree check alone is
// a gate watching the wrong file. feeds-refresh.yml checks out ref: main and runs those files from
// that checkout, so main's copy is the one that executes - and the tree this gate runs in is source.
// The events sweep was the live example: source carried a line main did not, the pin recorded
// source's bytes, and the gate was green while the running copy was something else entirely. So for
// those pairs the recorded hash is now compared against origin/main's blob as well, and a gate that
// cannot read origin/main FAILS and says so rather than falling back to this tree and passing. The
// pin records the side that runs, and the gate reads that side.
//
//
// THE PROCEDURE, because the friction is the edit forgetting the pin, not the pin being wrong: a
// change to a watched file carries its pin update in the same commit. And when a run goes red on a
// pin, the first question is "did I edit a watched file", not "is the pin stale" - twice on 20
// December the answer was yes and the copies were identical precisely because the edit had been
// applied everywhere, which is the one shape a pairwise comparison cannot see.
// It used to refuse to read the other branch, on the grounds that a remote-tracking ref can be hours
// stale and a comparison against a stale blob is worse than none. That is still true, so the read is
// refreshed first (a shallow fetch of main) and a fetch that fails is a failure, not a silent pass.
//
// Usage: node scripts/check-mirror-copies.mjs [--self-test] [--tree-only]
//   --tree-only  the pre-change rule: this tree only, no main check. Kept because the self-test
//                shows it passing the case this change exists to catch.
//   --self-test  prove the four cases below, in this order, and exit non-zero if any disagrees.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const MANIFEST = 'scripts/mirror-copies.json';
const PIN_FILE = MANIFEST;

/** origin/main's bytes for one path: {buf}, or {absent:true}, or {error}. Never a guess. */
function gitMainReader(p) {
  const git = (args) => execFileSync('git', args, { maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  let ref = 'origin/main';
  try {
    git(['rev-parse', '--verify', '--quiet', ref]);
  } catch {
    // CI checks out one branch: main's ref may simply not exist yet. Fetch it before deciding.
    try {
      git(['fetch', '--no-tags', '--depth=1', 'origin', 'main']);
      ref = 'FETCH_HEAD';
    } catch (e) {
      return { error: `origin/main is not in this checkout and fetching it failed: ${String(e.message).split('\n')[0]}` };
    }
  }
  try {
    return { buf: git(['show', `${ref}:${p}`]) };
  } catch (e) {
    const msg = String(e.message);
    if (/does not exist|exists on disk, but not in|Path .* does not exist/i.test(msg)) return { absent: true };
    return { error: `could not read ${ref}:${p}: ${msg.split('\n')[0]}` };
  }
}

/**
 * THE SET IS DERIVED FROM WHAT THE WORKFLOWS EXECUTE, not from a list somebody remembers to update.
 * Every script a workflow that checks out `ref: main` runs, that also exists on main, must be named in
 * this file: the workflow runs main's copy from main's checkout and never carries scripts back, so a
 * divergence between the two copies is invisible to every other gate. scripts/courses_refresh.py ran
 * on main for weeks without the owner's English-only rule that way, and the first symptom was a patch
 * that would not apply. Returns {paths} or {error} - an unreadable main is an error, never an empty set.
 */
function deriveMainExecuted({ root = '.', mainReader }) {
  const dir = path.join(root, '.github/workflows');
  if (!fs.existsSync(dir)) return { error: 'this tree has no .github/workflows, so the derived set cannot be read' };
  const found = new Set();
  for (const f of fs.readdirSync(dir)) {
    if (!/\.ya?ml$/.test(f)) continue;
    const txt = fs.readFileSync(path.join(dir, f), 'utf8');
    if (!/ref:\s*main\b/.test(txt)) continue;
    for (const m of txt.matchAll(/(?:python3?|bash|node)\s+([A-Za-z0-9_./-]+\.(?:py|sh|mjs))/g)) {
      const rel = m[1];
      if (rel.startsWith('/')) continue;                       // a scratch path in the runner, not a repo file
      if (!fs.existsSync(path.join(root, rel))) continue;      // not in this tree, so nothing to pin
      const onMain = mainReader(rel);
      if (onMain.error) return { error: `cannot read main:${rel} to decide whether it must be pinned: ${onMain.error}` };
      if (onMain.absent) continue;                             // cannot drift as a pair
      found.add(rel);
    }
  }
  return { paths: [...found].sort() };
}

/** A directory standing in for main, used by the self-test so the cases do not need a repository. */
const dirMainReader = (dir) => (p) => {
  const f = path.join(dir, p);
  if (!fs.existsSync(f)) return { absent: true };
  return { buf: fs.readFileSync(f) };
};

/**
 * Run the check. Returns {bad, lines}. `mainReader` returns {buf} | {absent} | {error} for a path.
 * `useMainCheck` false is the pre-change rule.
 */
export function run({ manifest = MANIFEST, root = '.', mainReader = gitMainReader, useMainCheck = true, label = MANIFEST }) {
  const lines = [];
  const say = (s) => lines.push(s);
  let bad = 0;
  let pairs;
  try {
    pairs = JSON.parse(fs.readFileSync(path.join(root, manifest), 'utf8')).pairs || [];
  } catch (e) {
    return { bad: 1, lines: [`mirror-copies: FAIL cannot read ${label}: ${e.message}`] };
  }

  for (const pair of pairs) {
    const name = pair.name || (pair.paths || []).join(' = ');
    const paths = pair.paths || [];
    if (pair.intentional) {
      const here = paths.filter((p) => fs.existsSync(path.join(root, p)));
      say(`mirror-copies: intentional ${name}: ${here.length} copy/copies here are MEANT to differ - ${pair.why || 'no reason recorded'}`);
      continue;
    }
    if (!paths.length || !pair.sha256) {
      say(`mirror-copies: FAIL ${label} entry is incomplete: ${JSON.stringify(pair)}`);
      bad++;
      continue;
    }
    const present = paths.filter((p) => fs.existsSync(path.join(root, p)));
    if (!present.length) {
      say(`mirror-copies: FAIL ${name}: none of its copies is in this tree (${paths.join(', ')})`);
      bad++;
      continue;
    }
    const rows = present.map((p) => ({ path: p, sha: sha(fs.readFileSync(path.join(root, p))) }));
    const wrong = rows.filter((r) => r.sha !== pair.sha256);

    /* THE COPY THAT RUNS. For a main-authoritative pair, main's bytes are the thing being promised,
       so they are read and compared even when this tree agrees with the pin. */
    let mainRows = [];
    let mainError = null;
    if (useMainCheck && pair.authoritative === 'main') {
      for (const p of paths) {
        const got = mainReader(p);
        if (got.error) { mainError = got.error; break; }
        if (got.absent) continue;
        mainRows.push({ path: p, sha: sha(got.buf) });
      }
      if (!mainError && !mainRows.length) mainError = `main holds none of the paths this pair names (${paths.join(', ')})`;
    }
    const mainWrong = mainRows.filter((r) => r.sha !== pair.sha256);

    if (mainError) {
      say(`mirror-copies: FAIL ${name}: cannot read the copy that runs, so this pair is unchecked`);
      say(`  ${mainError}`);
      say('  main is authoritative for this file; the gate fails rather than falling back to this tree and passing.');
      bad++;
      continue;
    }
    if (!wrong.length && !mainWrong.length) {
      const mainNote = mainRows.length ? `, main ${mainRows.map((r) => r.sha.slice(0, 12)).join('/')}` : '';
      say(`mirror-copies: ok ${name} (${rows.length} copy/copies at ${pair.sha256.slice(0, 12)}${mainNote})`);
      continue;
    }

    if (wrong.length) {
      say(`mirror-copies: FAIL ${name}: the copies of one file disagree`);
      for (const r of rows) {
        const mark = r.sha === pair.sha256 ? 'matches' : 'DIFFERS';
        say(`  ${mark.padEnd(8)} ${r.path.padEnd(38)} sha256 ${r.sha}`);
      }
      say(`  recorded ${''.padEnd(38)} sha256 ${pair.sha256}   (the hash every copy last agreed on)`);
      // NAME THE FILE TO EDIT. On 20 December this gate went red for forty minutes on a pair of identical
      // files because the pin had not been updated with the change, and the message named the hash to
      // write but not where to write it. The pin is a hand-kept record on purpose - a check that takes its
      // expectation from the thing it checks verifies nothing - so the message owes the next person the
      // path and the line.
      say(`  fix ${PIN_FILE} (entry "${name}"): set its sha256 to the copy that should win, then re-run`);
    }
    if (mainWrong.length) {
      say(`mirror-copies: FAIL ${name}: main's copy is not the bytes the pin records, and main is the side that runs`);
      for (const r of mainWrong) {
        say(`  DIFFERS  main:${r.path.padEnd(33)} sha256 ${r.sha}`);
      }
      say(`  recorded ${''.padEnd(38)} sha256 ${pair.sha256}   (the hash every copy last agreed on)`);
      // NAME THE FILE TO EDIT. On 20 December this gate went red for forty minutes on a pair of identical
      // files because the pin had not been updated with the change, and the message named the hash to
      // write but not where to write it. The pin is a hand-kept record on purpose - a check that takes its
      // expectation from the thing it checks verifies nothing - so the message owes the next person the
      // path and the line.
      say(`  fix ${PIN_FILE} (entry "${name}"): set its sha256 to the copy that should win, then re-run`);
    }
    /* DIRECTION. From 15 December an entry says which side wins, because the repository now has both
       directions in it: smoke.yml and forms/build.py are authored on source and main respectively, and
       the two feeds workflows are authored on main and mirrored into source. A gate that only says
       "these disagree" leaves the next person to guess which copy to edit, and guessing is what cost
       the day. */
    if (pair.authoritative) {
      const side = pair.authoritative === 'main' ? 'main' : 'source';
      say(`  ${side} is authoritative for this file (${pair.authoritative_why || 'see ' + label}): take ${side}'s copy, put it in every other copy, and update the sha here in the same commit.`);
    } else {
      say(`  sync every copy and update ${label} in the same commit. This gate does not decide which copy is right.`);
    }
    bad++;
  }

  /* THE FILE THAT REFUSES DRIFT CANNOT PIN ITSELF. scripts/mirror-copies.json is not an entry inside
     itself - a pin inside the pinned file is circular, and would either always pass or always fail
     depending on which side it read. So the gate compares its own two copies by name. Until 22
     December the two branches' copies had drifted apart in five pins and two entry names, and the
     guard that refuses drift had been drifting; nothing could see it because no entry names it. */
  if (useMainCheck) {
    const mine = fs.readFileSync(path.join(root, manifest));
    const theirs = mainReader(manifest);
    if (theirs.error) {
      say(`mirror-copies: FAIL ${label} itself: cannot read main's copy, so the two branches' pin files are unchecked`);
      say(`  ${theirs.error}`);
      bad++;
    } else if (theirs.absent) {
      say(`mirror-copies: FAIL ${label} itself: main holds no copy, so the branches do not agree on what is pinned`);
      bad++;
    } else if (sha(theirs.buf) !== sha(mine)) {
      say(`mirror-copies: FAIL ${label} itself: the two branches' copies of the pin file differ`);
      say(`  this tree sha256 ${sha(mine)}`);
      say(`  main      sha256 ${sha(theirs.buf)}`);
      say('  a file cannot pin itself, so this comparison is made by the gate; make the two copies identical.');
      bad++;
    } else {
      say(`mirror-copies: ok ${label} itself (identical on both branches at ${sha(mine).slice(0, 12)}; compared by the gate because a file cannot pin itself)`);
    }
  }

  /* THE DERIVED SET. A pin a person has to remember to write is the same defect as an ownership row a
     person has to remember to write, and that one was solved by deriving it. This fails when a script
     a main-checking-out workflow executes, and that exists on both branches, has no entry here. */
  if (useMainCheck) {
    const pinned = new Set(pairs.flatMap((e) => e.paths || []));
    const derived = deriveMainExecuted({ root, mainReader });
    if (derived.error) {
      say(`mirror-copies: FAIL the derived set could not be read, so nothing is known about what must be pinned`);
      say(`  ${derived.error}`);
      bad++;
    } else {
      const missing = derived.paths.filter((p) => !pinned.has(p));
      if (missing.length) {
        say(`mirror-copies: FAIL ${missing.length} script(s) a main-checking-out workflow executes have no entry here`);
        for (const p of missing) say(`  MISSING  ${p}`);
        say(`  add an entry to ${PIN_FILE} for each, authoritative main, pinned to the bytes both branches carry.`);
        bad++;
      } else {
        say(`mirror-copies: ok every script a main-checking-out workflow executes and that exists on both branches is named here (${derived.paths.length} path(s) derived from the workflows)`);
      }
    }
  }

  if (!bad) {
    /* WHICH TREE THE PINS DESCRIBE, said out loud so a green is never read as covering the other one.
       package.json is source's build definition and main's served leftover, and scripts/site.mjs is
       edited on source: those copies differ per branch by design, so the pins describe the tree that
       BUILDS, and main is read only for the pairs that name it as authoritative. */
    say(`mirror-copies: ${pairs.length} pair(s) agree; the pins describe the tree that BUILDS, and main was read only for pairs marked authoritative main`);
  }
  return { bad, lines };
}

/* ---------------------------------------------------------------------------------------------
   THE SELF-TEST, and the control comes first: the rule this change replaces is shown PASSING a
   change to main's copy alone. If the old rule already caught it, the change was not needed and
   this file says so instead of pretending.
   --------------------------------------------------------------------------------------------- */
function selfTest() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-copies-'));
  const mk = (name, files) => {
    const d = path.join(dir, name);
    fs.mkdirSync(d, { recursive: true });
    for (const [rel, body] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(d, rel)), { recursive: true });
      fs.writeFileSync(path.join(d, rel), body);
    }
    return d;
  };
  const A = 'the bytes both copies agreed on\n';
  const B = 'main changed alone\n';
  const tree = mk('tree', { 'scripts/watched.sh': A, 'scripts/mirror-copies.json': JSON.stringify({ pairs: [{ name: 'a watched file', paths: ['scripts/watched.sh'], sha256: sha(A), authoritative: 'main', authoritative_why: 'it runs there' }] }), '.github/workflows/w.yml': 'jobs:\n  j:\n    steps:\n      - run: echo hi\n' });
  const PIN = JSON.stringify({ pairs: [{ name: 'a watched file', paths: ['scripts/watched.sh'], sha256: sha(A), authoritative: 'main', authoritative_why: 'it runs there' }] });
  const mainGood = mk('main-good', { 'scripts/watched.sh': A, 'scripts/mirror-copies.json': PIN });
  const mainBad = mk('main-bad', { 'scripts/watched.sh': B, 'scripts/mirror-copies.json': PIN });
  const mainEmpty = mk('main-empty', {});
  const mainPinDiffers = mk('main-pin-differs', { 'scripts/watched.sh': A, 'scripts/mirror-copies.json': PIN + '\n' });
  const mainBroken = () => ({ error: 'origin/main is not in this checkout and fetching it failed: no such remote' });

  const out = [];
  let failures = 0;
  const check = (name, cond, detail) => {
    out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` ${detail}` : ''}`);
    if (!cond) failures++;
  };

  // 1. THE CONTROL. The pre-change rule sees only this tree, so a main-only change passes it.
  const old = run({ manifest: 'scripts/mirror-copies.json', root: tree, mainReader: dirMainReader(mainBad), useMainCheck: false });
  check('the old rule passes a change to main\'s copy alone (the change was needed)', old.bad === 0, old.bad === 0 ? '' : old.lines.join(' | '));

  // 2. The same fixture under the new rule must be refused, naming main's path.
  const now = run({ manifest: 'scripts/mirror-copies.json', root: tree, mainReader: dirMainReader(mainBad) });
  const named = now.lines.some((l) => l.includes("main's copy is not the bytes the pin records")) && now.lines.some((l) => l.includes('main:scripts/watched.sh'));
  check('a change to main\'s copy alone is refused and named', now.bad > 0 && named, now.bad > 0 ? '' : now.lines.join(' | '));

  // 3. An origin/main the gate cannot read is a failure, not a fallback to this tree.
  const blind = run({ manifest: 'scripts/mirror-copies.json', root: tree, mainReader: mainBroken });
  const says = blind.lines.some((l) => l.includes('cannot read the copy that runs')) && blind.lines.some((l) => l.includes('fails rather than falling back'));
  check('an unreadable origin/main fails rather than falling back', blind.bad > 0 && says, blind.bad > 0 ? '' : blind.lines.join(' | '));

  // 4. Copies that agree still pass, and say so.
  const fine = run({ manifest: 'scripts/mirror-copies.json', root: tree, mainReader: dirMainReader(mainGood) });
  check('copies that agree pass, and the line names main', fine.bad === 0 && fine.lines.some((l) => l.includes(`main ${sha(A).slice(0, 12)}`)), fine.bad === 0 ? '' : fine.lines.join(' | '));

  // 5. A pair with no main-authoritative flag is not read from main at all, so an unreachable main
  //    cannot fail a source-authoritative pair.
  const srcOnly = mk('tree-src', { 'scripts/watched.sh': A, 'scripts/mirror-copies.json': JSON.stringify({ pairs: [{ name: 'source-authored file', paths: ['scripts/watched.sh'], sha256: sha(A), authoritative: 'source' }] }), '.github/workflows/w.yml': 'jobs:\n  j:\n    steps:\n      - run: echo hi\n' });
  const srcPin = JSON.stringify({ pairs: [{ name: 'source-authored file', paths: ['scripts/watched.sh'], sha256: sha(A), authoritative: 'source' }] });
  const srcMain = mk('main-src', { 'scripts/mirror-copies.json': srcPin });
  const src = run({ manifest: 'scripts/mirror-copies.json', root: srcOnly, mainReader: dirMainReader(srcMain) });
  check('a source-authoritative pair does not need main', src.bad === 0, src.bad === 0 ? '' : src.lines.join(' | '));

  // 6. THE PIN FILE ITSELF: two branches whose copies differ must be refused by name, because no entry
  //    inside the file can cover the file. This is the case that went unseen until 22 December.
  const pinDiff = run({ manifest: 'scripts/mirror-copies.json', root: tree, mainReader: dirMainReader(mainPinDiffers) });
  const names = pinDiff.lines.some((l) => l.includes('copies of the pin file differ'));
  check('the two branches\' copies of the pin file are compared by the gate', pinDiff.bad > 0 && names, pinDiff.bad > 0 ? '' : pinDiff.lines.join(' | '));

  // 7. THE DERIVED SET: a workflow that checks out main and runs an unpinned script must be refused.
  const derTree = mk('tree-derived', {
    'scripts/watched.sh': A,
    'scripts/mirror-copies.json': JSON.stringify({ pairs: [] }),
    '.github/workflows/w.yml': 'jobs:\n  j:\n    steps:\n      - uses: actions/checkout@v7\n        with:\n          ref: main\n      - run: bash scripts/watched.sh\n',
  });
  const derMain = mk('main-derived', { 'scripts/watched.sh': A, 'scripts/mirror-copies.json': JSON.stringify({ pairs: [] }) });
  const der = run({ manifest: 'scripts/mirror-copies.json', root: derTree, mainReader: dirMainReader(derMain) });
  check('a main-executed script with no entry is refused by the derived set', der.bad > 0 && der.lines.some((l) => l.includes('MISSING  scripts/watched.sh')), der.bad > 0 ? '' : der.lines.join(' | '));

  fs.rmSync(dir, { recursive: true, force: true });
  for (const line of out) console.log(` ${line}`);
  console.log(`self-test: ${failures ? 'FAIL' : 'PASS'}`);
  return failures ? 1 : 0;
}

const selfTestAsked = process.argv.includes('--self-test');
const treeOnly = process.argv.includes('--tree-only');

if (selfTestAsked) {
  process.exit(selfTest());
} else {
  const { bad, lines } = run({ useMainCheck: !treeOnly });
  for (const line of lines) console.log(line);
  process.exit(bad ? 1 : 0);
}
