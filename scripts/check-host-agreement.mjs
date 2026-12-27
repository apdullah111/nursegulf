#!/usr/bin/env node
/**
 * check-host-agreement.mjs - do the two hosts serve the same site?
 *
 * WHY THIS EXISTS (main, 26 December 2026). The two hosts disagreed three times in one evening, and
 * every time it was found by hand, by fetching both build-id.json files and reading them side by side.
 * The question a reader would ask is not "do the two builds differ" - builds differ for a minute after
 * every publish and that is not a fault. It is: are these two hosts serving the same site, and if not,
 * which one is behind and by how much. A check that cries wolf on every publish is a check that gets
 * switched off, so this one separates the two answers:
 *
 *   AGREES   same source commit, same served entry bytes, same bank chunks.
 *   BEHIND   one host's source commit is an ancestor of the other's: the older one is behind by N
 *            commits. That is a publish that has not finished, not a fault, and the line says so.
 *   DIFFERS  same commit but different served bytes, or different bank chunks: the hosts disagree
 *            about what the site is, which is the case that matters.
 *   FORKED   the two source commits are not on one line at all: neither is an ancestor of the other.
 *            That is not lag and must never be reported as lag.
 *   NOT-RUN  a host could not be read, or the clone cannot answer the ancestry question. A check that
 *            could not read its input must not print the same verdict as one that read it and found a
 *            difference.
 *
 * Usage: node scripts/check-host-agreement.mjs [--a URL|DIR] [--b URL|DIR] [--repo DIR]
 *        node scripts/check-host-agreement.mjs --self-test
 * Exit 0 agrees or is behind (a lag with a number, not a fault; --fail-if-behind refuses it),
 * 1 differs or forked, 3 not run (unreadable host or unanswerable ancestry), 2 the self-test failed.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const HOST_A = 'https://nursegulf.pages.dev';
const HOST_B = 'https://apdullah111.github.io/nursegulf';

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

/** The bank chunks a served entry names. Their filenames carry Vite's content hash, so comparing the
 *  names compares the bytes without downloading 13 chunks from each host. */
export function bankChunks(entrySource) {
  const names = [...new Set(entrySource.match(/exam-group-[0-9]+-[A-Za-z0-9_-]+\.js/g) || [])].sort();
  return { names, fingerprint: names.length ? sha(names.join('\n')) : null };
}

