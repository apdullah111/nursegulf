#!/usr/bin/env node
// Has main moved under this build since it started?
//
// WHY THIS EXISTS. The publish pushes in two phases: phase one commits everything that is not HTML
// (build-id.json, the asset chunks, and every non-HTML data file), phase two commits the pages after
// the remaining gates. Its own comment says phase one is safe because "the pages still name the
// previous build's chunks, which are still in the tree, so nothing a reader can load is broken by this
// commit" - which is true for the entry chunk and FALSE for the data. On 24 December a CV gate refused
// between the two phases, and github.io was left serving a page that loads the previous bundle beside a
// bank/index.json declaring 1,663 gulf items while that bundle held 1,657. A candidate saw a count six
// higher than the bank could serve.
//
// 30 DECEMBER 2026: THE TREE THIS COMPARES MUST BE THE ONE THE BUILD READ. The publisher ran it with
// --tree $TREE (the deploy tree), whose copies of these files are refreshed from main during the publish
// itself - so both sides were main-now, the build tree's older copy was on neither side, and a jobs
// sweep that landed at 01:54:43Z between two builds went through as "ok ... this tree is still the
// snapshot the build read" while the two hosts ended up stating 2,825 and 2,824 postings. It is now run
// with --tree $SRC_TREE. A caller that points this at a tree the build did not read gets a comparison
// against the wrong thing, which is why the flag is named in that comment and not just in the caller.
//
// The deeper cause is the one the whole night kept producing: a build is a snapshot of main, and the
// collectors do not stop while it runs. The build carries main's collector files at its start and
// derives served files from them; if main's copy moves after that, the tree holds a generation that
// main has already left, and the publish would ship it.
//
// So this compares the files the BUILD READS AND DERIVES FROM against main, by bytes, at publish time.
// Equal means the tree is still the snapshot main holds and the publish can proceed. Different means
// main moved after this build started: the derived files in the tree are one generation behind, and the
// honest answer is a rebuild, not a push. It runs before phase one, so a refusal leaves the host
// exactly as it was.
//
// What it deliberately does NOT check: the feeds the publish carries wholesale (courses, events,
// scholarships). Those are collector-owned and the publish is supposed to take main's copy at publish
// time; they are not inputs the build derived anything from.
//
// Usage: node scripts/check-publish-inputs.mjs --tree /downloads/pub --main <ref>
//        node scripts/check-publish-inputs.mjs --self-test
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { copyIdentity, describeCopy } from './copy-id.mjs';
import os from 'node:os';
import path from 'node:path';

const sha = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 12);

/* The inputs the build derives served files from. cv/req-*.json feeds cv/index.json, cv/sets.json and
   cv/profile.json; jobs/index.json is the feed the CV gates measure the records against. Each is
   collector-owned on main, so a later main means a later input than the build read. */
const INPUTS = [
  // The build tree keeps cv under public/; the deploy tree keeps it at the root. Try both, in this
  // order, and use whichever the tree actually has - a path that is simply not there must not read as
  // "nothing moved".
  { tree: ['public/cv/req-*.json', 'cv/req-*.json'], main: 'cv/req-*.json' },
  { tree: ['jobs/index.json', 'public/jobs/index.json'], main: 'jobs/index.json' },
  // THE THREE FEEDS THE DAILY REFRESH WRITES, added 30 December 2026. They were outside this list
  // while the /cv/ page's own sentence ("N postings across 17 countries") is derived from the jobs
  // feed, and a refresh landing between two builds left the two hosts stating different numbers. The
  // jobs feed was already listed; these are the three a refresh actually moves, so a sweep that lands
  // mid-build now refuses instead of shipping a page one sweep behind.
  { tree: ['courses/index.json', 'public/courses/index.json'], main: 'courses/index.json' },
  { tree: ['events/index.json', 'public/events/index.json'], main: 'events/index.json' },
  { tree: ['scholarships/index.json', 'public/scholarships/index.json'], main: 'scholarships/index.json' },
];

function gitShow(ref, p, cwd) {
  try {
    return { buf: execFileSync('git', ['-C', cwd, 'show', `${ref}:${p}`], { maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }) };
  } catch (e) {
    const msg = String(e.message);
    if (/does not exist|exists on disk, but not in|Path .* does not exist/i.test(msg)) return { absent: true };
    return { error: msg.split('\n')[0] };
  }
}

function expand(tree, pattern) {
  const dir = path.dirname(pattern);
  const base = path.basename(pattern);
  const re = new RegExp('^' + base.replace(/[.]/g, '\\.').replace(/\*/g, '.*') + '$');
  const d = path.join(tree, dir);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter((f) => re.test(f)).sort().map((f) => `${dir}/${f}`);
}

