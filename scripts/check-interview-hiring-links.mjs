#!/usr/bin/env node
// Fails when a hospital's recruitment link no longer takes a nurse to a hiring page.
//
// The link is the part of a hospital card people actually use, and it has one failure that looks
// like success: a deep link that now redirects to the site's homepage. The page loads, the status
// is 200, and the nurse lands somewhere with nothing about hiring. That is worse than a dead link,
// because a dead link announces itself.
//
// Each link is classified:
//   ok      2xx, and the page it lands on mentions hiring in English or Arabic
//   blocked 401, 403, 406, 429 or a bot-challenge page. Not broken: a person gets through where a
//           script does not, and the record should say so rather than the URL being churned
//   broken  404 or 410, a DNS or connection failure, a redirect to the site root when the recorded
//           URL pointed deeper, or a 2xx page with no hiring words on it
//
// Plants, so the checker can be seen to fail rather than assumed to work:
//   --plant=dead      one hospital's URL replaced with a host that does not exist
//   --plant=homepage  one hospital's URL replaced with the hospital's own root
// Both must report broken and exit 1, and the run must pass with the plant removed.
import fs from 'node:fs';

const BANK = 'public/interview/bank.json';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
  + '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const TIMEOUT_MS = 25000;
const HIRING_WORDS = ['nurs', 'vacanc', 'career', 'recruit', 'apply', 'وظائف', 'توظيف', 'التوظيف', 'شاغر'];
const BLOCK_CODES = new Set([401, 403, 406, 429, 451, 503]);
const BLOCK_TITLES = ['just a moment', 'attention required', 'access denied', 'are you a robot', 'captcha'];

const args = process.argv.slice(2);
const plantArg = args.find((a) => a.startsWith('--plant='));
const PLANT = plantArg ? plantArg.split('=')[1] : null;

function classify(recorded, finalUrl, status, body) {
  const text = (body || '').toLowerCase();
  const title = (text.match(/<title>([^<]*)/) || [])[1] || '';
  const words = HIRING_WORDS.some((w) => text.includes(w));
  if (BLOCK_CODES.has(status) || BLOCK_TITLES.some((t) => title.includes(t))) {
    return { state: 'blocked', why: `HTTP ${status || 'challenge'}, bot protection rather than a dead page` };
  }
  if (status === 404 || status === 410) return { state: 'broken', why: `HTTP ${status}` };
  if (status < 200 || status >= 300) return { state: 'broken', why: `HTTP ${status}` };
  let rec = null;
  let fin = null;
  try { rec = new URL(recorded); fin = new URL(finalUrl); } catch { /* not a URL */ }
  if (rec && fin && rec.pathname !== '/' && fin.pathname === '/') {
    return { state: 'broken', why: `redirects to the site root (${fin.origin}/), so the hiring page is gone` };
  }
  if (!words) return { state: 'broken', why: 'loads, but nothing about hiring on the page' };
  return { state: 'ok', why: `HTTP ${status}` };
}

async function check(recorded) {
  const started = Date.now();
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    const res = await fetch(recorded, {
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml' },
    });
    const body = await res.text();
    clearTimeout(timer);
    return { ...classify(recorded, res.url || recorded, res.status, body), final: res.url, ms: Date.now() - started };
  } catch (e) {
    const msg = String(e && e.message ? e.message : e);
    const dns = /ENOTFOUND|EAI_AGAIN|getaddrinfo|fetch failed|ECONNREFUSED|aborted|timeout/i.test(msg);
    return {
      state: 'broken',
      why: dns ? `could not connect (${msg.slice(0, 60)})` : msg.slice(0, 80),
      final: '',
      ms: Date.now() - started,
    };
  }
}

const bank = JSON.parse(fs.readFileSync(BANK, 'utf8'));

/* The live plants depend on the network, and one of them was caught by a connection failure rather
   than by the rule it was aimed at. So the rules themselves are also exercised on synthetic input
   on every run: each case below is a link the checker must classify a particular way, and the
   homepage case is the one this whole check exists for. */