async function readHost(base) {
  const isUrl = /^https?:\/\//.test(base);
  const label = isUrl ? new URL(base).host + (new URL(base).pathname.replace(/\/$/, '') || '') : base;
  const get = async (rel) => {
    const clean = '/' + String(rel).replace(/^\//, '');
    if (!isUrl) {
      const p = path.join(base, clean);
      return fs.existsSync(p) ? fs.readFileSync(p) : null;
    }
    try {
      const r = await fetch(base.replace(/\/$/, '') + clean, { redirect: 'follow' });
      if (!r.ok) return null;
      return Buffer.from(await r.arrayBuffer());
    } catch {
      return null;
    }
  };
  const idBuf = await get('/build-id.json');
  if (!idBuf) return { base, label, error: `could not read ${base.replace(/\/$/, '')}/build-id.json` };
  let id;
  try {
    id = JSON.parse(idBuf.toString('utf8'));
  } catch {
    return { base, label, error: `${base.replace(/\/$/, '')}/build-id.json is not JSON` };
  }
  if (typeof id.source_sha !== 'string' || !/^[0-9a-f]{7,40}$/.test(id.source_sha)) {
    return { base, label, error: `${base.replace(/\/$/, '')}/build-id.json carries no usable source_sha` };
  }
  const out = {
    base, label,
    source_sha: id.source_sha,
    built_at: id.built_at || null,
    entry_name: id.entry_name || null,
    entry_sha256: id.entry_sha256 || null,
    bank: null,
    bankError: null,
  };
  if (!out.entry_name) return { ...out, bankError: 'build-id.json names no entry_name, so the served bytes cannot be checked' };
  const entryBuf = await get('/' + out.entry_name.replace(/^\//, ''));
  if (!entryBuf) return { ...out, bankError: `could not read the served entry ${out.entry_name}` };
  out.bank = bankChunks(entryBuf.toString('utf8'));
  return out;
}

/** Where the two source commits stand relative to each other. 'unknown' when this clone cannot say,
 *  which is NOT the same answer as 'forked' and must not print like it. */
export function ancestry(repo, a, b) {
  if (a === b) return { kind: 'same' };
  const git = (args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const have = (s) => {
    try {
      git(['cat-file', '-e', `${s}^{commit}`]);
      return true;
    } catch {
      return false;
    }
  };
  if (!fs.existsSync(repo)) return { kind: 'unknown', why: `no repository at ${repo}` };
  if (!have(a) || !have(b)) {
    const missing = [!have(a) ? a.slice(0, 9) : null, !have(b) ? b.slice(0, 9) : null].filter(Boolean).join(' and ');
    return { kind: 'unknown', why: `${missing} is not in this clone` };
  }
  const isAncestor = (x, y) => {
    try {
      execFileSync('git', ['-C', repo, 'merge-base', '--is-ancestor', x, y], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  };
  const count = (from, to) => Number(git(['rev-list', '--count', `${from}..${to}`]).trim());
  if (isAncestor(a, b)) return { kind: 'a-behind-b', commits: count(a, b) };
  if (isAncestor(b, a)) return { kind: 'b-behind-a', commits: count(b, a) };
  return { kind: 'forked' };
}

/** The verdict, as data, so the self-test can assert it without a network or a repository. */
export function verdictOf(a, b, anc) {
  const lines = [];
  let status = 'AGREES';
  const entryDiffers = a.entry_sha256 && b.entry_sha256 && a.entry_sha256 !== b.entry_sha256;
  const bankDiffers = a.bank && b.bank && a.bank.fingerprint && b.bank.fingerprint && a.bank.fingerprint !== b.bank.fingerprint;
  const sameCommit = a.source_sha === b.source_sha;

  // THE ENTRY HASH IS NOT COMPARABLE BETWEEN HOSTS (27 December 2026). github.io's build bakes
  // /nursegulf/ into the bundle and pages.dev's does not - 12 occurrences against 0 on the same source -
  // so the entry's own hash differs by design on every publish, and a check that called that a
  // disagreement would fire every time the site was healthy. The comparable facts are the source commit
  // and the bank chunks, whose filenames are content hashes of files that carry no base path.
  if (sameCommit && !bankDiffers) {
    lines.push(`${a.label} and ${b.label} serve the same site: source ${a.source_sha.slice(0, 9)}, ${a.bank?.names.length ?? 0} bank chunk(s), identical`);
    if (entryDiffers) {
      lines.push(`  the served entry differs, as it must: ${a.label} ${a.entry_name} | ${b.label} ${b.entry_name}`);
      lines.push(`  each host bakes its own base path into the bundle, so the entry's hash is not comparable across hosts - the bank chunks above are, and they match`);
    }
    return { status, lines };
  }
  if (sameCommit && bankDiffers) {
    status = 'DIFFERS';
    lines.push(`${a.label} and ${b.label} are built from the same source ${a.source_sha.slice(0, 9)} and serve different bank chunks - this is not lag, the two hosts hold different question banks`);
    lines.push(`  ${a.label} ${a.bank.names.length} chunk(s) ${String(a.bank.fingerprint).slice(0, 12)} | ${b.label} ${b.bank.names.length} chunk(s) ${String(b.bank.fingerprint).slice(0, 12)}`);
    const onlyA = a.bank.names.filter((n) => !b.bank.names.includes(n)).slice(0, 3);
    const onlyB = b.bank.names.filter((n) => !a.bank.names.includes(n)).slice(0, 3);
    if (onlyA.length) lines.push(`  only ${a.label}: ${onlyA.join(', ')}`);
    if (onlyB.length) lines.push(`  only ${b.label}: ${onlyB.join(', ')}`);
    return { status, lines };
  }
  // Different commits: the answer depends entirely on the ancestry.
  if (!anc) {
    status = 'NOT-RUN';
    lines.push(`the two hosts serve different source commits and the ancestry was not answered, so which is behind cannot be said`);
    lines.push(`  ${a.label} ${a.source_sha.slice(0, 9)} | ${b.label} ${b.source_sha.slice(0, 9)}`);
    return { status, lines };
  }
  if (anc.kind === 'unknown') {
    status = 'NOT-RUN';
    lines.push(`the two hosts serve different source commits (${a.label} ${a.source_sha.slice(0, 9)}, ${b.label} ${b.source_sha.slice(0, 9)}) and the ancestry could not be read: ${anc.why}`);
    return { status, lines };
  }
  if (anc.kind === 'forked') {
    status = 'FORKED';
    lines.push(`${a.label} ${a.source_sha.slice(0, 9)} and ${b.label} ${b.source_sha.slice(0, 9)} are not on one line - neither is an ancestor of the other, so this is not a host that is behind`);
    return { status, lines };
  }
  const behind = anc.kind === 'a-behind-b' ? a : b;
  const ahead = anc.kind === 'a-behind-b' ? b : a;
  status = 'BEHIND';
  lines.push(`${behind.label} is behind ${ahead.label} by ${anc.commits} commit(s): ${behind.label} serves ${behind.source_sha.slice(0, 9)}, ${ahead.label} serves ${ahead.source_sha.slice(0, 9)}`);
  lines.push(`  that is an unfinished publish rather than two sites, unless it stays this way across a publish`);
  if (entryDiffers) lines.push(`  served entry differs as expected: ${behind.label} ${behind.entry_name} | ${ahead.label} ${ahead.entry_name}`);
  return { status, lines };
}

// THE SELF-TEST. Six cases: agreement, same-commit-different-bytes, different bank, a host that is
// behind (with the commit count), a fork (which must NOT read as behind), and an unreadable host
// (which must read NOT-RUN, not DIFFERS). Each runs the real CLI over fixture directories and a real
// throwaway repository, so what is asserted is the exit code and the sentence a person sees.
if (process.argv.includes('--self-test')) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'host-agree-'));
  const write = (name, obj) => {
    const d = path.join(dir, name);
    fs.mkdirSync(d, { recursive: true });
    return d;
  };
  const hostDir = (name, { sha: sourceSha, entry = 'index-AAAA.js', entrySha = 'a'.repeat(64), chunks = ['exam-group-01-AAA.js'] }) => {
    const d = write(name);
    fs.writeFileSync(path.join(d, 'build-id.json'), JSON.stringify({ source_sha: sourceSha, built_at: '2026-12-26T00:00:00Z', entry_name: `assets/${entry}`, entry_sha256: entrySha }));
    fs.mkdirSync(path.join(d, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(d, 'assets', entry), `import "./${chunks[0]}";\n${chunks.map((c) => `const x="${c}";`).join('\n')}\n`);
    return d;
  };
  const git = (args, cwd) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
  const repo = write('repo');
  git(['init', '-q'], repo);
  git(['config', 'user.email', 't@t'], repo);
  git(['config', 'user.name', 't'], repo);
  const commit = (msg) => {
    fs.writeFileSync(path.join(repo, 'f.txt'), msg);
    git(['add', '.'], repo);
    git(['commit', '-qm', msg], repo);
    return git(['rev-parse', 'HEAD'], repo).trim();
  };
  const c1 = commit('one');
  const c2 = commit('two');
  const c3 = commit('three');
  git(['checkout', '-q', '-b', 'side', c2], repo);
  const side = commit('side');
  git(['checkout', '-q', 'master'], repo);

  const run = (a, b, extra = []) => {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--a', a, '--b', b, '--repo', repo, ...extra], { encoding: 'utf8' });
    return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
  };
  const cases = [];
  const expect = (name, a, b, wantCode, wantText) => {
    const r = run(a, b);
    if (r.code !== wantCode) cases.push(`${name}: expected exit ${wantCode}, got ${r.code} - ${r.out.trim().split('\n')[0]}`);
    else if (!r.out.includes(wantText)) cases.push(`${name}: expected "${wantText}", got "${r.out.trim().split('\n').slice(0, 2).join(' | ')}"`);
  };

  const A = hostDir('a', { sha: c3 });
  const B = hostDir('b', { sha: c3 });
  expect('two hosts serving the same bytes agree', A, B, 0, 'serve the same site');
  // A different entry hash at the same commit is NOT a disagreement: each host bakes its own base path
  // into the bundle. The case asserts it agrees AND that the difference is explained rather than hidden.
  expect('the same commit with a different entry hash agrees, and says why the entry differs', A, hostDir('c', { sha: c3, entry: 'index-BBBB.js', entrySha: 'b'.repeat(64) }), 0, 'bakes its own base path');
  expect('the same commit with a different bank differs', A, hostDir('d', { sha: c3, chunks: ['exam-group-01-ZZZ.js'] }), 1, 'serve different bank chunks');
  // A lag is NOT a disagreement: by default it exits 0 with the number, because a host one publish
  // behind is the normal state for a minute after every publish and a gate that fails on it gets
  // switched off. --fail-if-behind is for the caller that wants currency enforced.
  expect('an older commit is named as behind, and does not fail by default', hostDir('e', { sha: c1 }), hostDir('f', { sha: c3 }), 0, 'is behind');
  expect('the commit count is right (c1 is two behind c3)', hostDir('g', { sha: c1 }), hostDir('h', { sha: c3 }), 0, 'by 2 commit(s)');
  {
    const r = run(hostDir('g2', { sha: c1 }), hostDir('h2', { sha: c3 }), ['--fail-if-behind']);
    if (r.code !== 1) cases.push(`--fail-if-behind turns a lag into a failure: expected exit 1, got ${r.code} - ${r.out.trim().split('\n')[0]}`);
  }
  expect('a fork is named as a fork, never as behind', hostDir('i', { sha: side }), hostDir('j', { sha: c3 }), 1, 'not on one line');
  expect('an unreadable host is NOT-RUN, not a difference', path.join(dir, 'no-such-host'), B, 3, 'could not read');
  expect('a commit this clone does not have is NOT-RUN with the reason', hostDir('k', { sha: 'f'.repeat(40) }), hostDir('l', { sha: c3 }), 3, 'is not in this clone');

  fs.rmSync(dir, { recursive: true, force: true });
  if (cases.length) {
    console.error('check-host-agreement: SELF-TEST FAILED - the check does not do what it claims');
    for (const c of cases) console.error('  ' + c);
    process.exit(2);
  }
  console.log('check-host-agreement: self-test passes - 8 case(s): agreement, the same commit with a host-specific entry hash (agrees, and says why), a different bank (differs), behind-with-count, --fail-if-behind, a fork, an unreadable host, an unknown commit');
  process.exit(0);
}

const opt = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > -1 ? process.argv[i + 1] : d;
};

const a = await readHost(opt('a', HOST_A));
const b = await readHost(opt('b', HOST_B));

if (a.error || b.error) {
  for (const h of [a, b]) if (h.error) console.error(`check-host-agreement: NOT-RUN - ${h.error}`);
  const other = [a, b].find((h) => !h.error);
  if (other) console.error(`  the other host was read: ${other.label} serves source ${other.source_sha.slice(0, 9)}, entry ${other.entry_name}`);
  console.error('  nothing was compared, so this is not a statement that the hosts agree');
  process.exit(3);
}
if (a.bankError || b.bankError) {
  for (const h of [a, b]) if (h.bankError) console.error(`check-host-agreement: NOT-RUN - ${h.label}: ${h.bankError}`);
  process.exit(3);
}

const repo = opt('repo', process.cwd());
const anc = a.source_sha === b.source_sha ? { kind: 'same' } : ancestry(repo, a.source_sha, b.source_sha);
const v = verdictOf(a, b, anc);
for (const l of v.lines) console.log(`check-host-agreement: ${l}`);
const failIfBehind = process.argv.includes('--fail-if-behind');
if (v.status === 'BEHIND') {
  console.log(`check-host-agreement: BEHIND${failIfBehind ? '' : ' - a lag is not a disagreement, so this exits 0; pass --fail-if-behind to refuse it'}`);
  process.exit(failIfBehind ? 1 : 0);
}
console.log(`check-host-agreement: ${v.status}`);
process.exit(v.status === 'AGREES' ? 0 : v.status === 'NOT-RUN' ? 3 : 1);
