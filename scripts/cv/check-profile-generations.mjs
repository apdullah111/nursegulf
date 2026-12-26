#!/usr/bin/env node
/**
 * cv/profile.json must stand on one generation per country, and its arithmetic must be the
 * arithmetic of the files it was derived from.
 *
 * The fault this exists for, on 19 December: one file carried a header written on 10 December by a
 * crawler nobody ran and a breakdown rewritten that morning by the build, so AE stated 88 adverts
 * read over a breakdown that added to 106 records, GB 163 over 165, SA 28 over 17. Every existing
 * check passed - check-profile-fields.mjs asks only that the fields exist. A file whose two halves
 * come from two clocks needs a check that reads BOTH halves and the files behind them.
 *
 * What it refuses, naming the country every time:
 *   - a country whose header states one generation and whose records state another;
 *   - a country whose header states no generation at all (silence is not agreement);
 *   - a country with no records file, or no postings in the feed, to stand on;
 *   - any number in the header or the breakdown that the records do not produce;
 *   - a file stamp that is not the oldest of the generations it carries, so the file cannot claim
 *     to be fresher than its stalest input.
 *
 * The arithmetic is NOT re-implemented here: it imports the writer's own derive(), so the check and
 * the build cannot drift into two opinions about the same file.
 *
 * WHAT THIS DOES NOT PROVE, and where that shows up instead. On github.io the served cv/profile.json
 * is the file a publish commits to main, and this gate reads that file in the tree being pushed. On
 * cf-root it is a BUILD OUTPUT: Cloudflare builds that branch at deploy time, so the committed copy
 * under public/cv can be older than what pages.dev actually serves (on 19 December it was the 10
 * December file while pages.dev served that morning's). A cf-root build that stopped deriving would
 * therefore NOT be refused here. It surfaces as the hosts-disagree comparison failing after the
 * publish, because that check compares the bytes the two hosts actually serve. That is the honest
 * boundary of this gate, and it is why both checks are needed rather than this one alone.
 *
 * usage: check-profile-generations.mjs [--dir cv] [--feed jobs/index.json] [--self-test]
 * exit 0 clean, 1 a refusal, 2 the control itself failed (so its verdict is not evidence)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { derive, feedCounts } from './derive-profile-counts.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DERIVE = path.join(HERE, 'derive-profile-counts.mjs');

const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : d;
};

/**
 * The two stamps are compared as INSTANTS, not as strings (26 December 2026). A file that states one
 * generation can spell that instant two ways - a trailing Z or +00:00, six fractional digits or three -
 * and the string comparison this replaced reported "the header comes from one generation and the
 * breakdown from another" for a file that was never split, then skipped the country entirely, so the
 * false verdict was the whole verdict. Reproduced on a copy of main's cv: one req file's built_at
 * rewritten from ...732348Z to ...732348+00:00, same instant, refused as mixed.
 *
 * A real split still refuses: two instants that differ by any amount fail the comparison, and the
 * message prints both stamps as written so a reader can tell a formatting difference from a gap.
 */
function parseStamp(v) {
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? t : null;
}

function sameInstant(a, b) {
  if (a === b) return true;
  const ta = parseStamp(a);
  const tb = parseStamp(b);
  if (ta !== null && tb !== null) return ta === tb;
  return false;
}

function formsDiffer(a, b) {
  return a !== b;
}

