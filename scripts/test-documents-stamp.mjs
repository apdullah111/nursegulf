#!/usr/bin/env node
/**
 * The /documents/ sweep rule, proved against fixtures instead of a build.
 *
 *     node scripts/test-documents-stamp.mjs
 *
 * Why this file exists: on 15 December the page printed "last sweep 15 Dec 2026, 12:06 UTC" under a
 * sentence promising the newest completed sweep, and 12:06 was not a sweep at all - it was the
 * newest `last_probe` in documents/state.json, a field the mirror stage writes when it FETCHES a file.
 * One unmirrored row's retry that morning was the only reason the page did not print a mirror date
 * from 9 December. The fallback that allowed it is gone, and these fixtures are what keeps it gone:
 * every case that must print nothing is a case the old code would have filled with a date.
 *
 * The rule itself lives in scripts/documents-stamp.mjs, shared by the bundle that bakes the served
 * HTML and (through src/probe-sources.json) the fetcher that re-reads the manifest in the browser.
 */
import fs from 'node:fs';
import { stampFrom } from './documents-stamp.mjs';

const ACCEPTED = JSON.parse(fs.readFileSync(new URL('../src/probe-sources.json', import.meta.url), 'utf8'));

const CASES = [
  {
    why: 'a probe ran and the manifest names it: the page prints the probe finish',
    manifest: { probe_at: '2026-12-15T12:07:15+00:00', probe_source: 'probe' },
    expect: '2026-12-15T12:07:15+00:00',
  },
  {
    why: 'no probe this emit, newest recorded verification: still probe evidence, still printed',
    manifest: { probe_at: '2026-12-14T18:00:00+00:00', probe_source: 'verified' },
    expect: '2026-12-14T18:00:00+00:00',
  },
  {
    why: "today's committed manifest, which names no producer: nothing is printed",
    manifest: { probe_at: '2026-12-15T12:07:15+00:00' },
    expect: '',
  },
  {
    why: 'a producer this page does not accept is the same as naming none',
    manifest: { probe_at: '2026-12-15T12:07:15+00:00', probe_source: 'emit' },
    expect: '',
  },
  {
    why: "the 13 December shape, an emit clock in probe_at with no producer: nothing is printed",
    manifest: { probe_at: '2026-12-09T13:03:58Z', generated_at: '2026-12-09T13:03:58Z' },
    expect: '',
  },
  {
    why: 'a producer but no value: nothing is printed',
    manifest: { probe_at: '', probe_source: 'probe' },
    expect: '',
  },
  {
    why: 'no probe_at key at all: nothing is printed',
    manifest: { counts: { ok: 56 } },
    expect: '',
  },
];

let failed = 0;
for (const c of CASES) {
  const { probeAt, note } = stampFrom(c.manifest, ACCEPTED);
  const ok = probeAt === c.expect;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${c.why}`);
  console.log(`       probe_at in the manifest: ${JSON.stringify(c.manifest.probe_at ?? null)}`
    + `  probe_source: ${JSON.stringify(c.manifest.probe_source ?? null)}`);
  console.log(`       the page prints: ${probeAt ? JSON.stringify(probeAt) : 'no sweep sentence'}  (${note})`);
}
if (failed) {
  console.error(`\ntest-documents-stamp: ${failed} case(s) failed - the page may print a date it cannot account for`);
  process.exit(1);
}
console.log(`\ntest-documents-stamp: ${CASES.length} cases, the page prints a sweep only when the manifest names its producer`);
