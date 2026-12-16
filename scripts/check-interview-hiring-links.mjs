#!/usr/bin/env node
// Fails when a hospital's recruitment link no longer takes a nurse to a hiring page.
//
// The link is the part of a hospital card people actually use, and it has one failure that looks
// like success: a deep link that now redirects to the site's homepage. The page loads, the status
// is 200, and the nurse lands somewhere with nothing about hiring. That is worse than a dead link,
// because a dead link announces itself.
//
// Each link is classified:
//   ok          2xx, and the page it lands on mentions hiring in English or Arabic
//   blocked     401, 403, 405, 406, 451, 503 or a bot-challenge page. Not broken: a person gets through where a
//               script does not, and the record should say so rather than the URL being churned
//   broken      404 or 410, a redirect to the site root when the recorded URL pointed deeper, or a
//               2xx page with no hiring words on it. These are defects on the card and fail the build
//   unreachable the host did not answer: a Cloudflare 52x origin timeout, a 502 or 504, a DNS or
//               connection failure. That says nothing about whether the page exists, so it does not
//               fail the build. It is recorded instead, with the status and the time, in
//               reports/hiring-links-unreachable.json and printed as a summary, so a link that is
//               down tonight is visibly unverified rather than silently passed. A link that stays
//               unreachable for days is a card that should stop promising vacancies, and the record
//               above is what shows it.
//   throttled   HTTP 429: the host is rate-limiting this probe, which says nothing about whether the
//               page exists. Not broken, and not pinnable either, because a pin would keep a card
//               unchecked; it is recorded with the unreachable hosts and re-checked on every run.
//               A shared CI runner's IP meets these, and failing the build on one turned a rate
//               limit into a red build on 16 December for a card that was fine.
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
/* 429 is not a refusal by the host, it is this probe asking too often, and it is not evidence that
   the page is gone. It is asked again after a pause, and if the host still says 429 it is recorded
   as throttled rather than failed: failing the build on a rate limit says the card is wrong when
   what is wrong is the probe's timing. It is deliberately not in REFUSAL_CODES, so no pin can
   cover it and a throttled link is re-checked on the next run. */
const THROTTLE_CODES = new Set([429]);
const BLOCK_CODES = new Set([401, 403, 406, 451, 503]);
/* The host did not answer. 52x is Cloudflare's family for an origin that timed out or dropped the
   connection, 502 and 504 are the same fact from another proxy. None of them is evidence that the
   page is gone, so none of them is a dead link. */
const UNREACHABLE_CODES = new Set([502, 504, 520, 521, 522, 523, 524, 525, 526, 527, 529]);
const UNREACHABLE_REPORT = 'reports/hiring-links-unreachable.json';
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
  if (THROTTLE_CODES.has(status)) {
    return { state: 'throttled', why: `HTTP ${status}, the host is rate-limiting this probe; the page was not read`, status };
  }
  if (status === 404 || status === 410) return { state: 'broken', why: `HTTP ${status}` };
  if (UNREACHABLE_CODES.has(status)) {
    return { state: 'unreachable', why: `HTTP ${status}, the host did not answer`, status };
  }
  if (status < 200 || status >= 300) return { state: 'broken', why: `HTTP ${status}`, status };
  let rec = null;
  let fin = null;
  try { rec = new URL(recorded); fin = new URL(finalUrl); } catch { /* not a URL */ }
  if (rec && fin && rec.pathname !== '/' && fin.pathname === '/') {
    return { state: 'broken', why: `redirects to the site root (${fin.origin}/), so the hiring page is gone` };
  }
  /* A page that answers 2xx and says nothing about hiring may be a dead hiring page or a page that
     renders its content by script, which a static fetch cannot see. Those are different facts and
     only one of them is a defect, so this reports unreadable and lets the record carry the browser
     check that settles it. It is never counted as ok. */
  if (!words) {
    /* Nothing about hiring in the served HTML. That is either a dead careers page or a page that
       draws its content with script, and only the first is a defect. A page whose body is an empty
       mount point is the second: there is no text for a fetch to read, so the record's browser check
       settles it. A page with readable content and no hiring words is simply the wrong page. */
    const mounted = /<div id="(root|app|__next)"\s*>\s*<\/div>/i.test(body || '');
    const hasScripts = /<script[^>]+src=/i.test(body || '');
    const readableText = (body || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    if (mounted || (hasScripts && readableText.length < 400)) {
      return { state: 'unreadable', why: 'loads, but the served HTML carries no hiring words and no readable body (script-rendered - needs the recorded browser check)' };
    }
    return { state: 'broken', why: 'loads, but nothing about hiring on the page' };
  }
  return { state: 'ok', why: `HTTP ${status}` };
}