function selfTest() {
  const cases = [
    ['a deep link redirected to the site root', 'broken',
      'https://hospital.example/en/careers/recruitment', 'https://hospital.example/', 200,
      '<title>Home</title> nursing careers vacancies'],
    ['a deep link served normally', 'ok',
      'https://hospital.example/en/careers', 'https://hospital.example/en/careers', 200,
      '<title>Careers</title> nursing vacancies apply'],
    ['a page that loads but says nothing about hiring', 'broken',
      'https://hospital.example/en/careers', 'https://hospital.example/en/about-us', 200,
      '<title>About us</title> our history and our board'],
    ['a 404', 'broken', 'https://hospital.example/en/careers', 'https://hospital.example/en/careers', 404, 'not found'],
    ['a bot challenge', 'blocked', 'https://hospital.example/careers', 'https://hospital.example/careers', 403,
      '<title>Just a moment...</title>'],
  ];
  let bad = 0;
  for (const [what, want, recorded, final, status, body] of cases) {
    const got = classify(recorded, final, status, body);
    if (got.state !== want) {
      bad += 1;
      console.error(`  self-test FAILED: ${what} classified ${got.state}, expected ${want}`);
    } else {
      console.log(`  self-test: ${what} -> ${got.state}: ${got.why}`);
    }
  }
  return bad;
}

if (selfTest()) {
  console.error('interview-hiring-links: FAILED - the classifier no longer sorts links the way this check exists to sort them.');
  process.exit(1);
}
const targets = [];
for (const c of bank.collections || []) {
  const hiring = c.hiring || {};
  const src = hiring.source || {};
  if (!src.url) continue;
  targets.push({ id: c.id, name: c.name, label: src.label, url: src.url, vacancies: hiring.vacancies || null });
}

if (!targets.length) {
  console.error('interview-hiring-links: FAILED - no hiring links found in the bank at all.');
  process.exit(1);
}

/* The plant replaces the first hospital that has a link, so the run proves the checker can fail
   without needing the record to be wrong. */
let planted = null;
if (PLANT) {
  const victim = targets.find((t) => t.id === 'kfshrc') || targets[0];
  const url = PLANT === 'dead'
    ? 'https://this-host-does-not-exist.invalid/careers'
    : new URL('/', victim.url).toString();
  planted = { id: victim.id, was: victim.url, now: url, mode: PLANT };
  victim.url = url;
}

const results = [];
for (const t of targets) results.push({ ...t, ...(await check(t.url)) });

const ok = results.filter((r) => r.state === 'ok');
const blocked = results.filter((r) => r.state === 'blocked');
const broken = results.filter((r) => r.state === 'broken');

for (const r of results) {
  const tag = r.state === 'ok' ? 'ok     ' : r.state === 'blocked' ? 'BLOCKED' : 'BROKEN ';
  console.log(`${tag} ${r.id.padEnd(14)} ${r.why.padEnd(70)} ${r.final || r.url}`);
}
console.log(`interview-hiring-links: ${results.length} link(s): ${ok.length} ok, ${blocked.length} blocked, ${broken.length} broken`);

if (planted) {
  const hit = results.find((r) => r.id === planted.id);
  if (hit.state !== 'broken') {
    console.error(`interview-hiring-links: FAILED - the ${planted.mode} plant was not caught (${planted.id} came back ${hit.state}).`);
    process.exit(1);
  }
  console.log(`plant (${planted.mode}): ${planted.id} ${planted.was} -> ${planted.now} reported broken: ${hit.why}`);
  process.exit(0);
}

if (broken.length) {
  console.error(`\ninterview-hiring-links: FAILED - ${broken.length} link(s) do not reach a hiring page:`);
  for (const r of broken) console.error(`  ${r.id}: ${r.url} - ${r.why}`);
  process.exit(1);
}