function check({ tree, main }) {
  const lines = [];
  let moved = 0;
  let unknown = 0;
  /* WHICH MAIN THIS IS. A ref name says nothing about the commit behind it, and on 30 December the
     publisher read a ref that existed and was eight hours old: the gate then printed "main now holds"
     about a commit main had already left, three times, and the sentence was untrue. The commit and its
     date go on every line now, so a stale ref reads as a stale ref. */
  let mainSha = '';
  try { mainSha = execFileSync('git', ['-C', tree, 'rev-parse', '--verify', '-q', `${main}^{commit}`], { encoding: 'utf8' }).trim(); } catch (e) { mainSha = ''; }
  if (!mainSha) {
    return { bad: 1, lines: [`publish-inputs: FAIL cannot read ${main} as a commit in ${tree}, so what main holds cannot be answered`] };
  }
  const mainShort = mainSha.slice(0, 12);
  let mainWhen = '';
  try { mainWhen = execFileSync('git', ['-C', tree, 'log', '-1', '--format=%cI', mainSha], { encoding: 'utf8' }).trim(); } catch (e) { mainWhen = 'unknown date'; }
  lines.push(`publish-inputs: comparing against ${main} = ${mainShort} (committed ${mainWhen})`);
  const paths = INPUTS.flatMap(({ tree: candidates, main: m }) => {
    for (const t of candidates) {
      const mainPathOf = (f) => {
        const hit = /^req-(.+)\.json$/.exec(path.basename(f));
        return hit ? m.replace('*', hit[1]) : m;
      };
      const found = t.includes('*') ? expand(tree, t).map((f) => [f, mainPathOf(f)]) : (fs.existsSync(path.join(tree, t)) ? [[t, m]] : []);
      if (found.length) return found;
    }
    return [];
  });
  if (!paths.length) {
    return { bad: 1, lines: [`publish-inputs: FAIL no input files found under ${tree}, so nothing was compared`] };
  }
  for (const [p, mainPath] of paths) {
    const mine = path.join(tree, p);
    if (!fs.existsSync(mine)) {
      lines.push(`publish-inputs: the tree has no ${p} - nothing to compare (not a staleness case)`);
      continue;
    }
    const theirs = gitShow(main, mainPath, tree);
    if (theirs.error) {
      lines.push(`publish-inputs: FAIL cannot read ${main}:${mainPath}, so whether main moved cannot be answered`);
      lines.push(`  ${theirs.error}`);
      unknown++;
      continue;
    }
    if (theirs.absent) {
      lines.push(`publish-inputs: ${p} is not on ${main} as ${mainPath} - a new input this build is the first to carry`);
      continue;
    }
    const a = sha(fs.readFileSync(mine));
    const b = sha(theirs.buf);
    if (a !== b) {
      lines.push(`publish-inputs: MOVED ${p} - the build read ${a}, main ${mainShort} holds ${b}`);
      moved++;
    }
  }
  if (moved || unknown) {
    lines.push(`publish-inputs: FAIL ${moved} input(s) moved under this build and ${unknown} could not be read`);
    lines.push('  main moved after this build started, so the files derived from these inputs are one generation behind.');
    lines.push('  Rebuild from the current source and publish again. Nothing was committed and nothing was pushed.');
    return { bad: 1, lines };
  }
  lines.push(`publish-inputs: ok ${paths.length} input(s) are the bytes main ${mainShort} (${mainWhen}) holds - this tree is still the snapshot the build read`);
  return { bad: 0, lines };
}