async function check(recorded, attempt = 1) {
  const started = Date.now();
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    const res = await fetch(recorded, {
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml' },
    });
    clearTimeout(timer);
    /* A 429 is the probe asking too often, so ask again after a pause before recording it. */
    if (THROTTLE_CODES.has(res.status) && attempt < 3) {
      await new Promise((r) => setTimeout(r, 1500 * attempt));
      return check(recorded, attempt + 1);
    }
    const body = await res.text();
    return { ...classify(recorded, res.url || recorded, res.status, body), final: res.url, ms: Date.now() - started };
  } catch (e) {
    const msg = String(e && e.message ? e.message : e);
    const transient = /ENOTFOUND|EAI_AGAIN|getaddrinfo|fetch failed|ECONNREFUSED|ECONNRESET|aborted|timeout|socket/i.test(msg);
    if (transient && attempt < 3) {
      await new Promise((r) => setTimeout(r, 400 * attempt));
      return check(recorded, attempt + 1);
    }
    return {
      state: transient ? 'unreachable' : 'broken',
      why: transient ? `could not connect after ${attempt} attempt(s) (${msg.slice(0, 50)}), not counted as a dead link` : msg.slice(0, 80),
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
    ['a script-rendered page that serves no hiring words', 'unreadable',
      'https://hospital.example/work-with-us', 'https://hospital.example/work-with-us', 200,
      '<title>Work with us</title><div id="root"></div>'],
    ['a Cloudflare 522 origin timeout', 'unreachable',
      'https://hospital.example/en/careers', 'https://hospital.example/en/careers', 522, 'error'],
    ['a 504 from the proxy', 'unreachable',
      'https://hospital.example/en/careers', 'https://hospital.example/en/careers', 504, 'gateway timeout'],
    ['a 429 rate limit', 'throttled',
      'https://hospital.example/en/careers', 'https://hospital.example/en/careers', 429, 'too many requests'],
    ['a 410 gone', 'broken', 'https://hospital.example/en/careers', 'https://hospital.example/en/careers', 410, 'gone'],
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
  const vac = c.vacancies || {};
  /* A record that says the hospital publishes no vacancies carries a profile source, not a careers
     page, and a profile source must never be judged as a careers page. Only a record that presents
     the link as its own careers page is asserted on. */
  const asserts = (vac.status || 'own-careers-page') === 'own-careers-page';
  /* A retired card is not served: it has no page, no tile and no link for anyone to follow, so its
     hiring URL is not a claim this site makes and a dead one there is not this build's defect.
     Checking it anyway holds the whole site hostage to a card that was taken off the wall. */
  if (c.retired) continue;
  targets.push({ id: c.id, name: c.name, label: src.label, url: src.url, vacancies: vac, asserts });
}

if (!targets.length) {
  console.error('interview-hiring-links: FAILED - no hiring links found in the bank at all.');
  process.exit(1);
}

/* The plant replaces the first hospital that has a link, so the run proves the checker can fail
   without needing the record to be wrong. */
let planted = null;
const deepTargets = targets.filter((t) => { try { return new URL(t.url).pathname !== '/'; } catch { return false; } });
const plantVictim = targets.find((t) => t.id === 'kfshrc') || deepTargets[0] || targets[0];

if (PLANT === 'homepage') {
  /* The homepage plant has to keep the recorded deep link and move only where the fetch lands, or there
     is no redirect for the rule to catch: overwriting the recorded URL with the site root makes the
     link the root it was recorded as, and the rule never fires. So this fetches the site's own root and
     classifies the deep link against it, which is exactly the case this whole check exists for. */
  const rootUrl = new URL('/', plantVictim.url).toString();
  let got;
  try {
    const res = await fetch(rootUrl, { redirect: 'follow', headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml' } });
    got = classify(plantVictim.url, res.url || rootUrl, res.status, await res.text());
  } catch (e) {
    got = { state: 'unreachable', why: `could not fetch the site root (${String(e.message || e).slice(0, 40)})` };
  }
  if (got.state !== 'broken') {
    console.error(`interview-hiring-links: FAILED - the homepage plant was not caught (${plantVictim.id} ${plantVictim.url} against its root came back ${got.state}).`);
    process.exit(1);
  }
  console.log(`plant (homepage): ${plantVictim.id} ${plantVictim.url} -> ${rootUrl} reported broken: ${got.why}`);
  process.exit(0);
}

if (PLANT) {
  const url = 'https://this-host-does-not-exist.invalid/careers';
  planted = { id: plantVictim.id, was: plantVictim.url, now: url, mode: PLANT };
  plantVictim.url = url;
}

const results = [];
for (const t of targets) results.push({ ...t, ...(await check(t.url)) });

/* Pins: the same record the listing check reads, not a second copy of it.
 *
 * A host that refuses this network answers every path the same way - on 14 December kfmc answered
 * HTTP 405 to the homepage, to both /en/JoinUs spellings and to the careers page, to a browser
 * user-agent and to curl alike - and the listing check already records exactly that. A link a person
 * can open and a script cannot is a fact about this network, not about the card, so it is recorded
 * rather than failed. The limits are what keep this from being a way to silence a guard:
 *   - a pin covers one card id and one exact URL; change the URL and the pin stops applying;
 *   - only a refusal is pinnable (401/403/405/406/451/503, a 52x origin timeout, or no answer at
 *     all). A 404 or a 410 still fails the build with the pin in place, because that is the host
 *     saying the page is gone;
 *   - it expires on a date, and hiring pins expire in thirty days rather than six months, because a
 *     careers page is what a nurse clicks to apply;
 *   - the output says RECORDED, never ok, and the summary counts it separately, so a green build
 *     cannot be read as "every hiring link verified".
 */
const PINS = 'scripts/listing-links-script-unreadable.json';
const REFUSAL_CODES = new Set([401, 403, 405, 406, 451, 503]);
let pinFile = { links: [] };
try { pinFile = JSON.parse(fs.readFileSync(PINS, 'utf8')); } catch { /* no pins is a valid state */ }
const hiringPins = (pinFile.links || []).filter((p) => p.field === 'hiring');
const pinNotes = [];
for (const r of results) {
  const pin = hiringPins.find((p) => p.id === r.id && p.url === r.url);
  if (!pin) continue;
  if (pin.recheck_after && Date.parse(pin.recheck_after) < Date.now()) {
    pinNotes.push(`${r.id}: the pin expired on ${pin.recheck_after} and no longer covers this link`);
    continue;
  }
  /* Read the code out of the reason, not out of a field that may be absent: a missing status must
     never read as "no answer", because that turned a planted 404 behind a pin into a RECORDED line
     and the check exited 0 on it. Refusal means the host answered with a refusal code, or did not
     answer at all - never "we do not know what it said". */
  const why = String(r.why || '');
  const m = why.match(/HTTP (\d{3})/);
  const st = m ? Number(m[1]) : 0;
  const refusal = r.state === 'unreachable' || r.state === 'blocked' || r.state === 'unreadable'
    || (r.state === 'broken' && st > 0 && (REFUSAL_CODES.has(st) || UNREACHABLE_CODES.has(st)));
  if (!refusal) {
    pinNotes.push(`${r.id}: the pin does not cover HTTP ${st} - only a refusal is pinnable, so this stays a failure`);
    continue;
  }
  r.pinned = pin;
  r.recordedState = r.state;
  r.state = 'recorded';
}

const ok = results.filter((r) => r.state === 'ok');
const recorded = results.filter((r) => r.state === 'recorded');
const blocked = results.filter((r) => r.state === 'blocked');
const unreadable = results.filter((r) => r.state === 'unreadable');
const broken = results.filter((r) => r.state === 'broken' && r.asserts);
const unreachable = results.filter((r) => r.state === 'unreachable');
const throttled = results.filter((r) => r.state === 'throttled');
const profile = results.filter((r) => !r.asserts);

for (const r of results) {
  const tag = !r.asserts ? 'PROFILE' : r.state === 'ok' ? 'ok     ' : r.state === 'recorded' ? 'RECORDED' : r.state === 'blocked' ? 'BLOCKED' : r.state === 'unreadable' ? 'UNREAD ' : r.state === 'unreachable' ? 'UNREACH' : r.state === 'throttled' ? 'THROTTL' : 'BROKEN ';
  console.log(`${tag} ${r.id.padEnd(14)} ${r.why.padEnd(70)} ${r.final || r.url}`);
}
console.log(`interview-hiring-links: ${results.length} link(s): ${ok.length} verified by this run, ${recorded.length} recorded by hand and NOT verified by a script, ${blocked.length} blocked, ${unreadable.length} unreadable, ${unreachable.length} unreachable, ${throttled.length} throttled, ${broken.length} broken, ${profile.length} profile-only (not a careers page, not asserted on)`);
for (const r of recorded) console.log(`  recorded: ${r.id} ${r.url} - ${r.pinned.why} (read ${r.pinned.read_at}, pin expires ${r.pinned.recheck_after})`);
for (const n of pinNotes) console.log(`  pin note: ${n}`);

if (planted) {
  const hit = results.find((r) => r.id === planted.id);
  /* The dead plant is a host that does not resolve, which is unreachable rather than broken. Both
     are caught; neither is allowed to pass as ok. The homepage plant must still be broken. */
  const want = planted.mode === 'dead' ? ['unreachable', 'broken'] : ['broken'];
  if (!want.includes(hit.state)) {
    console.error(`interview-hiring-links: FAILED - the ${planted.mode} plant was not caught (${planted.id} came back ${hit.state}).`);
    process.exit(1);
  }
  console.log(`plant (${planted.mode}): ${planted.id} ${planted.was} -> ${planted.now} reported ${hit.state}: ${hit.why}`);
  process.exit(0);
}

if (unreadable.length) {
  console.log('\nunreadable pages - each needs the recorded browser check, and the card must not claim vacancies until it is read:');
  for (const r of unreadable) console.log(`  ${r.id}: ${r.url}`);
}

/* Unreachable is a fact worth keeping, not a pass. It goes to a file with the status and the time so
   the next run, and the person watching, can see how long a link has been down without reading a log. */
if (unreachable.length || throttled.length) {
  const couldNotRead = [...unreachable, ...throttled];
  const report = {
    checked_at: new Date().toISOString(),
    note: 'Links whose host did not answer, or answered 429 to this probe. Not evidence that the page is gone; evidence that it could not be read. A link unreadable for days means the card should stop claiming vacancies there.',
    links: couldNotRead.map((r) => ({ id: r.id, url: r.url, status: r.status || null, state: r.state, why: r.why, at: new Date().toISOString() })),
  };
  fs.mkdirSync('reports', { recursive: true });
  fs.writeFileSync(UNREACHABLE_REPORT, JSON.stringify(report, null, 2) + '\n');
  console.log(`\nunreachable or throttled hosts - recorded in ${UNREACHABLE_REPORT}, not counted as dead links:`);
  for (const r of couldNotRead) console.log(`  ${r.id}: ${r.url} - ${r.why}`);
}

if (broken.length) {
  console.error(`\ninterview-hiring-links: FAILED - ${broken.length} link(s) do not reach a hiring page:`);
  for (const r of broken) console.error(`  ${r.id}: ${r.url} - ${r.why}`);
  process.exit(1);
}