/** Every way the file can disagree with the files behind it. Empty means clean. */
export function faults(profile, counts, dir, readJson, exists) {
  const out = [];
  const generations = [];
  for (const [cc, entry] of Object.entries(profile.countries || {})) {
    const reqPath = path.join(dir, `req-${cc}.json`);
    if (!exists(reqPath)) {
      out.push(`${cc}: the profile carries this country and there is no req-${cc}.json beside it, so its numbers stand on nothing`);
      continue;
    }
    const doc = readJson(reqPath);
    const recordsGen = doc.built_at || null;
    const headerGen = entry.built_at || null;
    if (!headerGen) {
      out.push(`${cc}: the header states no generation, so it cannot be shown to belong to the records it sits on (records state ${recordsGen || 'none'})`);
      continue;
    }
    if (!recordsGen) {
      out.push(`${cc}: req-${cc}.json states no generation, so the header's ${headerGen} cannot be checked against it`);
      continue;
    }
    if (!sameInstant(headerGen, recordsGen)) {
      out.push(`${cc}: the header comes from one generation and the breakdown from another - header ${headerGen}, records ${recordsGen}${formsDiffer(headerGen, recordsGen) ? ' (two different instants written in the forms shown)' : ''}`);
      continue;
    }
    generations.push(headerGen);
  }
  if (out.length) return out;

  const { next, report } = derive(profile, counts, dir, readJson);
  for (const r of report) {
    if (r.action === 'dropped') {
      out.push(`${r.cc}: the profile carries this country and the build would drop it - ${r.why}`);
      continue;
    }
    const have = profile.countries[r.cc];
    const want = next.countries[r.cc];
    for (const field of ['total', 'described', 'items', 'years', 'specialties']) {
      const a = JSON.stringify(have[field]);
      const b = JSON.stringify(want[field]);
      if (a !== b) out.push(`${r.cc}: ${field} is ${a} in the file and ${b} from the records (generation ${want.built_at})`);
    }
  }
  /* Also on instants, for the same reason as the per-country comparison: the oldest generation and
     the file stamp are two writings of a time, and sorting them as strings also picks the wrong one
     when the forms differ (Z sorts before +). */
  const oldest = generations.slice().sort((a, b) => (parseStamp(a) ?? 0) - (parseStamp(b) ?? 0))[0];
  if (oldest && !sameInstant(profile.built_at, oldest)) {
    out.push(`the file stamp is ${profile.built_at || 'absent'} and the oldest generation it carries is ${oldest}`);
  }
  return out;
}

function check(dir, feedPath) {
  const profile = JSON.parse(fs.readFileSync(path.join(dir, 'profile.json'), 'utf8'));
  const feed = JSON.parse(fs.readFileSync(feedPath, 'utf8'));
  const counts = feedCounts(feed);
  if (!counts.size) {
    console.error(`profile-generations: ${feedPath} carries no per-country count, so nothing can be checked`);
    return 2;
  }
  const bad = faults(
    profile,
    counts,
    dir,
    (p) => JSON.parse(fs.readFileSync(p, 'utf8')),
    (p) => fs.existsSync(p),
  );
  if (!bad.length) {
    const rows = Object.entries(profile.countries || {})
      .map(([cc, v]) => {
        const sum = v.specialties ? Object.values(v.specialties).reduce((a, s) => a + (s.total || 0), 0) : null;
        return `${cc} ${v.total}/${v.described} (breakdown ${sum === null ? 'unknown' : sum})`;
      })
      .join(', ');
    console.log(`profile-generations: one generation per country, arithmetic agrees - ${rows}; file built_at ${profile.built_at}`);
    return 0;
  }
  for (const line of bad) console.error(`profile-generations: ${line}`);
  return 1;
}

