#!/usr/bin/env node
// DID THE PAGES PHASE EVER RUN?
//
// The check that was still a person on 30 December 2026. A publish runs two halves: it writes the
// build (build-id.json, the assets) and then the pages that name those assets. A publish that stops
// between them leaves build-id naming a bundle the pages do not load - the stamp says the fix is
// live and the reader is on the generation before it. That was written down in 6ffe5edca and then
// caught by the guardian BY HAND every fire, which means it was caught when someone was looking and
// missed when nobody was. Same shape as the rest of that week: a check that is a person.
//
// So this reads ONE host, from its SERVED bytes, and asks whether the page and the stamp agree:
//   the entry chunk the served HTML names      (what a reader's browser will fetch)
//   the entry chunk build-id.json says is live (what the build produced)
// When they differ there are exactly two explanations, and the whole value of this instrument is
// telling them apart:
//   IN FLIGHT - a publish is running, the pages half has not landed yet. Quiet. This is the false
//               positive that would get the instrument ignored: on 30 December at 09:25Z github.io's
//               stamp already named CBi_BWPs while the HTML still named CD0MDwQY, and at 09:24:35Z
//               the HTML's last-modified moved and it named CBi_BWPs. Nothing was broken.
//   DIED      - the pages half never came. Refuse, and name both entries and both times.
// The discriminator is the same one the publish lock already makes: a live lock, or a stamp young
// enough that its publish could still be running, means in flight; a stale lock and an old stamp
// mean the publish died between the phases.
//
// Usage: node scripts/check-phase-stop.mjs --host https://nursegulf.pages.dev
//        node scripts/check-phase-stop.mjs --self-test
//        --grace 1800        seconds a stamp stays "could still be publishing"
//        --lock-file <path>  default /tmp/nursegulf-publish.lock (mtime is the lock's age)
//        --max-lock-age 1800 a lock older than this is stale: nobody is holding it
//        --page /            the served page whose entry is judged
// Exit 0 = agrees, or is legitimately in flight. Exit 1 = the pages phase did not run. Exit 2 = a
// NOT-RUN: something could not be read, and an unreadable host is not a passing one.
import fs from 'node:fs';

const ENTRY = /assets\/index-[A-Za-z0-9_-]+\.js/g;

export function entryOf(html) {
  const found = new Set(html.match(ENTRY) || []);
  // A page naming two different entries is not a page this check can judge: the reader loads one.
  return found.size === 1 ? [...found][0] : found.size === 0 ? null : { ambiguous: [...found] };
}

/* The verdict, with no network in it, so the self-test can plant every case. */
export function judge({ host, html, htmlLastModified, stamp, now, lockAge, grace, maxLockAge }) {
  const said = (t) => ({ verdict: t });

  if (html == null) return { verdict: 'not-run', line: `${host}: NOT-RUN the page could not be read, so nothing was compared` };
  if (stamp == null) return { verdict: 'not-run', line: `${host}: NOT-RUN build-id.json could not be read, so there is nothing to compare the page against` };
  const entry = entryOf(html);
  if (entry == null) return { verdict: 'not-run', line: `${host}: NOT-RUN the page names no entry chunk this check can read` };
  if (typeof entry === 'object') return { verdict: 'not-run', line: `${host}: NOT-RUN the page names ${entry.ambiguous.length} different entry chunks (${entry.ambiguous.join(', ')}), so which one a reader loads is unknown` };
  if (!stamp.entry_name) return { verdict: 'not-run', line: `${host}: NOT-RUN build-id.json names no entry` };
  if (!stamp.built_at) return { verdict: 'not-run', line: `${host}: NOT-RUN build-id.json carries no built_at, so its age cannot be known` };

  const builtAt = Date.parse(stamp.built_at);
  if (Number.isNaN(builtAt)) return { verdict: 'not-run', line: `${host}: NOT-RUN build-id.json built_at "${stamp.built_at}" is not a time` };
  const stampAge = Math.round((now - builtAt) / 1000);
  const htmlTime = htmlLastModified ? Date.parse(htmlLastModified) : NaN;

  if (entry === stamp.entry_name) {
    return { verdict: 'ok', line: `${host}: ok the page names the entry the stamp names - ${entry}${Number.isNaN(htmlTime) ? '' : `, page last-modified ${new Date(htmlTime).toISOString()}`}` };
  }

  const liveLock = typeof lockAge === 'number' && lockAge >= 0 && lockAge < maxLockAge;
  const young = stampAge >= 0 && stampAge < grace;
  const why = liveLock ? `a publish lock is live (${lockAge}s old)` : young ? `the stamp is ${stampAge}s old, inside the ${grace}s a publish may take` : null;

  if (why) {
    return {
      verdict: 'in-flight',
      line: `${host}: ok IN FLIGHT the page names ${entry} and the stamp names ${stamp.entry_name} - ${why}, so the pages half has not landed yet; this is quiet by design and it will be a refusal if it is still true when the lock is gone and the stamp is older than ${grace}s`,
    };
  }
  return {
    verdict: 'died',
    line: `${host}: FAIL THE PAGES PHASE DID NOT RUN - the page names ${entry} and the stamp names ${stamp.entry_name}; the stamp is ${stampAge}s old (built ${stamp.built_at}) and ${typeof lockAge === 'number' ? `the lock is ${lockAge}s old, past ${maxLockAge}s` : 'no publish lock was found'}, so no publish is running and the pages half never came${Number.isNaN(htmlTime) ? '' : `; the page's last-modified is ${new Date(htmlTime).toISOString()}`}`,
  };
}

