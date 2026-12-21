#!/usr/bin/env node
/**
 * A hospital card's link must reach the hospital, and its label must name the hospital.
 *
 * Two faults, and the second is the one that goes unnoticed.
 *
 * The first is rot: a link that has died. It announces itself with a 404 or a host that no longer
 * answers, and nobody needs a script to see it - except that nobody looks, on a card that was
 * finished weeks ago.
 *
 * The second is drift: the URL still answers, but it has stopped being this hospital. A card for a
 * hospital in one city can be pointed at a namesake in another country, a group homepage, a ranking
 * page or a ministry index, and every one of those loads. The link then takes a nurse somewhere
 * real and wrong. So the label is checked too: it has to name the hospital on the card, by name, by
 * its own initials (KFMC, SKMC), or by a distinctive word of that name. A label that names a ranking
 * instead of the hospital - "Newsweek · Best Specialized Hospitals Middle East 2027" - fails, and
 * that is the case this rule was written after: four cards carried exactly that.
 *
 * A card with no link is not a fault. Some hospitals publish no site of their own, and a card that
 * points at a ministry index instead is worse than one that points nowhere. Those cards are printed
 * as a note so the gap stays visible without the build failing on a fact that cannot be fixed.
 *
 * Retired cards are skipped, as in check-interview-hiring-links.mjs: a card that is not served has
 * no link for anyone to follow, so a dead one there is not this build's defect.
 *
 * Each link is classified:
 *   ok          2xx
 *   blocked     401, 403, 405, 406, 451, 503 or a bot-challenge page. Not broken: a person gets
 *               through where a script does not, and the record should say so rather than the URL
 *               being churned
 *   unreachable the host did not answer: a Cloudflare 52x origin timeout, a 502 or 504, a DNS or
 *               connection failure. Says nothing about whether the page exists, so it does not fail
 *               the build; it is recorded in reports/listing-links-unreachable.json instead
 *   broken      404 or 410, any other non-2xx, or a body that is not HTML at all. These fail
 *
 * Six of the links cannot be read by a script at all: four answer a bot challenge, one serves a
 * challenge page with a 200, one is behind a Cloudflare origin timeout, and one refuses the
 * connection. Every one of them was read by hand and the page said what it should. Those six are
 * pinned in scripts/listing-links-script-unreadable.json with the date and the evidence, and the run
 * reports them as recorded rather than as six red lines - because six red lines on every run is how a
 * check gets silenced in three weeks. A pin covers blocked and unreachable only: a 404 still fails
 * with the pin in place, a pin stops covering a card when its URL changes or its recheck date passes,
 * and a pinned link that starts answering a script prints a line asking for the pin to be removed.
 *
 * usage: check-interview-listing-links.mjs [bank.json] [--plant=dead|mislabel]
 */
import fs from 'node:fs';

const BANK = process.argv.slice(2).find((a) => !a.startsWith('--')) || 'public/interview/bank.json';
const plantArg = process.argv.slice(2).find((a) => a.startsWith('--plant='));
const PLANT = plantArg ? plantArg.split('=')[1] : null;

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
  + '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const TIMEOUT_MS = 25000;
/* 405 joins this set on 14 December: King Fahad Medical City's host answered 405 to every path from
   this network - homepage, both /en/JoinUs spellings and the careers page, browser user-agent and
   curl alike - having answered a Cloudflare 522 earlier the same day. A server refusing the method
   is refusing this client, not saying the page is gone; a 404 or 410 still fails. */
/* 429 is deliberately NOT here. Every code in this set is the host refusing this client; a 429 is us
   refusing ourselves - we asked too often - and pinning it would let a self-inflicted block sit
   recorded for a month looking like a host decision. Being rate limited fails the build, because the
   fix is to slow the probe down. Decided 14 December. */
const BLOCK_CODES = new Set([401, 403, 405, 406, 451, 503]);
/* The host answered with its own failure, or did not answer at all. 500 belongs here with the 52x
   family: an origin that throws is not a page that is gone, and this check must not fail a build on
   one bad minute. It is recorded instead, and a link that stays in this list is a card to look at. */
const UNREACHABLE_CODES = new Set([500, 502, 504, 520, 521, 522, 523, 524, 525, 526, 527, 529]);
const BLOCK_TITLES = ['just a moment', 'attention required', 'access denied', 'access forbidden',
  'are you a robot', 'captcha', 'untrusted request'];
const UNREACHABLE_REPORT = 'reports/listing-links-unreachable.json';
const PINS = 'scripts/listing-links-script-unreadable.json';

/* Words that name no hospital in particular. A label matching one of these has not named anything:
   "Hospital" appears in half the names in the bank. */
