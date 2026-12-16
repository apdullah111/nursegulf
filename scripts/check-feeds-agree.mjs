#!/usr/bin/env node
// Do the two hosts serve the same feed?
//
// The hosts are supposed to differ on exactly one line, and it is now build_at: each build records
// the clock it ran at, so github.io's and pages.dev's differ by however long passed between them.
// Until 13 December the field was generated_at, because the build rewrote it on the shipped copy;
// that made pages.dev's stamp a build clock rather than a sweep and made the served check on that
// host unable to see a stale feed. scripts/stamp-feeds.mjs now writes build_at and leaves
// generated_at to the collector, so the two hosts agree on the sweep and differ only on the build.
// Both fields are host-owned: one is the collector's and identical by design, the other is the
// build's and different by design. Comparing sizes or bytes across hosts reports a difference that
// is correct and has to be explained away every time, which is how a real difference gets waved
// through with it, so the assertion is content: same rows, same values, with the host-owned stamps
// excluded. A host that is a generation behind shows up as a content difference, not a number.
//
// 16 DECEMBER, main's ruling: the two hosts are not expected to be level between publishes.
// github.io serves main directly and picks up a collector's refresh the moment it lands; cf-root
// only receives a feed when a publish carries it. That is a property of the arrangement, not a
// fault, so the check no longer measures one host against the other. It measures each host against
// the clock: a host whose served feed is older than STALE_BOUND_MIN fails, and a host that is a
// generation behind passes while it is inside that bound. Host-to-host content equality is still
// asserted whenever both hosts name the same generation, because that is the case where a
// difference cannot be a queue. The page each host serves states the generation it holds, read at
// runtime from the feed itself, so a reader is told the age of what they are looking at.
//
// Usage: node scripts/check-feeds-agree.mjs [--verbose]
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const argOf = (n) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : null; };
const FIXTURE_A = argOf('fixture-a');
const FIXTURE_B = argOf('fixture-b');

const HOSTS = [
  ['github.io', 'https://apdullah111.github.io/nursegulf'],
  ['pages.dev', 'https://nursegulf.pages.dev'],
];
const FEEDS = ['courses', 'events', 'scholarships', 'jobs', 'bank'];
const verbose = process.argv.includes('--verbose');
const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);

// the fields a host legitimately owns: the collector's sweep stamp, and the clock of the build that
// shipped the file. The first is equal on both hosts by design, the second different by design.
const HOST_OWNED = ['generated_at', 'build_at'];

/* A feed's `sweep` block carries two things that are stamps rather than content: `at`, the moment the
   sweep that produced this file ran, and `previous`, the sweep before it. The scheduled refresher
   writes main and cf-root only receives a feed when a publish carries it, so between publishes
   github.io's sweep is one generation ahead of pages.dev's while every row is identical - which is
   what this instrument reported at 13:31 on 13 December (both hosts 102,201 bytes, same 42 entries,
   sweep.at 11:24:22Z against 11:06:27Z). Those two fields are excluded; every count inside the block
   is still compared, so a sweep that disagrees about what it found still fails. */
const STAMP_IN_SWEEP = ['at', 'previous'];

/* The `verification` block carries the same shape of stamp: `at` is the moment the verification run
   that produced this file ran. On 13 December at 14:32 the instrument reported the courses feed as a
   content difference between the hosts; the two files were the same 380,981 bytes, the same 119 rows
   and the same 100 ok / 19 blocked / 0 gone / 0 unreachable, and the only field that differed was
   verification.at (14:04:28+02:00 against 13:07:08+02:00). Every count in the block is still
   compared, so a verification run that disagrees about what it found still fails. */
const STAMP_IN_VERIFICATION = ['at'];

const canon = (j) => {
  const copy = { ...j };
  for (const k of HOST_OWNED) delete copy[k];
  if (copy.sweep && typeof copy.sweep === 'object' && !Array.isArray(copy.sweep)) {
    copy.sweep = { ...copy.sweep };
    for (const k of STAMP_IN_SWEEP) delete copy.sweep[k];
  }
  if (copy.verification && typeof copy.verification === 'object' && !Array.isArray(copy.verification)) {
    copy.verification = { ...copy.verification };
    for (const k of STAMP_IN_VERIFICATION) delete copy.verification[k];
  }
  return JSON.stringify(copy);
};

