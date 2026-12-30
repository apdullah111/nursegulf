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

/**
 * WHICH MAIN THIS GATE READ, AND WHEN (28 December 2026).
 *
 * Until today main was refreshed only when origin/main was MISSING from the checkout. A clone that had
 * fetched one branch and not the other therefore compared this tree's pins against a stale main and
 * refused with a real-looking "main's copy is not the bytes the pin records" - twice in one day on the
 * deploy lane, each time costing a refused push and a re-fetch. A comparison whose two sides were read
 * at different times is the defect this repository keeps paying for, and the fix belongs in the
 * instrument rather than in the habit of the person running it.
 *
 * So the read is refreshed on every run, the ref that was actually read is recorded with the commit it
 * resolved to and that commit's date, and the summary prints all of it. A refresh that fails is not
 * silence: it is a WARN naming the reason and the ref it fell back to.
 */
let MAIN_READ = null;

function resolveMainRead(git) {
  if (MAIN_READ) return MAIN_READ;
  let fetched = false;
  let warn = '';
  try {
    git(['fetch', '--no-tags', '--depth=1', 'origin', 'main']);
    fetched = true;
  } catch (e) {
    warn = String(e.message).split('\n')[0] || 'git fetch failed';
  }
  const resolve = (r) => {
    try { return git(['rev-parse', '--verify', '--quiet', r]).toString().trim(); } catch { return ''; }
  };
  let ref = fetched ? 'FETCH_HEAD' : 'origin/main';
  let sha = fetched ? resolve('FETCH_HEAD') : '';
  if (!sha) { ref = 'origin/main'; sha = resolve('origin/main'); }
  let committed = '';
  if (sha) {
    try { committed = git(['show', '-s', '--format=%cI', sha]).toString().trim(); } catch { committed = ''; }
  }
  MAIN_READ = { ref, sha, committed, fetched, warn };
  return MAIN_READ;
}

/** One line saying which main this run read and when. Empty when main was not read. */
export function mainReadSummary() {
  if (!MAIN_READ) return '';
  const { ref, sha, committed, fetched, warn } = MAIN_READ;
  if (!sha) return `mirror-copies: WARN main could not be read at all (${warn || 'no ref'}) - every pair that names main is unchecked`;
  const when = committed ? ` committed ${committed}` : ' commit date unreadable';
  if (!fetched) {
    return `mirror-copies: WARN main was read from ${ref} at ${sha.slice(0, 12)}${when}, and it COULD NOT BE REFRESHED (${warn}) - a stale ref compares two reads taken at different times, so weigh the pairs below that name main accordingly`;
  }
  return `mirror-copies: main read from ${ref} at ${sha.slice(0, 12)}${when}, refreshed for this run`;
}

