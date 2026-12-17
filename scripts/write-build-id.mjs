#!/usr/bin/env node
// Writes dist/build-id.json FOR THE TREE THAT BUILT IT.
//
// WHY THIS EXISTS. build-id.json is the file that lets anyone check what a host serves without
// trusting a report: it names the source commit, the entry chunk, and that chunk's sha256. Until
// 17 December only github.io had a true one. The publish copied github.io's dist/build-id.json into
// cf-root's public/, but cf-root is a SOURCE tree that Cloudflare builds itself - its bundle comes
// from cf-root's own vite run, not from ours - so pages.dev served a stamp naming an entry that did
// not exist there: /assets/index-xwUiMQva.js answered 404 with the SPA index as the body while the
// host actually served index-DkTWqH56.js. A consumer that trusted the stamp and did not check the
// status code would hash the wrong bytes and be satisfied.
//
// So the stamp is generated where the bundle is: after this tree's own build, from this tree's own
// dist/index.html and the sha256 of the entry that file names. Source sha comes from Cloudflare's
// CF_PAGES_COMMIT_SHA when the build is Cloudflare's, and from git otherwise.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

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

let source_sha = process.env.CF_PAGES_COMMIT_SHA || '';
if (!source_sha) {
  try { source_sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { source_sha = ''; }
}
if (!source_sha) {
  console.error('write-build-id: no CF_PAGES_COMMIT_SHA and no readable git HEAD, so the stamp cannot name its source');
  process.exit(1);
}

const built_on = process.env.CF_PAGES ? 'cloudflare-pages' : 'local';
const stamp = {
  source_sha,
  built_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  entry_name: entry,
  entry_sha256,
  built_on,
};
writeFileSync(resolve(dist, 'build-id.json'), JSON.stringify(stamp) + '\n');
console.log(`write-build-id: ${entry} ${entry_sha256.slice(0, 12)} from ${source_sha.slice(0, 9)} on ${built_on}`);