/* The proof that canon() can still tell a stamp from content: two files that differ only in a stamp
   must compare equal, and two that differ in a count must not. A comparison that has been taught to
   ignore a field is one step from ignoring everything. */
{
  const base = { rows: [1, 2], sweep: { at: 'A', previous: 'B', rows: 2 }, verification: { at: 'A', rows: 2, ok: 2 } };
  const stampOnly = { rows: [1, 2], sweep: { at: 'Z', previous: 'Y', rows: 2 }, verification: { at: 'Z', rows: 2, ok: 2 } };
  const countMoved = { rows: [1, 2], sweep: { at: 'A', previous: 'B', rows: 2 }, verification: { at: 'A', rows: 2, ok: 1 } };
  const rowMoved = { rows: [1, 3], sweep: { at: 'A', previous: 'B', rows: 2 }, verification: { at: 'A', rows: 2, ok: 2 } };
  const same = canon(base) === canon(stampOnly);
  const caughtCount = canon(base) !== canon(countMoved);
  const caughtRow = canon(base) !== canon(rowMoved);
  if (!same || !caughtCount || !caughtRow) {
    console.error(`FAIL: the comparison cannot tell a stamp from content (stamp ignored ${same}, count caught ${caughtCount}, row caught ${caughtRow})`);
    process.exit(1);
  }
  if (verbose) console.log('feeds-agree: a stamp-only difference compares equal, a moved count and a moved row do not');
}

/* How stale a served feed may be before it is a fault rather than a queue. The refresh cadence is
   five hours (the feeds floor's own interval and the liveness stamp's cadence_minutes); six hours
   is one cadence plus the hour a dispatch can take to land, so it cannot be red between the
   boundary and the stamp moving. Measured on 16 December: the floor fired at 09:05Z and the stamps
   moved from 05:16:08Z to 07:05:56Z within two minutes, so the headroom is real, not assumed. */
/* HOW OFTEN EACH FEED RUNS, AND HOW LATE IT MAY BE - declared once per feed, next to the cadence it
   describes, and required: a feed with no entry here fails the check rather than defaulting to
   something. That is deliberate. The bound is a promise about how often a collector runs, so adding a
   feed has to force someone to state that promise; a default would pass today and rot the moment the
   next collector arrives with a different schedule.

   16 December: the first version used one 360-minute bound for every feed and failed jobs at 394
   minutes. Jobs is a daily collector (generations 2026-12-14T01:31Z and 2026-12-16T01:38Z), so five
   hours was the wrong promise for it, not a fault in the feed. The check was measuring the wrong
   thing; the fix was to state the right cadence per feed, not to widen one number. */