function selfTest() {
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail: detail || '' });
  const H = 'https://example.test';
  const now = Date.parse('2026-12-30T10:00:00Z');
  const base = { grace: 1800, maxLockAge: 1800, now };
  const page = (e) => `<!doctype html><script type="module" crossorigin src="/${e}"></script>`;
  const stamp = (e, at) => ({ entry_name: e, built_at: at });

  // 1. The ordinary case: page and stamp name the same bundle.
  const agree = judge({ ...base, host: H, html: page('assets/index-AAA.js'), htmlLastModified: 'Wed, 30 Dec 2026 09:00:00 GMT', stamp: stamp('assets/index-AAA.js', '2026-12-30T08:59:00Z'), lockAge: null });
  check('a page naming the entry the stamp names passes', agree.verdict === 'ok', agree.line);

  // 2. THE PLANTED DEAD PUBLISH: the stamp moved to a newer bundle, the page never did, the stamp is
  //    hours old and no lock is held. This is the defect the guardian was catching by hand.
  const died = judge({ ...base, host: H, html: page('assets/index-OLD.js'), htmlLastModified: 'Wed, 30 Dec 2026 06:00:00 GMT', stamp: stamp('assets/index-NEW.js', '2026-12-30T07:00:00Z'), lockAge: null });
  check('a stamp three hours ahead of the page with no lock is REFUSED as a dead publish',
    died.verdict === 'died' && /index-OLD/.test(died.line) && /index-NEW/.test(died.line) && /10800s old/.test(died.line), died.line);

  // 3. THE FALSE POSITIVE THAT WOULD GET IT IGNORED: the same divergence minutes after the stamp was
  //    written, which is a publish in flight. It must be quiet, and it must SAY it is in flight.
  const flying = judge({ ...base, host: H, html: page('assets/index-OLD.js'), htmlLastModified: 'Wed, 30 Dec 2026 09:56:00 GMT', stamp: stamp('assets/index-NEW.js', '2026-12-30T09:57:00Z'), lockAge: 120 });
  check('the same divergence inside the grace window is quiet and names itself as in flight',
    flying.verdict === 'in-flight' && /IN FLIGHT/.test(flying.line), flying.line);

  // 4. A live lock alone is enough, even with an old stamp: a slow publish is still a publish.
  const slow = judge({ ...base, host: H, html: page('assets/index-OLD.js'), htmlLastModified: 'Wed, 30 Dec 2026 06:00:00 GMT', stamp: stamp('assets/index-NEW.js', '2026-12-30T07:00:00Z'), lockAge: 600 });
  check('a live lock keeps an old divergence quiet', slow.verdict === 'in-flight' && /lock is live/.test(slow.line), slow.line);

  // 5. A stale lock does NOT excuse an old divergence - that is a killed publish, which is the case
  //    the lock's own age bound exists for.
  const killed = judge({ ...base, host: H, html: page('assets/index-OLD.js'), htmlLastModified: 'Wed, 30 Dec 2026 06:00:00 GMT', stamp: stamp('assets/index-NEW.js', '2026-12-30T07:00:00Z'), lockAge: 9000 });
  check('a stale lock with an old divergence is still refused', killed.verdict === 'died' && /9000s old/.test(killed.line), killed.line);

  // 6-9. NOT-RUN is never a pass.
  const noPage = judge({ ...base, host: H, html: null, stamp: stamp('assets/index-NEW.js', '2026-12-30T07:00:00Z'), lockAge: null });
  check('an unreadable page is a NOT-RUN, not a pass', noPage.verdict === 'not-run', noPage.line);
  const noStamp = judge({ ...base, host: H, html: page('assets/index-OLD.js'), stamp: null, lockAge: null });
  check('an unreadable stamp is a NOT-RUN', noStamp.verdict === 'not-run', noStamp.line);
  const noEntry = judge({ ...base, host: H, html: '<p>no script here</p>', stamp: stamp('assets/index-NEW.js', '2026-12-30T07:00:00Z'), lockAge: null });
  check('a page naming no entry is a NOT-RUN', noEntry.verdict === 'not-run' && /names no entry/.test(noEntry.line), noEntry.line);
  const twoEntries = judge({ ...base, host: H, html: page('assets/index-AAA.js') + page('assets/index-BBB.js'), stamp: stamp('assets/index-AAA.js', '2026-12-30T07:00:00Z'), lockAge: null });
  check('a page naming two entries is a NOT-RUN rather than a guess', twoEntries.verdict === 'not-run' && /2 different/.test(twoEntries.line), twoEntries.line);
  const badStamp = judge({ ...base, host: H, html: page('assets/index-OLD.js'), stamp: { entry_name: 'assets/index-NEW.js', built_at: 'yesterday' }, lockAge: null });
  check('a stamp whose built_at is not a time is a NOT-RUN', badStamp.verdict === 'not-run', badStamp.line);

  for (const r of results) console.log(` ${r.ok ? 'PASS' : 'FAIL'} ${r.name}${r.detail ? '  ' + r.detail : ''}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(`self-test: ${failed ? 'FAIL' : 'PASS'}`);
  return failed ? 1 : 0;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) return selfTest();
  const flag = (name, dflt) => { const i = args.indexOf('--' + name); return i === -1 ? dflt : args[i + 1]; };
  const host = flag('host');
  if (!host) { console.error('usage: check-phase-stop.mjs --host <base url> | --self-test'); return 2; }
  const base = host.replace(/\/+$/, '');
  const page = flag('page', '/');
  const grace = Number(flag('grace', 1800));
  const maxLockAge = Number(flag('max-lock-age', 1800));
  const lockFile = flag('lock-file', '/tmp/nursegulf-publish.lock');

  const get = async (path) => {
    try {
      const res = await fetch(base + path, { redirect: 'follow' });
      if (!res.ok) return null;
      return { body: path.endsWith('.json') ? await res.json() : await res.text(), lastModified: res.headers.get('last-modified') };
    } catch { return null; }
  };

  let lockAge = null;
  try { lockAge = Math.round((Date.now() - fs.statSync(lockFile).mtimeMs) / 1000); } catch { lockAge = null; }

  const p = await get(page);
  const s = await get('/build-id.json');
  const verdict = judge({
    host: base, html: p ? p.body : null, htmlLastModified: p ? p.lastModified : null,
    stamp: s ? s.body : null, now: Date.now(), lockAge, grace, maxLockAge,
  });
  console.log(verdict.line);
  return verdict.verdict === 'died' || verdict.verdict === 'not-run' ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then((code) => process.exit(code));
}