/** origin/main's bytes for one path: {buf}, or {absent:true}, or {error}. Never a guess. */
function gitMainReader(p) {
  const git = (args) => execFileSync('git', args, { maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  const read = resolveMainRead(git);
  if (!read.sha) {
    return { error: `origin/main could not be read and refreshing it failed: ${read.warn || 'no ref resolved'}` };
  }
  const ref = read.sha;
  try {
    return { buf: git(['show', `${ref}:${p}`]) };
  } catch (e) {
    const msg = String(e.message);
    if (/does not exist|exists on disk, but not in|Path .* does not exist/i.test(msg)) return { absent: true };
    return { error: `could not read ${ref}:${p}: ${msg.split('\n')[0]}` };
  }
}

/**
 * WHAT MAIN SAYS IT IS SERVING. main's build-id.json is written by the build that produced the bytes on
 * main, so it names the source commit those bytes came from. That is the commit whose pin file main
 * should be carrying, and it is the only honest thing to compare main's pin file against - see the
 * rule at the pin-file comparison below. {sha} | {absent} | {error}; never a guess.
 */
function gitStampReader() {
  const got = gitMainReader('build-id.json');
  if (got.error) return got;
  if (got.absent) return { absent: true };
  try {
    const j = JSON.parse(got.buf.toString('utf8'));
    if (!j || typeof j.source_sha !== 'string' || !/^[0-9a-f]{7,40}$/.test(j.source_sha)) {
      return { error: `main's build-id.json carries no usable source_sha: ${got.buf.toString('utf8').slice(0, 120)}` };
    }
    return { sha: j.source_sha };
  } catch (e) {
    return { error: `main's build-id.json is not JSON: ${String(e.message).split('\n')[0]}` };
  }
}

/** The pin file at one commit, fetched shallowly if this checkout does not have it. */
function gitStampedPinReader(shaStr) {
  const git = (args) => execFileSync('git', args, { maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    git(['rev-parse', '--verify', '--quiet', `${shaStr}^{commit}`]);
  } catch {
    try {
      git(['fetch', '--no-tags', '--depth=1', 'origin', shaStr]);
    } catch (e) {
      return { error: `the stamped commit ${shaStr} is not in this checkout and fetching it failed: ${String(e.message).split('\n')[0]}` };
    }
  }
  try {
    return { buf: git(['show', `${shaStr}:${MANIFEST}`]) };
  } catch (e) {
    const msg = String(e.message);
    if (/does not exist|exists on disk, but not in|Path .* does not exist/i.test(msg)) return { absent: true };
    return { error: `could not read ${shaStr}:${MANIFEST}: ${msg.split('\n')[0]}` };
  }
}

/** Is the stamped commit one this branch could have produced? {yes} | {no} | {unknown, why}. */
function gitIsAncestor(shaStr) {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', shaStr, 'HEAD'], { stdio: ['ignore', 'pipe', 'pipe'] });
    return { yes: true };
  } catch (e) {
    if (e.status === 1) return { yes: false };
    return { unknown: String(e.stderr || e.message).split('\n')[0] || 'git could not answer' };
  }
}

/**
 * THE SET IS DERIVED FROM WHAT THE WORKFLOWS EXECUTE, not from a list somebody remembers to update.
 * Every script a workflow that checks out `ref: main` runs, that also exists on main, must be named in
 * this file: the workflow runs main's copy from main's checkout and never carries scripts back, so a
 * divergence between the two copies is invisible to every other gate. scripts/courses_refresh.py ran
 * on main for weeks without the owner's English-only rule that way, and the first symptom was a patch
 * that would not apply. Returns {paths} or {error} - an unreadable main is an error, never an empty set.
 * A tree with no .github/workflows at all is the one case that returns an empty set: nothing there can
 * execute a main-checked-out script (cf-root, 30 December 2026).
 */
function deriveMainExecuted({ root = '.', mainReader }) {
  const dir = path.join(root, '.github/workflows');
  /* A TREE WITH NO .github/workflows DERIVES AN EMPTY SET, NOT AN ERROR. cf-root carries no workflow
     file on purpose - Cloudflare builds it and GitHub never runs CI there - and on 30 December 2026
     the cf-root leg of a publish died here because the directory was absent. A tree with no workflow
     file executes no script from a main checkout, so there is nothing to pin and nothing to refuse.
     A directory that EXISTS and cannot be read is still an error: readdirSync throws for it, and that
     throw is not caught here. */
  if (!fs.existsSync(dir)) return { paths: [] };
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
export function run({ manifest = MANIFEST, root = '.', mainReader = gitMainReader, useMainCheck = true, label = MANIFEST, stampReader = gitStampReader, stampedPinReader = gitStampedPinReader, isAncestor = gitIsAncestor }) {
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
     guard that refuses drift had been drifting; nothing could see it because no entry names it.

     THE RULE, AND WHY IT IS NOT "tip must equal main" (24 December 2026). The first version compared
     this tree's tip to main, and that comparison cannot be satisfied in the normal case: a pin change
     is authored on source and reaches main in the next publish, so between the two there is always a
     window where tip and main differ. In that window the gate refused, the gate runs inside
     build:site, and the build that would have closed the window could not run. The circle was in the
     comparison. So:

       main's copy of the pin file must equal the pin file at the source commit main's own
       build-id.json names.

     Equal means main is consistent with the build it says it serves, and any difference from this
     tree's tip is a pin change awaiting publication: a note, not a refusal. Not equal means main
     holds a pin file belonging to a build it does not claim to serve - genuine drift, and the gate
     refuses as it always did. "Cannot tell" is never "agree": an unreadable or absent stamp, a stamp
     whose commit cannot be read, and a stamp this branch could not have produced are all failures. */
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
    } else if (sha(theirs.buf) === sha(mine)) {
      say(`mirror-copies: ok ${label} itself (identical on both branches at ${sha(mine).slice(0, 12)}; compared by the gate because a file cannot pin itself)`);
    } else {
      const mainSha = sha(theirs.buf);
      say(`mirror-copies: note ${label} itself differs from this tree (this tree ${sha(mine).slice(0, 12)}, main ${mainSha.slice(0, 12)}); main's copy is judged against the source commit main says it serves`);
      const stamp = stampReader();
      if (stamp.error) {
        say(`mirror-copies: FAIL ${label} itself: cannot read main's build-id.json, so the pin file main should carry cannot be known`);
        say(`  ${stamp.error}`);
        bad++;
      } else if (stamp.absent) {
        say(`mirror-copies: FAIL ${label} itself: main holds no build-id.json, so the pin file it should be carrying cannot be known`);
        bad++;
      } else {
        const anc = isAncestor(stamp.sha);
        const got = stampedPinReader(stamp.sha);
        if (anc.yes === false) {
          say(`mirror-copies: FAIL ${label} itself: main serves a build of ${stamp.sha.slice(0, 9)}, which is not an ancestor of this tree's HEAD`);
          say("  main is serving a build this branch cannot produce; that is not an unpublished pin change and it is not this gate's to accept.");
          bad++;
        } else if (anc.unknown) {
          say(`mirror-copies: note ancestry of ${stamp.sha.slice(0, 9)} could not be established (${anc.unknown}); the hash comparison below stands on its own`);
        }
        if (anc.yes !== false) {
          if (got.error) {
            say(`mirror-copies: FAIL ${label} itself: main's build-id.json names ${stamp.sha.slice(0, 9)} and its pin file could not be read`);
            say(`  ${got.error}`);
            bad++;
          } else if (got.absent) {
            say(`mirror-copies: FAIL ${label} itself: main's build-id.json names ${stamp.sha.slice(0, 9)}, which holds no pin file`);
            bad++;
          } else if (sha(got.buf) !== mainSha) {
            say(`mirror-copies: FAIL ${label} itself: main holds a pin file that does not belong to the build it says it serves`);
            say(`  main's pin file                sha256 ${mainSha}`);
            say(`  the pin file at ${stamp.sha.slice(0, 9)}   sha256 ${sha(got.buf)}`);
            say('  that is drift, not an unpublished pin change: main must carry the pin file of the commit its build-id names.');
            bad++;
          } else {
            say(`mirror-copies: ok ${label} itself: main carries the pin file of the source commit it serves (${stamp.sha.slice(0, 9)}); the difference from this tree is a pin change awaiting publication - a note, not a refusal`);
          }
        }
      }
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
  // WHERE THE READ IS REPORTED: after the pairs, because that is the first moment the answer exists.
  if (useMainCheck) {
    const m = mainReadSummary();
    if (m) say(m);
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

  // 6. THE PIN FILE ITSELF: no entry inside the file can cover the file, so the gate compares it by name.
  //    From 24 December the comparison is against the pin file at the source commit main's build-id.json
  //    names, not against this tree's tip - see the rule in run(). Six cases, and the two that matter
  //    most are 6c (an unpublished pin change is a NOTE) and 6d (real drift is still REFUSED).
  const stampAbsent = () => ({ absent: true });
  const stampErr = () => ({ error: 'no build-id.json on main' });
  const stamp = (s) => () => ({ sha: s });
  const pinAt = (body) => () => ({ buf: body });
  const ancYes = () => ({ yes: true });
  const ancNo = () => ({ yes: false });
  const base = { manifest: 'scripts/mirror-copies.json', root: tree, mainReader: dirMainReader(mainPinDiffers) };

  const noStamp = run({ ...base, stampReader: stampAbsent, isAncestor: ancYes });
  check('a differing pin file with no build-id.json on main is refused', noStamp.bad > 0 && noStamp.lines.some((l) => l.includes('holds no build-id.json')), noStamp.bad > 0 ? '' : noStamp.lines.join(' | '));

  const badStamp = run({ ...base, stampReader: stampErr, isAncestor: ancYes });
  check('an unreadable build-id.json on main is refused', badStamp.bad > 0 && badStamp.lines.some((l) => l.includes("cannot read main's build-id.json")), badStamp.bad > 0 ? '' : badStamp.lines.join(' | '));

  const unpublished = run({ ...base, stampReader: stamp('a792b8a11'), stampedPinReader: pinAt(PIN + '\n'), isAncestor: ancYes });
  const notes = unpublished.lines.some((l) => l.includes('pin change awaiting publication'));
  const visible = unpublished.lines.some((l) => l.includes('differs from this tree'));
  check('an unpublished pin change is a note, not a refusal, and is still printed', unpublished.bad === 0 && notes && visible, unpublished.bad === 0 ? (notes ? '' : 'no note') : unpublished.lines.join(' | '));

  const drift = run({ ...base, stampReader: stamp('a792b8a11'), stampedPinReader: pinAt(PIN), isAncestor: ancYes });
  check('main holding a pin file that is not the one its build names is refused', drift.bad > 0 && drift.lines.some((l) => l.includes('does not belong to the build it says it serves')), drift.bad > 0 ? '' : drift.lines.join(' | '));

  const noPin = run({ ...base, stampReader: stamp('a792b8a11'), stampedPinReader: () => ({ absent: true }), isAncestor: ancYes });
  check('a stamped commit that holds no pin file is refused', noPin.bad > 0 && noPin.lines.some((l) => l.includes('which holds no pin file')), noPin.bad > 0 ? '' : noPin.lines.join(' | '));

  const alien = run({ ...base, stampReader: stamp('deadbeef1'), stampedPinReader: pinAt(PIN + '\n'), isAncestor: ancNo });
  check('a stamp this branch could not have produced is refused', alien.bad > 0 && alien.lines.some((l) => l.includes('not an ancestor of this tree')), alien.bad > 0 ? '' : alien.lines.join(' | '));

  const unreadable = run({ ...base, stampReader: stamp('a792b8a11'), stampedPinReader: () => ({ error: 'could not read a792b8a11:scripts/mirror-copies.json' }), isAncestor: ancYes });
  check('a stamped commit whose pin file cannot be read is refused', unreadable.bad > 0 && unreadable.lines.some((l) => l.includes('its pin file could not be read')), unreadable.bad > 0 ? '' : unreadable.lines.join(' | '));

  // 7. THE DERIVED SET: a workflow that checks out main and runs an unpinned script must be refused.
  const derTree = mk('tree-derived', {
    'scripts/watched.sh': A,
    'scripts/mirror-copies.json': JSON.stringify({ pairs: [] }),
    '.github/workflows/w.yml': 'jobs:\n  j:\n    steps:\n      - uses: actions/checkout@v7\n        with:\n          ref: main\n      - run: bash scripts/watched.sh\n',
  });
  const derMain = mk('main-derived', { 'scripts/watched.sh': A, 'scripts/mirror-copies.json': JSON.stringify({ pairs: [] }) });
  const der = run({ manifest: 'scripts/mirror-copies.json', root: derTree, mainReader: dirMainReader(derMain) });
  check('a main-executed script with no entry is refused by the derived set', der.bad > 0 && der.lines.some((l) => l.includes('MISSING  scripts/watched.sh')), der.bad > 0 ? '' : der.lines.join(' | '));

  // 8. A TREE WITH NO .github/workflows: an empty derived set, and a pass rather than a crash.
  // cf-root carries no workflow file, and the cf-root leg of a publish died on that on 30 December 2026.
  const bareTree = mk('tree-no-workflows', {
    'scripts/watched.sh': A,
    'scripts/mirror-copies.json': JSON.stringify({ pairs: [] }),
  });
  const bareMain = mk('main-no-workflows', { 'scripts/watched.sh': A, 'scripts/mirror-copies.json': JSON.stringify({ pairs: [] }) });
  const bare = run({ manifest: 'scripts/mirror-copies.json', root: bareTree, mainReader: dirMainReader(bareMain) });
  check('a tree with no .github/workflows derives an empty set and passes', bare.bad === 0 && bare.lines.some((l) => l.includes('0 path(s) derived from the workflows')), bare.bad > 0 ? bare.lines.join(' | ') : '');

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