const FEED_CADENCE = {
  courses: {
    stale_after_min: 360,
    why: 'refreshed every five hours; one cadence plus the hour a dispatch can take to land',
  },
  events: {
    stale_after_min: 360,
    why: 'refreshed every five hours on the same schedule as courses',
  },
  scholarships: {
    stale_after_min: 360,
    why: 'refreshed every five hours on the same schedule as courses',
  },
  jobs: {
    stale_after_min: 1560,
    why: 'one daily generation plus two hours for the collector to be late',
  },
  bank: {
    exempt: true,
    why: 'bank/index.json carries no stamp at all, so there is nothing to age',
  },
};
let bad = 0;
let lagged = 0;
for (const feed of FEEDS) {
  const cadence = FEED_CADENCE[feed];
  if (!cadence) {
    console.log(`${feed}: FAIL no staleness bound is declared for this feed - state how often it runs and how late it may be in FEED_CADENCE`);
    bad++;
    continue;
  }
  const read = {};
  for (const [tag, base] of HOSTS) {
    // --fixture-a=<file> --fixture-b=<file> replaces the two live reads, so the classification can be
    // watched rather than believed. Added 15 December because a check whose red path has never been
    // seen is a comment, and the live hosts agree most of the time so the path rarely shows itself.
    const fx = tag === HOSTS[0][0] ? FIXTURE_A : FIXTURE_B;
    if (fx) {
      try {
        const raw = readFileSync(fx);
        read[tag] = { status: 200, bytes: raw.length, text: raw.toString('utf8') };
        read[tag].json = JSON.parse(read[tag].text);
      } catch (e) { read[tag] = { error: `fixture ${fx}: ${e.message}` }; }
      continue;
    }
    const url = `${base}/${feed}/index.json?v=${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
    try {
      const r = await fetch(url);
      const raw = Buffer.from(await r.arrayBuffer());
      read[tag] = { status: r.status, bytes: raw.length, text: raw.toString('utf8') };
      read[tag].json = JSON.parse(read[tag].text);
    } catch (e) {
      read[tag] = { error: e.message };
    }
  }
  const [a, b] = HOSTS.map(([tag]) => tag);
  if (read[a].error || read[b].error) {
    console.log(`${feed}: FAIL unreadable - ${a} ${read[a].error || read[a].status}, ${b} ${read[b].error || read[b].status}`);
    bad++;
    continue;
  }
  const ca = canon(read[a].json);
  const cb = canon(read[b].json);
  /* Staleness is measured on every feed, before anything is said about the hosts agreeing. Two
     hosts that both serve an eight-hour-old feed agree perfectly and are both wrong; that is the
     green check that means nothing, and it is why this runs first. A feed with no stamp at all
     (bank carries none) cannot be aged and is not failed for it. */
  const stampMs = (t) => {
    const v = read[t].json.generated_at || read[t].json?.sweep?.at;
    const d = v ? Date.parse(v) : NaN;
    return Number.isNaN(d) ? null : d;
  };
  const ageMin = (t) => { const ms = stampMs(t); return ms === null ? null : Math.round((Date.now() - ms) / 60000); };
  if (cadence.exempt) {
    console.log(`${feed}: exempt from the staleness bound - ${cadence.why}`);
  } else {
    const stale = [a, b].filter((t) => ageMin(t) !== null && ageMin(t) > cadence.stale_after_min);
    if (stale.length) {
      console.log(`${feed}: FAIL ${stale.join(' and ')} past the ${cadence.stale_after_min}-minute staleness bound (${cadence.why}) - ${a} ${ageMin(a)} min old, ${b} ${ageMin(b)} min old`);
      bad++;
      continue;
    }
  }
  const stamp = (t) => read[t].json.generated_at || '(none)';
  const detail = `${a} ${read[a].bytes}B stamp ${stamp(a)} | ${b} ${read[b].bytes}B stamp ${stamp(b)}`;
  if (ca === cb) {
    console.log(`${feed}: identical apart from the stamp each host writes - ${detail}`);
    if (verbose) console.log(`  content sha256 ${sha(ca)}`);
    continue;
  }
  // say what differs rather than that something does
  const keys = new Set([...Object.keys(read[a].json), ...Object.keys(read[b].json)]);
  const differing = [...keys]
    .filter((k) => !HOST_OWNED.includes(k))
    .filter((k) => JSON.stringify(read[a].json[k]) !== JSON.stringify(read[b].json[k]));
  const keysOut = () => {
    console.log(`  differing top-level key(s): ${differing.join(', ') || '(none - same keys, different order?)'}`);
    for (const k of differing.slice(0, 3)) {
      const va = JSON.stringify(read[a].json[k]) || '';
      const vb = JSON.stringify(read[b].json[k]) || '';
      console.log(`  ${k}: ${a} sha ${sha(va)} (${va.length} chars) | ${b} sha ${sha(vb)} (${vb.length} chars)`);
    }
  };

  /* TRAILING GENERATION IS A LAG.
     One host is normally a generation behind the other between publishes (see the header), and the
     staleness of each host has already been measured above, so a difference here is a queue and not
     a fault. The same generation with different content still fails at once, because that cannot be
     a queue. */
  const ta = stampMs(a);
  const tb = stampMs(b);
  if (ta !== null && tb !== null && ta !== tb) {
    const older = ta < tb ? a : b;
    const lagMin = Math.abs(ta - tb) / 60000;
    console.log(`${feed}: LAG  ${older} is ${lagMin.toFixed(0)} min behind the other host, both inside the ${cadence.stale_after_min}-minute bound (${a} ${ageMin(a)} min old, ${b} ${ageMin(b)} min old) - ${detail}`);
    lagged += 1;
    continue;
  }
  console.log(`${feed}: FAIL the two hosts serve different content at the same generation - ${detail}`);
  keysOut();
  bad++;
}
if (bad) {
  console.log(`feeds-agree: ${bad} feed(s) differ`);
  process.exit(1);
}
console.log(`feeds-agree: ${FEEDS.length - lagged} feed(s) identical apart from the stamp each host writes${lagged ? `, ${lagged} one generation apart and inside its own staleness bound` : ''}`);
