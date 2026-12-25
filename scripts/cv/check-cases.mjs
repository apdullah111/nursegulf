#!/usr/bin/env node
/**
 * Run the CV evaluator over tests/cv-cases/cases and check it against tests/cv-cases/expect.json.
 *
 * Every case is a CV text with one thing changed, and the expectation is what the evaluator should
 * say about it. A case marked "known" is a weakness we have written down and not fixed yet; it is
 * reported but does not fail the run, so the file stays honest about what the checks still get
 * wrong instead of only listing the wins.
 *
 * Run it: node scripts/cv/check-cases.mjs        (also a step of npm run build:site, where a
 *         failure stops the build - it was NOT in that chain until 24 December 2026, while this
 *         comment claimed it was, and a red suite sat on source unnoticed for that reason)
 *         node scripts/cv/check-cases.mjs --capture   print what the evaluator says now, as JSON
 */
import { build } from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..', '..');
const casesDir = path.join(root, 'tests/cv-cases/cases');
const expectPath = path.join(root, 'tests/cv-cases/expect.json');
const outfile = path.join(os.tmpdir(), `cv-cases-${process.pid}.mjs`);

await build({
  entryPoints: [path.join(root, 'tests/cv-cases/evaluate.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile,
  logLevel: 'error',
});
const { runCases } = await import(pathToFileURL(outfile).href);
const files = fs
  .readdirSync(casesDir)
  .filter((f) => f.endsWith('.txt'))
  .sort()
  .map((f) => ({ case: f, text: fs.readFileSync(path.join(casesDir, f), 'utf8') }));
const rows = runCases(files);
fs.rmSync(outfile, { force: true });

if (process.argv.includes('--capture')) {
  console.log(JSON.stringify(rows, null, 2));
  process.exit(0);
}

const expect = JSON.parse(fs.readFileSync(expectPath, 'utf8'));
const enforced = expect.enforced || {};
const known = new Set(expect.known || []);
const byCase = new Map(rows.map((r) => [r.case, r]));

const same = (a, b) => a.length === b.length && [...a].sort().join() === [...b].sort().join();
let failed = 0;
const lines = [];

for (const [name, want] of Object.entries(enforced)) {
  const got = byCase.get(name);
  if (!got) { lines.push(`MISSING  ${name}  (no such case file)`); failed++; continue; }
  const bad = [];
  if (want.fail && !same(want.fail, got.fail)) bad.push(`fail ${JSON.stringify(got.fail)} want ${JSON.stringify(want.fail)}`);
  if (want.employers !== undefined && got.employers !== want.employers) bad.push(`employers ${got.employers} want ${want.employers}`);
  if (want.months !== undefined && got.months !== want.months) bad.push(`months ${got.months} want ${want.months}`);
  if (want.phone === 'empty' && got.phone) bad.push(`phone "${got.phone}" want empty`);
  if (want.phone === 'present' && !got.phone) bad.push('phone empty want present');
  if (bad.length) { lines.push(`FAIL     ${name}  ${bad.join('; ')}`); failed++; }
  else lines.push(`ok       ${name}`);
}

const unlisted = rows.filter((r) => !enforced[r.case] && !known.has(r.case)).map((r) => r.case);
if (unlisted.length) { lines.push(`UNLISTED ${unlisted.join(', ')}`); failed++; }

for (const r of rows.filter((x) => known.has(x.case))) {
  lines.push(`known    ${r.case}  fails: ${r.fail.join(', ') || '(none)'}  employers ${r.employers}  months ${r.months}`);
}

console.log(lines.join('\n'));
console.log(`\n${Object.keys(enforced).length} enforced, ${known.size} known, ${failed} failing`);
process.exit(failed ? 1 : 0);
