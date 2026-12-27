#!/usr/bin/env node
// Writes dist/build-id.json FOR THE TREE THAT BUILT IT.
//
// WHY THIS EXISTS. build-id.json is the file that lets anyone check what a host serves without
// trusting a report: it names the source commit, the entry chunk, and that chunk's sha256. Until
// 17 December only github.io had a true one. The publish copied github.io's dist/build-id.json into
// cf-root's public/, but cf-root is a SOURCE tree that Cloudflare builds itself - its bundle comes
// from cf-root's own vite run, not from ours - so pages.dev served a stamp naming an entry that did
// not exist there: /assets/index-xwUiMQva.js answered 404 with the SPA index as the body while the
// host actually served index-DkTWqH56.js.
//
// WHY IT NOW RUNS INSIDE build:site. Until 18 December the publisher wrote this file back after the
// deploy, which made the record a thing a process had to survive to produce. It did not: the record
// is written here, by the same run that produces the bytes, so no process has to outlive the build
// for the record to exist. The publisher's write-back is now a VERIFICATION - it reads what the host
// serves and compares, instead of overwriting.
//
// THE TWO COMMIT FIELDS ANSWER TWO DIFFERENT QUESTIONS, and neither is "the commit that last changed
// this content":
//   source_sha  - the publish this tree was built for, from public/deploy-source.json when a publish
//                 put one there, otherwise this tree's own HEAD. On a carry build it is the last
//                 publish's source, not the commit that changed the carried file.
//   build_commit - CF_PAGES_COMMIT_SHA: the commit Cloudflare actually built. OMITTED on a build that
//                 and kept empty rather than filled with the local HEAD, because a local build has no
//                 build commit and a plausible-looking value would be a different fact.
//
//                 A local build's stamp therefore cannot corroborate against any served host, and that
//                 is correct: it was never served. Do not "fix" this later by putting a value here. A
//                 local build that needs to name something needs a DIFFERENT FIELD, because this one
//                 answers "which commit did Cloudflare build", and the answer for a local build is none.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { BANK_INPUT } from './bank-dir.mjs';
import { bankDigest } from './bank-digest.mjs';

const dist = resolve(process.argv[2] || 'dist');
const indexPath = resolve(dist, 'index.html');
if (!existsSync(indexPath)) {
  console.error(`write-build-id: ${indexPath} does not exist, so there is no built entry to stamp`);
  process.exit(1);
}
const html = readFileSync(indexPath, 'utf8');
const m = html.match(/assets\/index-[A-Za-z0-9_-]+\.js/);
if (!m) {
  console.error(`write-build-id: ${indexPath} names no assets/index-*.js entry, so the stamp would name nothing`);
  process.exit(1);
}
const entry = m[0];
const entryPath = resolve(dist, entry);
if (!existsSync(entryPath)) {
  console.error(`write-build-id: ${indexPath} names ${entry} but that file is not in ${dist}`);
  process.exit(1);
}
const entry_sha256 = createHash('sha256').update(readFileSync(entryPath)).digest('hex');

const git = (args) => {
  try { return execFileSync('git', args, { encoding: 'utf8' }).trim(); } catch { return ''; }
};

// source_sha: the publish this tree was built for. deploy-source.json is written by the publisher
// into public/, so it exists on cf-root and not on a plain source checkout.
let source_sha = '';
const dsPath = resolve(dist, 'deploy-source.json');
const dsSrcPath = resolve('public', 'deploy-source.json');
for (const p of [dsSrcPath, dsPath]) {
  if (!source_sha && existsSync(p)) {
    try {
      const ds = JSON.parse(readFileSync(p, 'utf8'));
      if (ds && typeof ds.source === 'string' && /^[0-9a-f]{40}$/.test(ds.source)) source_sha = ds.source;
    } catch { /* not json, fall through to git */ }
  }
}
if (!source_sha) source_sha = git(['rev-parse', 'HEAD']);
if (!source_sha) {
  console.error('write-build-id: no deploy-source.json and no readable git HEAD, so the stamp cannot name its source');
  process.exit(1);
}

const build_commit = (process.env.CF_PAGES_COMMIT_SHA || '').trim();

const stamp = {
  source_sha,
  built_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  entry_name: entry,
  entry_sha256,
};
// THE BANK THIS BUILD SHIPPED, recorded with the rest of the generation so a gate can ask "is this the
// bank we published?" instead of "is this the figure a person accepted?". scripts/check-option-length
// reads it back out of this file on main and enforces its tied cap and shrink rule only when the bank
// has moved since. Written by the same run that produces the bytes, for the same reason as source_sha:
// the record must not depend on a process surviving the deploy.
// OMITTED, NOT EMPTY, when the tree holds no batch files - the same rule as build_commit below. An
// absent key is a fact; an empty string is a claim that has to be special-cased by every reader.
const digest = bankDigest(BANK_INPUT);
if (digest) stamp.bank_digest = digest;
// THE KEY IS OMITTED WHEN THERE IS NO BUILD COMMIT, NOT SET TO AN EMPTY STRING. An empty string is a
// VALUE: every reader that compares it - the publisher's verification, the guardian's fifth comparison -
// compares it against something and gets a mismatch it then has to special-case, and the guardian read
// github.io's blank as a claim on 18 December. An absent key is a fact: this build did not claim one.
// github.io's build runs in Actions, where CF_PAGES_COMMIT_SHA does not exist, so this is its normal case.
if (build_commit) stamp.build_commit = build_commit;
writeFileSync(resolve(dist, 'build-id.json'), JSON.stringify(stamp) + '\n');
console.log(`write-build-id: ${entry} ${entry_sha256.slice(0, 12)} source ${source_sha.slice(0, 9)} build ${build_commit ? build_commit.slice(0, 9) : '(local)'} bank ${digest || '(none)'}`);