/** The control. A gate that can stop a publish proves itself first, on a fixture it builds. */
function selfTest() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'profile-gen-'));
  const GEN_A = '2026-01-01T00:00:00Z';
  const GEN_B = '2026-02-02T00:00:00Z';
  const feedPath = path.join(tmp, 'feed.json');
  fs.writeFileSync(feedPath, JSON.stringify({ generated_at: GEN_A, countries: [{ code: 'ZZ', count: 3, jobs: [{}, {}, {}] }] }));
  fs.writeFileSync(
    path.join(tmp, 'req-ZZ.json'),
    JSON.stringify({
      built_at: GEN_A,
      postings: [
        { spec: 'general', items: ['cert_bls'], years: 2 },
        { spec: 'general', items: ['cert_bls', 'cert_iv'], years: null },
        { spec: 'icu', items: ['cert_acls'], years: 5 },
      ],
    }),
  );
  const clean = { built_at: GEN_A, vocabulary_version: 1, min_sample: 15, countries: { ZZ: { total: 0, described: 0, source: 'fixture', items: {}, years: {}, specialties: {} } } };
  const profilePath = path.join(tmp, 'profile.json');
  fs.writeFileSync(profilePath, JSON.stringify(clean, null, 1));

  const write = (p) => fs.writeFileSync(profilePath, JSON.stringify(p, null, 1));
  const read = () => JSON.parse(fs.readFileSync(profilePath, 'utf8'));
  const run = () => {
    try {
      return { code: 0, out: execFileSync(process.execPath, [path.join(HERE, 'check-profile-generations.mjs'), '--dir', tmp, '--feed', feedPath], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) };
    } catch (e) {
      return { code: e.status, out: `${e.stdout || ''}${e.stderr || ''}` };
    }
  };
  const cases = [];
  const expect = (name, want, wantText, got) => {
    const ok = got.code === want && wantText.every((t) => got.out.includes(t));
    cases.push({ name, ok, code: got.code, out: got.out.trim() });
    return ok;
  };

  // the writer makes the fixture clean, so the clean case is the writer's own output, not a hand copy
  execFileSync(process.execPath, [DERIVE, '--dir', tmp, '--feed', feedPath], { encoding: 'utf8' });
  expect('a clean file passes', 0, ['one generation per country', 'ZZ 3/3'], run());

  const g = read();
  g.countries.ZZ.built_at = GEN_B;
  write(g);
  expect('a header one generation ahead of its records is refused, naming the country and both generations', 1, ['ZZ', GEN_A, GEN_B], run());

  const t = read();
  t.countries.ZZ.built_at = GEN_A;
  t.countries.ZZ.total = 4;
  write(t);
  expect('a total the feed does not carry is refused, naming the field', 1, ['ZZ', 'total'], run());

  const d = read();
  d.countries.ZZ.total = 3;
  d.countries.ZZ.described = 2;
  write(d);
  expect('a described count the records do not support is refused', 1, ['ZZ', 'described'], run());

  const n = read();
  n.countries.ZZ.described = 3;
  delete n.countries.ZZ.built_at;
  write(n);
  expect('a header that states no generation is refused rather than trusted', 1, ['ZZ', 'no generation'], run());

  const s = read();
  s.countries.ZZ.built_at = GEN_A;
  s.countries.ZZ.specialties.general.total = 3;
  write(s);
  expect('a breakdown the records do not support is refused', 1, ['ZZ', 'specialties'], run());

  const f = read();
  f.countries.ZZ.specialties.general.total = 2;
  f.built_at = GEN_B;
  write(f);
  expect('a file stamp fresher than its inputs is refused', 1, ['oldest generation', GEN_A], run());

  write(JSON.parse(JSON.stringify({ ...clean, built_at: GEN_A })));
  execFileSync(process.execPath, [DERIVE, '--dir', tmp, '--feed', feedPath], { encoding: 'utf8' });
  expect('the clean file passes again', 0, ['one generation per country'], run());
  /* The same instant, written the other way. Before the comparison was made on instants this was the
     false alarm: one writer stamped ...Z and the other ...+00:00, and the country was reported as a
     split. The case is here so a future edit cannot quietly restore the string comparison. */
  const form = read();
  form.countries.ZZ.built_at = GEN_A.replace(/Z$/, '+00:00');
  write(form);
  expect('the same instant in a different form is not a split, and the country still passes', 0, ['one generation per country'], run());

  fs.rmSync(tmp, { recursive: true, force: true });
  for (const c of cases) console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.name} (exit ${c.code})`);
  const bad = cases.filter((c) => !c.ok);
  if (bad.length) {
    for (const c of bad) console.log(`  output was:\n${c.out}`);
    console.log('SELFTEST FAIL: the gate did not behave as claimed, so its verdict on a real file is not evidence');
    return 2;
  }
  console.log(`SELFTEST PASS: ${cases.length} case(s) - clean passes, and each fault is refused by name`);
  return 0;
}

if (process.argv.includes('--self-test')) process.exit(selfTest());
process.exit(check(path.resolve(arg('dir', 'cv')), path.resolve(arg('feed', path.join('jobs', 'index.json')))));
