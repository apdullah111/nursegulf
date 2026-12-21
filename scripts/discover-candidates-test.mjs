#!/usr/bin/env node
/**
 * The red case for discovery, carried inside the instrument.
 *
 * A check that has never been seen to fail is not a check. This one asserts both directions on real
 * HTTP responses from a local server: a page carrying a listing the feed does not have MUST produce a
 * candidate, with the page it came from and the date it was seen; a page carrying only links the feed
 * already holds MUST produce none; and navigation text MUST NOT be mistaken for a listing.
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';


/** Run the script as a child WITHOUT blocking this process: the fixture server lives here, so a
    synchronous exec would deadlock against the very pages it is meant to serve. */
const run = (argv) => new Promise((resolve) => {
  const p = spawn(process.execPath, argv, { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { out += d; });
  p.on('close', (code) => resolve({ code, out }));
});

let failures = 0;
const ok = (cond, label) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'}  ${label}`);
  if (!cond) failures += 1;
};

const pageA = `<!doctype html><html><body>
  <nav><a href="/login">Log in</a><a href="/about">About us</a></nav>
  <h2>Latest</h2>
  <a href="/courses/paediatric-sepsis-update">Free paediatric sepsis update for nurses</a>
  <a href="/courses/known-course">Known course already in the feed</a>
</body></html>`;

const pageB = `<!doctype html><html><body>
  <a href="/courses/known-course">Known course already in the feed</a>
  <a href="/contact">Contact us</a>
</body></html>`;

const server = http.createServer((req, res) => {
  if (req.url === '/a') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(pageA); }
  if (req.url === '/b') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(pageB); }
  res.writeHead(404); res.end('nope');
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'discover-test-'));
const feed = path.join(dir, 'courses.json');
fs.writeFileSync(feed, JSON.stringify({
  courses: [
    { id: 'row-a', provider: 'Provider A', url: `${base}/a` },
    { id: 'row-b', provider: 'Provider B', url: `${base}/b` },
    { id: 'known', provider: 'Provider A', url: `${base}/courses/known-course` },
  ],
}, null, 1));
const out = path.join(dir, 'candidates.json');

const first = await run(['scripts/discover-candidates.mjs', '--feed', feed, '--section', 'courses', '--out', out, '--delay', '0']);
const ran = first.code === 0;
if (!ran) console.error(first.out);
server.close();

ok(ran, 'the run exits 0 on two pages that both answer');
const doc = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {};
const report = doc.courses || {};
const cands = report.candidates || [];
const byUrl = (frag) => cands.find((c) => c.url.includes(frag));

ok(cands.length === 1, `exactly one candidate across both pages (got ${cands.length})`);
ok(!!byUrl('/courses/paediatric-sepsis-update'), 'the listing the feed does not have IS a candidate');
ok(!!byUrl('/login') === false, 'a navigation link is NOT a candidate');
ok(!!byUrl('/about') === false, 'a second navigation link is NOT a candidate');
ok(!!byUrl('/contact') === false, 'a contact link is NOT a candidate');
ok(!!byUrl('/courses/known-course') === false, 'a link the feed already holds is NOT a candidate');

const c = byUrl('/courses/paediatric-sepsis-update') || {};
ok(c.found_on === `${base}/a`, 'the candidate carries the page it was found on');
ok(/^\d{4}-\d{2}-\d{2}$/.test(c.seen || ''), 'the candidate carries the date it was seen');
ok(c.related_row === 'row-a', 'the candidate carries the feed row whose page produced it');
ok(c.title === 'Free paediatric sepsis update for nurses', 'the candidate carries the anchor text as its title');
ok(report.looked_at && report.looked_at.pages_read === 2, 'the report says how many pages it read');
ok(report.looked_at && report.looked_at.providers.includes('Provider A') && report.looked_at.providers.includes('Provider B'),
   'the report names the providers it looked at');
ok(report.counts && report.counts.candidates === 1, 'the counts block agrees with the candidate list');

// The other direction: a feed whose only page answers with nothing new must still say what it read.
const feed2 = path.join(dir, 'courses2.json');
fs.writeFileSync(feed2, JSON.stringify({ courses: [{ id: 'row-b', provider: 'Provider B', url: `${base}/b` }] }, null, 1));
const out2 = path.join(dir, 'candidates2.json');
const server2 = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(pageB); });
await new Promise((r) => server2.listen(0, '127.0.0.1', r));
const base2 = `http://127.0.0.1:${server2.address().port}`;
fs.writeFileSync(feed2, JSON.stringify({ courses: [{ id: 'row-b', provider: 'Provider B', url: `${base2}/b` }] }, null, 1));
const second = await run(['scripts/discover-candidates.mjs', '--feed', feed2, '--section', 'courses', '--out', out2, '--delay', '0']);
const ran2 = second.code === 0;
if (!ran2) console.error(second.out);
server2.close();
const r2 = (fs.existsSync(out2) ? JSON.parse(fs.readFileSync(out2, 'utf8')) : {}).courses || {};
ok(ran2, 'a run that finds nothing still exits 0');
const r2c = r2.candidates || [];
ok(r2c.length === 1 && r2c[0].url.includes('/courses/known-course'),
   'the same link IS a candidate for a feed that does not hold it, and was NOT one for the feed that does - the diff is against the feed, not a hardcoded list');
ok(Array.isArray(r2.candidates), 'and the candidates field is present even when it is short');
ok(r2.looked_at && r2.looked_at.pages_read === 1 && (r2.looked_at.providers || []).length === 1,
   'and still says what it looked at, so a quiet day is not a silence');

console.log(failures === 0 ? 'discover-candidates-test: PASS' : `discover-candidates-test: ${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
