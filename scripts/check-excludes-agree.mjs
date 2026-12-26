#!/usr/bin/env node
/**
 * The deploy's pattern list exists twice: the copy in this tree, and the one the publisher actually
 * reads at /downloads/nightly/deploy-excludes.txt. They are supposed to be the same file, and on
 * 26 December they were not - the live list carried a cv/req-*.json rule the committed copy had never
 * heard of, so a pipeline rebuilt from source would have started carrying the build's own cv
 * requirement sets over the ones the rebuild workflow writes. Nothing compared them, so nothing said
 * so. This is the same shape as a collector state file and its versioned copy: two files that must
 * agree, with no reader that would notice if they stopped.
 *
 * usage: check-excludes-agree.mjs [--committed PATH] [--live PATH] [--self-test]
 * exit 0 the two agree, 1 they differ (the differing lines are printed, with their file and number),
 * 2 the check could not run - a missing file is not agreement.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : d;
};

/** Line-level differences, each side named with the line number it came from. Empty means equal. */
export function differences(a, b) {
  const out = [];
  const la = a.split('\n');
  const lb = b.split('\n');
  const n = Math.max(la.length, lb.length);
  for (let i = 0; i < n; i += 1) {
    if (la[i] === lb[i]) continue;
    if (la[i] === undefined) out.push(`  live line ${i + 1}: ${lb[i]}`);
    else if (lb[i] === undefined) out.push(`  committed line ${i + 1}: ${la[i]}`);
    else out.push(`  line ${i + 1}: committed ${JSON.stringify(la[i])} / live ${JSON.stringify(lb[i])}`);
  }
  return out;
}

function main() {
  const committedPath = arg('committed', path.join(ROOT, 'deploy', 'pipeline', 'deploy-excludes.txt'));
  const livePath = arg('live', '/downloads/nightly/deploy-excludes.txt');
  let committed;
  let live;
  try {
    committed = fs.readFileSync(committedPath, 'utf8');
  } catch (e) {
    console.error(`excludes: CANNOT RUN - the committed list is not readable at ${committedPath} (${e.code}). A list that cannot be read is not agreement.`);
    return 2;
  }
  try {
    live = fs.readFileSync(livePath, 'utf8');
  } catch (e) {
    console.error(`excludes: CANNOT RUN - the live list the publisher reads is not readable at ${livePath} (${e.code}). A list that cannot be read is not agreement.`);
    return 2;
  }
  const diff = differences(committed, live);
  if (!diff.length) {
    console.log(`excludes: the live pattern list agrees with the committed one (${committed.split('\n').length - 1} lines each)`);
    return 0;
  }
  console.error(`excludes: STOPPED - the live pattern list differs from the committed one. A deploy would run on a list this tree does not describe, and a rebuild from source would run on a list the publisher never had.`);
  console.error(`  committed: ${committedPath}`);
  console.error(`  live:      ${livePath}`);
  for (const line of diff.slice(0, 40)) console.error(line);
  if (diff.length > 40) console.error(`  ... and ${diff.length - 40} more differing line(s)`);
  return 1;
}

if (process.argv.includes('--self-test')) {
  const cases = [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'excl-selftest-'));
  try {
    const a = path.join(dir, 'a.txt');
    const b = path.join(dir, 'b.txt');
    fs.writeFileSync(a, 'x\n# note\njobs/*.json\n');
    fs.writeFileSync(b, 'x\n# note\njobs/*.json\n');
    const same = differences(fs.readFileSync(a, 'utf8'), fs.readFileSync(b, 'utf8'));
    cases.push(['two identical lists agree', same.length === 0, same]);
    fs.writeFileSync(b, 'x\n# different note\njobs/*.json\ncv/req-*.json\n');
    const diff = differences(fs.readFileSync(a, 'utf8'), fs.readFileSync(b, 'utf8'));
    cases.push(['a changed comment line and an added rule are both reported', diff.length === 3, diff]);
    cases.push(['the report names which side each line came from', diff.some((l) => l.includes('live line 5')) && diff.some((l) => l.includes('line 2: committed')), diff]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const bad = cases.filter((c) => !c[1]);
  for (const [name, ok] of cases) console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (bad.length) {
    for (const [name, , detail] of bad) console.log(`  ${name}: ${JSON.stringify(detail)}`);
    console.log('excludes: SELF-TEST FAILED - the check does not behave as claimed, so its verdict is not evidence');
    process.exit(2);
  }
  console.log(`excludes: self-test passes - ${cases.length} case(s)`);
  process.exit(0);
}

process.exit(main());