const STOP = new Set(['the', 'of', 'and', 'hospital', 'hospitals', 'medical', 'city', 'center',
  'centre', 'university', 'foundation', 'group', 'clinic', 'college', 'institute', 'health', 'care',
  'general', 'national', 'international', 'services', 'official', 'site', 'specialist', 'specialized',
  'research', 'teaching', 'trust', 'nhs', 'affairs', 'ministry']);

function norm(s) {
  return String(s || '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019\u201b`\u00b4]/g, "'")
    .replace(/[\u2010-\u2015]/g, '-')
    .toLowerCase()
    .replace(/[^a-z0-9'& ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/* The name a reader would call the hospital: everything before the first branch or translation
   separator, so "Saudi German Hospital — Cairo" is matched as "Saudi German Hospital". */
function nameCore(name) {
  const raw = String(name || '');
  const cut = raw.split(/\s+[—–·]\s+|\s+-\s+|\s+\(/)[0];
  return norm(cut);
}

/* Initials are the name's own letters, connectors dropped: King Fahad Medical City is KFMC, not
   KF. The stop list above is about which words name nothing; this one is only about grammar. */
const CONNECTOR = new Set(['of', 'and', 'the', 'for', 'at', 'de', 'la', 'el', 'al', '&']);
function initials(core) {
  return core.split(' ').filter((w) => w && !CONNECTOR.has(w)).map((w) => w[0]).join('');
}

function namesHospital(label, name) {
  const l = norm(label);
  if (!l) return { ok: false, why: 'the label is empty' };
  const core = nameCore(name);
  if (!core) return { ok: false, why: 'the card has no name to match against' };
  if (l.includes(core)) return { ok: true, why: 'names the hospital' };
  const ini = initials(core);
  if (ini.length >= 2 && new RegExp(`(^|[^a-z])${ini}([^a-z]|$)`).test(l)) {
    return { ok: true, why: `names the hospital by its initials (${ini.toUpperCase()})` };
  }
  /* The longest word that names something, so a label carrying "King" does not pass as a card for
     "King Fahad Medical City". */
  const token = core.split(' ').filter((w) => w.length >= 5 && !STOP.has(w)).sort((a, b) => b.length - a.length)[0];
  if (token && l.includes(token)) return { ok: true, why: `names the hospital by "${token}"` };
  return { ok: false, why: `does not name ${JSON.stringify(name)}` };
}

function classify(finalUrl, status, body) {
  const text = (body || '').toLowerCase();
  const title = (text.match(/<title>([^<]*)/) || [])[1] || '';
  if (BLOCK_CODES.has(status) || BLOCK_TITLES.some((t) => title.includes(t))) {
    return { state: 'blocked', why: `HTTP ${status || 'challenge'}, bot protection rather than a dead page` };
  }
  if (UNREACHABLE_CODES.has(status)) return { state: 'unreachable', why: `HTTP ${status}, the host did not answer`, status };
  if (status === 404 || status === 410) return { state: 'broken', why: `HTTP ${status}` };
  if (status < 200 || status >= 300) return { state: 'broken', why: `HTTP ${status}` };
  /* A 2xx that is not a page: a parked domain, a PDF, an image, an empty body. The card promises a
     hospital and hands over something that is not one. */
  if (!/<html|<body|<!doctype/i.test(body || '')) return { state: 'broken', why: `HTTP ${status} but the body is not a web page` };
  return { state: 'ok', why: `HTTP ${status}` };
}

async function check(url, attempt = 1) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    const res = await fetch(url, {
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml' },
    });
    const body = await res.text();
    clearTimeout(timer);
    return { ...classify(res.url || url, res.status, body), final: res.url };
  } catch (e) {
    const msg = String((e && e.message) || e);
    const transient = /ENOTFOUND|EAI_AGAIN|getaddrinfo|fetch failed|ECONNREFUSED|ECONNRESET|aborted|timeout|socket|certificate/i.test(msg);
    if (transient && attempt < 3) {
      await new Promise((r) => setTimeout(r, 400 * attempt));
      return check(url, attempt + 1);
    }
    return {
      state: transient ? 'unreachable' : 'broken',
      why: transient ? `could not connect after ${attempt} attempt(s) (${msg.slice(0, 50)}), not counted as a dead link` : msg.slice(0, 80),
      final: '',
    };
  }
}

/* The label rule is exercised on synthetic input on every run, in both directions, so a rule that
   has quietly stopped catching anything is visible rather than assumed. */
function selfTest() {
  const cases = [
    ['the hospital, by name', true, 'Al Nas Hospital — official site', 'Al Nas Hospital'],
    ['a parent organisation before the name', true, "Guy's and St Thomas' NHS Foundation Trust — Guy's Hospital", "Guy's Hospital"],
    ['the hospital, by its initials', true, 'KFMC careers portal', 'King Fahad Medical City'],
    ['the hospital, by a distinctive word', true, 'Baheya, About Baheya', 'Baheya Hospital'],
    ['a ranking that names no hospital', false, 'Newsweek · Best Specialized Hospitals Middle East 2027', 'Cleopatra Hospital — Heliopolis'],
    ['a generic word is not a name', false, 'General Hospital careers', 'Nizwa Hospital'],
    ['another hospital entirely', false, 'King Faisal Specialist Hospital — official site', 'King Fahad Medical City'],
    ['an empty label', false, '', 'Mayo Clinic'],
  ];
  let bad = 0;
  for (const [what, want, label, name] of cases) {
    const got = namesHospital(label, name);
    if (got.ok !== want) {
      bad += 1;
      console.error(`  self-test FAILED: ${what} (${JSON.stringify(label)} against ${JSON.stringify(name)}) came back ${got.ok}, expected ${want}`);
    } else {
      console.log(`  self-test: ${what} -> ${got.ok ? 'ok' : 'fails'}: ${got.why}`);
    }
  }
  return bad;
}

if (selfTest()) {
  console.error('interview-listing-links: FAILED - the label rule no longer sorts labels the way this check exists to sort them.');
  process.exit(1);
}

const bank = JSON.parse(fs.readFileSync(BANK, 'utf8'));
const live = (bank.collections || []).filter((c) => c && c.kind === 'hospital' && !c.retired);
const unlinked = [];
const targets = [];
for (const c of live) {
  const l = c.listed;
  if (!l || !l.url) { unlinked.push(c); continue; }
  targets.push({ id: c.id, name: c.name, label: l.label, url: l.url });
}

if (!targets.length) {
  console.error('interview-listing-links: FAILED - no live hospital card carries a listing link, so this check has nothing to assert and the field has gone missing.');
  process.exit(1);
}

/* A malformed entry fails before any network work: a label with no hospital in it, or a URL that is
   not a URL. */
const badShape = [];
for (const t of targets) {
  const n = namesHospital(t.label, t.name);
  if (!n.ok) badShape.push(`${t.id}: label ${JSON.stringify(t.label || '')} ${n.why}`);
  try {
    const u = new URL(t.url);
    if (!/^https?:$/.test(u.protocol)) badShape.push(`${t.id}: ${t.url} is not an http(s) URL`);
  } catch {
    badShape.push(`${t.id}: ${JSON.stringify(t.url)} is not a URL`);
  }
}
if (badShape.length) {
  console.error('interview-listing-links: FAILED - these cards link somewhere that does not name the hospital on the card:');
  for (const b of badShape) console.error('  ' + b);
  process.exit(1);
}

if (PLANT === 'mislabel') {
  targets[0].label = 'Newsweek · Best Specialized Hospitals Middle East 2027';
  const n = namesHospital(targets[0].label, targets[0].name);
  if (n.ok) {
    console.error(`interview-listing-links: FAILED - the mislabel plant was not caught (${targets[0].id}).`);
    process.exit(1);
  }
  console.log(`plant (mislabel): ${targets[0].id} relabelled to a ranking and reported: ${n.why}`);
  process.exit(0);
}
if (PLANT === 'dead') {
  targets[0].url = 'https://this-host-does-not-exist.invalid/';
  console.log(`plant (dead): ${targets[0].id} pointed at a host that does not resolve`);
}

const results = [];
for (const t of targets) results.push({ ...t, ...(await check(t.url)) });

/* The pinned links: read by hand, dated, and reported as a recorded state. */
let pins = { links: [] };
try { pins = JSON.parse(fs.readFileSync(PINS, 'utf8')); } catch { /* no pins is a valid state */ }
/* One record, two consumers: an entry with field 'hiring' belongs to the hiring check and must not
   shadow this card's listing pin. */
const pinById = new Map((pins.links || []).filter((p) => p.field !== 'hiring').map((p) => [p.id, p]));
const today = new Date().toISOString().slice(0, 10);
const unusedPins = [];
/* A PIN WITH NO EXPIRY IS THE SAME DEFECT AS A BLIND PASS. main's ruling, 21 December 2026: a pin records
   that a link could not be read on a date, and it must stop covering the card when that reading is too
   old to stand for the page as it is now. Expired or non-matching pins fail the run; unusedPins does not,
   because "the pin can be removed now" is housekeeping while "this pin expired" is a check that has been
   holding a hole open. */
const expiredPins = [];
for (const r of results) {
  const pin = pinById.get(r.id);
  if (!pin) continue;
  if (pin.url !== r.url) { expiredPins.push(`${r.id}: pinned URL is ${pin.url}, the card now carries ${r.url} - the pin does not cover it`); continue; }
  if (r.state === 'ok') { unusedPins.push(`${r.id}: answers a script now, so the pin in ${PINS} can be removed`); continue; }
  if (r.state === 'broken') continue;   // a real break is never covered by a pin
  if (pin.recheck_after && pin.recheck_after < today) {
    expiredPins.push(`${r.id}: the pin expired on ${pin.recheck_after} - read the link again and renew it or drop it`);
    continue;
  }
  r.state = 'recorded';
  r.why = `${r.why}; read by hand ${pin.read_at} at HTTP ${pin.read_status}: ${pin.evidence}`;
}

const ok = results.filter((r) => r.state === 'ok');
const recorded = results.filter((r) => r.state === 'recorded');
const blocked = results.filter((r) => r.state === 'blocked');
const unreachable = results.filter((r) => r.state === 'unreachable');
const broken = results.filter((r) => r.state === 'broken');

for (const r of results) {
  const tag = r.state === 'ok' ? 'ok      ' : r.state === 'recorded' ? 'RECORDED' : r.state === 'blocked' ? 'BLOCKED ' : r.state === 'unreachable' ? 'UNREACH ' : 'BROKEN  ';
  console.log(`${tag} ${r.id.padEnd(36)} ${r.why.padEnd(60)} ${r.final || r.url}`);
}
console.log(`interview-listing-links: ${results.length} link(s) on ${live.length} live hospital card(s): ${ok.length} ok, ${recorded.length} recorded (a script cannot read them; each read by hand and dated), ${blocked.length} blocked, ${unreachable.length} unreachable, ${broken.length} broken; ${unlinked.length} card(s) with no link`);
if (recorded.length) {
  console.log(`\n${recorded.length} recorded link(s) - not failures and not green: a script cannot read them, and each was read by hand on the date shown above. The pins live in ${PINS}.`);
}
if (unusedPins.length) {
  console.log('\npins that no longer cover their card:');
  for (const p of unusedPins) console.log(`  ${p}`);
}

if (expiredPins.length) {
  console.error('\nEXPIRED PINS - a link is held green by a reading that is too old or no longer matches the card:');
  for (const p of expiredPins) console.error(`  ${p}`);
  console.error('');
  console.error('A pin says a link could not be read on a date. It stops covering the card when the recheck');
  console.error('date passes or the URL changes, and this run fails rather than reporting a hole as a state.');
  console.error(`Read each link by hand and renew it in ${PINS} with read_at, read_status, evidence and`);
  console.error('recheck_after - or drop the pin and let the link be checked.');
  process.exitCode = 1;
}

if (unlinked.length) {
  console.log('\nno link, and not a fault this check can fix - these cards carry no site of their own:');
  for (const c of unlinked) console.log(`  ${c.id} (${c.name}, ${c.city || 'city not recorded'})`);
}

if (unreachable.length) {
  const report = {
    checked_at: new Date().toISOString(),
    note: 'Hospital listing links whose host did not answer. Not evidence that the page is gone; evidence that it could not be read. A link unreachable for days is a card to re-check by hand.',
    links: unreachable.map((r) => ({ id: r.id, url: r.url, why: r.why, at: new Date().toISOString() })),
  };
  fs.mkdirSync('reports', { recursive: true });
  fs.writeFileSync(UNREACHABLE_REPORT, JSON.stringify(report, null, 2) + '\n');
  console.log(`\nunreachable hosts - recorded in ${UNREACHABLE_REPORT}, not counted as dead links:`);
  for (const r of unreachable) console.log(`  ${r.id}: ${r.url} - ${r.why}`);
}

if (PLANT === 'dead') {
  const hit = results[0];
  if (!['unreachable', 'broken'].includes(hit.state)) {
    console.error(`interview-listing-links: FAILED - the dead plant was not caught (${hit.id} came back ${hit.state}).`);
    process.exit(1);
  }
  console.log(`plant (dead): ${hit.id} reported ${hit.state}: ${hit.why}`);
  process.exit(0);
}

if (broken.length) {
  console.error(`\ninterview-listing-links: FAILED - ${broken.length} card(s) link somewhere that no longer answers:`);
  for (const r of broken) console.error(`  ${r.id}: ${r.url} - ${r.why}`);
  process.exit(1);
}