function selfTest() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'publish-inputs-'));
  const out = [];
  let failures = 0;
  const check_ = (name, cond, detail) => {
    out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` ${detail}` : ''}`);
    if (!cond) failures++;
  };

  /* A real repository, because --main must be a real ref and the comparison must be the real one. main's
     copy of a CV record lives at cv/req-*.json; the build tree's lives at public/cv/req-*.json, which is
     the whole reason the mapping exists. So the fixture commits main's paths and writes the tree's. */
  const repo = path.join(dir, 'repo');
  const g = (...a) => execFileSync('git', ['-C', repo, ...a], { stdio: ['ignore', 'pipe', 'pipe'] });
  const treeWrite = (rel, body) => {
    fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
    fs.writeFileSync(path.join(repo, rel), body);
  };
  fs.mkdirSync(path.join(repo, 'cv'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'jobs'), { recursive: true });
  g('init', '-q');
  g('config', 'user.email', 't@t');
  g('config', 'user.name', 't');
  fs.writeFileSync(path.join(repo, 'cv/req-AE.json'), '{"n":1}\n');
  fs.writeFileSync(path.join(repo, 'jobs/index.json'), '{"n":1}\n');
  g('add', '-A'); g('commit', '-qm', 'one');
  g('tag', 'main-one');
  fs.writeFileSync(path.join(repo, 'cv/req-AE.json'), '{"n":2}\n');
  g('add', '-A'); g('commit', '-qm', 'two');
  g('tag', 'main-two');

  // The tree's copies, as a build would have them after reading main-one.
  treeWrite('public/cv/req-AE.json', '{"n":1}\n');
  treeWrite('jobs/index.json', '{"n":1}\n');

  // 1. The tree still holds the bytes it read: passes.
  const ok = check({ tree: repo, main: 'main-one' });
  check_('a tree that still matches the ref it read passes', ok.bad === 0, ok.lines.join(' | '));

  // 2. main moved after the build: refuses, naming the file and both hashes.
  const movedRun = check({ tree: repo, main: 'main-two' });
  const names = movedRun.lines.some((l) => l.includes('MOVED public/cv/req-AE.json')) &&
                movedRun.lines.some((l) => l.includes(sha(Buffer.from('{"n":1}\n')))) &&
                movedRun.lines.some((l) => l.includes(sha(Buffer.from('{"n":2}\n'))));
  check_('an input main moved after the build is refused, naming both hashes', movedRun.bad > 0 && names, movedRun.lines.join(' | '));

  // 3. A ref that cannot be read is a refusal, never a pass.
  const blind = check({ tree: repo, main: 'no-such-ref' });
  check_('an unreadable main refuses rather than passing', blind.bad > 0 && blind.lines.some((l) => l.includes('cannot read')), blind.lines.join(' | '));

  // 4. An input main does not carry yet is a note, not a refusal - a new file cannot be stale.
  treeWrite('public/cv/req-NEW.json', '{"n":9}\n');
  const fresh = check({ tree: repo, main: 'main-one' });
  check_('an input main does not carry yet is a note, not a refusal', fresh.bad === 0 && fresh.lines.some((l) => l.includes('not on main-one')), fresh.lines.join(' | '));

  /* 30 DECEMBER 2026: THE TREE CHOICE IS THE WHOLE GATE. Tonight the publisher pointed this at the
     deploy tree, whose copies are refreshed from main during the publish, so both sides were main-now
     and the build tree's older copy - the bytes the build actually read - was on neither side. This
     case pins that down: the SAME ref, two trees, one generation apart. The deploy tree passes, the
     build tree refuses. If a caller ever points --tree back at the deploy tree, this is the case that
     says what it lost. */
  {
    /* Inside the repository, because gitShow runs `git -C <tree> show` and a fixture tree outside a
       repository cannot answer a ref at all - which would make both sides fail and prove nothing. */
    const buildTree = path.join(repo, 'buildtree');
    const deployTree = path.join(repo, 'deploytree');
    /* buildTree holds the bytes the build read (main-one); deployTree holds what a publish refreshes
       into the deploy tree (main-two). main-two changed only cv/req-AE.json in the fixture above, so
       jobs/index.json is the same on both generations and the case turns on the cv record. */
    const writeTree = (t, cvBody, jobsBody) => {
      fs.mkdirSync(path.join(t, 'cv'), { recursive: true });
      fs.mkdirSync(path.join(t, 'jobs'), { recursive: true });
      fs.writeFileSync(path.join(t, 'cv/req-AE.json'), cvBody);
      fs.writeFileSync(path.join(t, 'jobs/index.json'), jobsBody);
    };
    writeTree(buildTree, '{"n":1}\n', '{"n":1}\n');
    writeTree(deployTree, '{"n":2}\n', '{"n":1}\n');
    const freshTree = check({ tree: deployTree, main: 'main-two' });
    const staleTree = check({ tree: buildTree, main: 'main-two' });
    check_('a deploy tree refreshed from main passes while the build tree refuses', freshTree.bad === 0 && staleTree.bad > 0 && staleTree.lines.some((l) => l.includes('MOVED cv/req-AE.json')), '');
  }

  fs.rmSync(dir, { recursive: true, force: true });
  for (const l of out) console.log(` ${l}`);
  console.log(`self-test: ${failures ? 'FAIL' : 'PASS'}`);
  return failures ? 1 : 0;
}

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : d; };

if (process.argv.includes('--self-test')) {
  process.exit(selfTest());
}
const tree = arg('tree', '.');
const main = arg('main', 'origin/main');
// A COPY THAT CANNOT SAY WHAT COMMIT IT IS IS NOT A COPY OF ANYTHING IN PARTICULAR
// (scripts/copy-id.mjs, 25 December 2026). The publish tree is named by its own HEAD, printed with the
// verdict, and a tree that cannot be identified is a refusal rather than a comparison against whatever
// happens to be in that directory.
const copy = copyIdentity(tree);
if (!copy.ok) {
  console.error(`publish-inputs: NOT-RUN ${copy.error}; nothing was compared`);
  process.exit(2);
}
const { bad, lines } = check({ tree, main });
lines.unshift(`publish-inputs: reading ${describeCopy(copy)}`);
for (const l of lines) console.log(l);
process.exit(bad ? 1 : 0);
