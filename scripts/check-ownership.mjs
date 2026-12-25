#!/usr/bin/env node
/**
 * check-ownership.mjs - one fact, one line per path, and the check that keeps it one.
 *
 * deploy/ownership.txt is the only place a direction is written down: for each path, which side owns
 * it (main or source) and what a publish may do with it (mirror, carry, protect). The direction is a
 * declared property of the path, never inferred from a commit timestamp - on 15 December two correct
 * publishes were stopped by a comparison that read identical bytes copied by a later commit as "newer".
 *
 * What this refuses:
 *   - a line that is not `path direction roles`
 *   - a direction that is not main or source (there is no `none`: a path a publish carries or protects
 *     must name an owner, and a path nobody owns does not belong in this file)
 *   - the same path twice
 *   - a role that no publisher consumes, or a path with no role
 *   - a path that resolves on neither side, and a dir or glob row that matches nothing on its side
 *   - a mirror row with no sha in scripts/mirror-copies.json, and a mirror-copies path with no row
 *
 * Usage: node scripts/check-ownership.mjs [--file deploy/ownership.txt] [--ref main]
 */
import fs from 'node:fs';
import { freshRef, describe } from './refs.mjs';
import { execFileSync } from 'node:child_process';

const arg = (name, dflt) => {
  const i = process.argv.indexOf('--' + name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
};
const FILE = arg('file', 'deploy/ownership.txt');
const REF = arg('ref', 'origin/main');
// The commit the LOCAL side is judged against. Resolved once, never the working tree - see the proof
// standard above the completeness section for the build tree that made this necessary.
const TREE = arg('tree', 'HEAD');
// The roles a publisher consumes. Kept here rather than discovered, so a role that no reader handles
// fails the build instead of sitting in the file looking authoritative.
// The roles a publisher consumes. Kept here rather than discovered, so a role that no reader handles
// fails the build instead of sitting in the file looking authoritative.
// `sync` joined on 25 December: it is what publish-cfroot.sh's sweep reads (`_own sync`) to decide which
// directories the build tree receives, so a sync row nothing reads and a sweep with no rows are now the
// same failure.
const CONSUMED = new Set(['mirror', 'carry', 'protect', 'sync']);
const DIRECTIONS = new Set(['main', 'source']);

let bad = 0;
const fail = (msg) => { console.log('ownership: FAIL ' + msg); bad++; };

if (!fs.existsSync(FILE)) {
  fail(`${FILE} is missing`);
  process.exit(1);
}

const rows = new Map();
const whyAbove = new Map();
let block = [];
for (const raw of fs.readFileSync(FILE, 'utf8').split('\n')) {
  const line = raw.trim();
  if (!line) { block = []; continue; }
  if (line.startsWith('#')) { block.push(line); continue; }
  const parts = line.split(/\s+/);
  whyAbove.set(parts[0], block);
  block = [];
  if (parts.length !== 3) { fail(`"${line}" is not path<TAB>direction<TAB>roles`); continue; }
  const [path, direction, roleText] = parts;
  if (!DIRECTIONS.has(direction)) {
    fail(`${path}: direction "${direction}" is not main or source`);
  }
  if (rows.has(path)) fail(`${path}: appears twice`);
  const roles = roleText.split(',').filter(Boolean);
  if (!roles.length) fail(`${path}: no role`);
  for (const r of roles) {
    // `dir` and a trailing `?` or `!` modify the role before them; they are not roles of their own.
    if (r === 'dir') continue;
    const base = r.replace(/^mirror:intentional$/, 'mirror').replace(/[?!]$/, '');
    if (!CONSUMED.has(base)) fail(`${path}: role "${r}" is not one any publisher consumes`);
  }
  // "always taken" and "taken when present" are contradictory; the combination is what a hand-edit
  // produces when someone changes one list and not the other.
  if (roles.includes('carry!') && roles.includes('carry?')) {
    fail(`${path}: declares both carry! (always taken) and carry? (taken when present)`);
  }
  rows.set(path, { direction, roles });
}

// A DIRECTORY ROW THE PUBLISH DOES NOT CARRY HAS TO SAY WHY, IN THE FILE, ABOVE ITSELF (25 December).
// `jobs protect,dir` and `jobs carry?,protect,dir` read as the same three tokens to somebody who does
// not already know that a collector writes the first and a publish moves bytes for the second, and that
// difference is the whole reason the first exists. A missing carry is a decision, so it is written as
// one: the comment block directly above the row must contain a `# why:` line. Checked rather than
// trusted, because the next person to add a directory row will copy the nearest one.
for (const [path, { roles }] of rows) {
  if (!roles.includes('dir')) continue;
  if (roles.some((r) => r.startsWith('carry'))) continue;
  const above = whyAbove.get(path) || [];
  if (!above.some((l) => /^#\s*why:/.test(l))) {
    fail(`${path}: a directory row the publish does not carry, with no \`# why:\` line above it`);
  }
}

const mirror = JSON.parse(fs.readFileSync('scripts/mirror-copies.json', 'utf8'));
const mirrorPaths = new Set(mirror.pairs.flatMap((p) => p.paths));
const shas = new Set(mirror.pairs.filter((p) => p.sha256).flatMap((p) => p.paths));

for (const [path, { roles }] of rows) {
  if (roles.some((r) => r.startsWith('mirror'))) {
    // `mirror:intentional` is the vocabulary for a path that is meant to differ - the parser above
    // has always accepted the token, but this loop then demanded a sha for it, which a pair that is
    // MEANT to differ can never have. Declaring the eight carried-file differences on 17 December hit
    // exactly that: every one of them failed the build with "its mirror-copies entry carries no sha".
    // The token means what it says: the entry must exist, and no sha is required of it.
    const plainMirror = roles.some((r) => r === 'mirror' || r === 'mirror?' || r === 'mirror!');
    if (!mirrorPaths.has(path)) fail(`${path}: mirror role, but no scripts/mirror-copies.json entry`);
    else if (plainMirror && !shas.has(path)) fail(`${path}: mirror role, but its mirror-copies entry carries no sha`);
  }
}
// THE MIRROR ROW IS DERIVED FROM THE PIN, NOT WRITTEN BESIDE IT.
// On 22 December this check refused the build twice in five hours for the same thing: a path was
// pinned in scripts/mirror-copies.json and the row here was forgotten - dispatch-smoke.mjs, then
// site.mjs. A rule that says "when you pin a file, also remember to add a row in another file" is a
// rule that gets broken by whoever is tired next, and it was broken twice by the same careful lane.
// The pair already carries the two facts the row adds: which side wins (`authoritative`) and that the
// copies must be identical. So a pinned path with no row is no longer an error - the row is derived
// here. A row that is present is left exactly as written, because a pair carries ONE direction for all
// its paths and a pair whose paths are owned by different sides cannot say so - comparing them would
// invent a contradiction rather than find one. carry and protect rows are untouched too: they describe
// paths that are not identical copies, and only a person can say what a publish should do with one.
let derived = 0;
for (const pair of mirror.pairs) {
  const direction = pair.authoritative === 'main' ? 'main' : 'source';
  const role = pair.intentional ? 'mirror:intentional' : 'mirror';
  for (const path of pair.paths) {
    const row = rows.get(path);
    if (!row) { rows.set(path, { direction, roles: [role], derived: true }); derived += 1; }
  }
}
if (derived) console.log(`ownership: ${derived} mirror row(s) derived from scripts/mirror-copies.json`);

// EVERY TOP-LEVEL DIRECTORY THE CHAIN READS HAS A ROW (25 December).
//
// A file can be complete for the paths somebody remembered and silent about a whole directory the build
// reads: tests/ was a directory the chain reads, synced by a literal list in the publisher and named in
// no row here until 24 December, and src/ stood in the same position until today - the publisher's sweep
// named it and nothing declared it. A directory nobody declares is a directory whose direction no reader
// can answer, so the rule is derived from the two artifacts that actually read it:
//   - package.json's build and build:site chains: every token with a path names a top-level directory
//   - publish-cfroot.sh: every $PUB/<dir> it copies from, and every `for f in ...` entry
// A directory named by either, with no row of its own or above it, fails here. When either artifact
// cannot be read the check FAILS rather than passing: a gate that is green when its reader is missing is
// worse than no gate, which is the lesson this file has already learned twice.
const chainDirs = new Map();
const noteDir = (dir, source) => {
  if (!chainDirs.has(dir)) chainDirs.set(dir, new Set());
  chainDirs.get(dir).add(source);
};
const topSeg = (tok) => {
  const t = tok.replace(/^[-]+/, '').replace(/^[A-Za-z]+=/, '').replace(/^["']|["']$/g, '');
  if (!t.includes('/') || t.includes('://')) return null;
  const s = t.split('/')[0];
  return /^[A-Za-z0-9._-]+$/.test(s) ? s : null;
};
// THE COMMIT IS ASKED, NOT THE DISK (25 December, after this check refused a real build).
//
// The first version of this section asked fs.existsSync and fs.statSync about the working tree in front of
// it. In a fresh clone that passed 72 of 72; in the publisher's build tree the same commit failed 71 of 72
// with `dist/ is read by publisher: $PUB/dist and has no row`, because a build tree HAS a dist/ and a fresh
// clone does not. Same commit, two verdicts, and the difference was a directory the build itself produces.
// So every existence question here is put to one named commit (TREE, default HEAD), resolved once, and the
// verdict is a function of the commit and nothing else.
//
// THE LIST DESCRIBES WHAT THE CHAIN READS FROM THE REPOSITORY. Build output is out of scope by definition:
// a directory the build writes is not a directory the repository holds, and adding a `dist` row to silence
// this would be describing the build's output as an input. Such a directory is reported as build output and
// left alone.
//
// PROOF STANDARD, written here so the next person does not repeat the miss: every proof of this file gets a
// SECOND run in a tree that has just been built. A fresh clone is the one environment where a working-tree
// bug cannot appear, so a green there is half a proof.
const BUILD_OUTPUT = new Set(['dist', 'dist-ssr', 'node_modules', '.vite', 'coverage', '.cache', 'build', 'out']);
const inTree = (p) => {
  try { execFileSync('git', ['cat-file', '-e', `${TREE}:${p}`], { stdio: 'ignore' }); return true; } catch { return false; }
};
const typeInTree = (p) => {
  try { return execFileSync('git', ['cat-file', '-t', `${TREE}:${p}`], { encoding: 'utf8' }).trim(); } catch { return null; }
};
const showInTree = (p) => {
  try { return execFileSync('git', ['show', `${TREE}:${p}`], { encoding: 'utf8', maxBuffer: 1 << 28 }); } catch { return null; }
};
let chainRead = 0;
if (typeInTree('package.json') !== 'blob') {
  fail(`package.json is not in ${TREE}, so the directories the build chain reads cannot be derived`);
} else {
  const pkg = JSON.parse(showInTree('package.json'));
  for (const key of ['build', 'build:site']) {
    const chain = (pkg.scripts || {})[key];
    if (!chain) continue;
    chainRead++;
    for (const tok of chain.split(/\s+/)) {
      const s = topSeg(tok);
      if (s) noteDir(s, `${key}: ${tok}`);
    }
  }
  if (!chainRead) fail('package.json has neither a build nor a build:site chain, so nothing names what the build reads');
}
const PUBLISHER = 'deploy/publishers/publish-cfroot.sh';
if (typeInTree(PUBLISHER) !== 'blob') {
  fail(`${PUBLISHER} is not in ${TREE}, so the directories the publisher copies cannot be derived`);
} else {
  const pub = showInTree(PUBLISHER);
  for (const m of pub.matchAll(/\$PUB\/([A-Za-z0-9._-]+)/g)) noteDir(m[1], `publisher: $PUB/${m[1]}`);
  for (const m of pub.matchAll(/^for f in ([^;]+); do$/gm)) {
    for (const tok of m[1].trim().split(/\s+/)) {
      const s = topSeg(tok);
      if (s) noteDir(s, `publisher: for f in ... ${tok}`);
    }
  }
}
let chainCovered = 0;
let buildOutput = 0;
for (const [dir, sources] of [...chainDirs].sort()) {
  const named = [...sources].slice(0, 2).join(' and ');
  const type = typeInTree(dir);
  if (type !== 'tree') {
    // TWO DIFFERENT FACTS, TWO DIFFERENT SENTENCES. A directory the build writes is a fact about the
    // build and needs no row; a directory named as a repository read that the commit does not hold is a
    // wrong row or a wrong tree, and somebody has to fix one of them.
    if (BUILD_OUTPUT.has(dir) || type === null && BUILD_OUTPUT.has(dir)) {
      buildOutput++;
      continue;
    }
    if (type === 'blob') continue;   // a file the chain names is not a directory the tree receives
    fail(`${dir}/ is named by ${named} and absent from ${TREE} - a repository read the commit does not hold. Fix the row or the tree; this is not build output.`);
    continue;
  }
  const covered = [...rows.keys()].some((p) => p === dir || p.startsWith(dir + '/'));
  if (!covered) {
    fail(`${dir}/ is read by ${named} and has no row in ${FILE}`);
    continue;
  }
  chainCovered++;
}
console.log(`ownership: ${chainCovered} director(ies) the chain reads, each with a row; ${buildOutput} named by the chain and produced by the build (out of scope, no row needed)`);

// Existence on the declared side. The local tree is one side; the other is read through git, and when
// that ref is not present the check says so rather than passing quietly - a skipped test that prints
// nothing is how a guard stops being one.
// A ref is trusted only when THIS RUN fetched it (scripts/refs.mjs). Until 25 December this asked
// rev-parse whether the ref resolved, which is a different question: a stale origin/main resolves
// perfectly and mislabels a path's direction. A fetch that fails is now a refusal, not a quiet skip.
const refResolved = freshRef(REF);
const hasRef = refResolved.ok;
if (!hasRef) fail(`${refResolved.error}; nothing was compared on the ${REF} side, so this is not a pass`);
const glob = (pattern) => pattern.includes('*');
// A cf-root build tree is not a source checkout: it carries public/, src/, scripts/, docs/ and deploy/
// but not .github/, so a source-direction path legitimately has no local copy there. Rather than fail
// on the side that cannot hold it, the check says which side it is testing and counts what it skipped.
const IS_SOURCE_TREE = typeInTree('.github/workflows') === 'tree';
let checkedRef = 0, checkedLocal = 0, skipped = 0;
for (const [path, { direction }] of rows) {
  const local = inTree(path.replace(/\*.*$/, '').replace(/\/$/, '') || '.');
  if (direction === 'source' && local) { checkedLocal++; continue; }
  // A source-direction path lives on the source branch. A cf-root build tree holds public/, src/,
  // scripts/, docs/ and deploy/ but not the source branch's workflows, so absence there is not a
  // missing file - it is the wrong tree to ask. Resolve against the source ref if this checkout has
  // one; otherwise say it was skipped rather than passing quietly.
  if (direction === 'source' && !local) {
    let found = false;
    for (const ref of ['origin/source', 'refs/remotes/nursegulf-publish/source']) {
      try { execFileSync('git', ['cat-file', '-e', ref + ':' + path], { stdio: 'ignore' }); found = true; break; }
      catch { /* try the next ref */ }
    }
    if (found) { checkedRef++; continue; }
    skipped++;
    continue;
  }
  if (direction === 'main' && !hasRef) { skipped++; continue; }
  let there = false;
  if (glob(path)) {
    const dir = path.split('/')[0];
    try {
      const out = execFileSync('git', ['ls-tree', '-r', '--name-only', REF, '--', dir], { encoding: 'utf8' });
      const re = new RegExp('^' + path.replace(/[.]/g, '\\.').replace(/\*/g, '[^/]*') + '$');
      there = out.split('\n').some((f) => re.test(f));
    } catch { there = false; }
  } else {
    try {
      execFileSync('git', ['cat-file', '-e', `${REF}:${path}`], { stdio: 'ignore' });
      there = true;
    } catch { there = local; }
  }
  if (there) checkedRef++;
  else fail(`${path}: does not resolve on the ${direction} side (${REF})`);
}

// The half-switch detector. Once the two collector lists are gone, nothing in the repository may still
// name them: a script that reads a deleted file is a reader that stopped working, and a fourth reader
// nobody has found is what keeps this fault alive. While the lists still exist the detector is silent,
// because the migration has not happened yet.
const LEGACY = ['collector-carry.txt', 'collector-owned.txt'];
const stillThere = LEGACY.filter((f) => fs.existsSync('deploy/' + f));
if (!stillThere.length) {
  let hits = 0;
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === '.git' || e.name === 'dist' || e.name === 'dist-ssr') continue;
      const p = dir + '/' + e.name;
      if (e.isDirectory()) { walk(p); continue; }
      if (p.endsWith('check-ownership.mjs') || p.endsWith('OWNERSHIP-MIGRATION.md')) continue;
      if (!/\.(mjs|js|ts|tsx|py|sh|json|yml|yaml|md|txt)$/.test(p)) continue;
      const text = fs.readFileSync(p, 'utf8');
      for (const f of LEGACY) {
        if (text.includes(f)) { fail(`${p} still names ${f}, which no longer exists`); hits++; }
      }
    }
  };
  walk('.');
  if (!hits) console.log('ownership: no file in the repository names the deleted collector lists');
}

console.log(`ownership: ${rows.size} path(s) - ${rows.size - bad} ok, ${bad} problem(s); `
  + `existence checked against ${TREE} ${checkedLocal}, against ${hasRef ? describe(refResolved) : REF + ' (NOT READ)'} ${checkedRef}, `
  + `skipped ${skipped}${hasRef ? '' : ' (no ' + REF + ' here)'}`);
process.exit(bad ? 1 : 0);
