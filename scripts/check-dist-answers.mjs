#!/usr/bin/env node
/**
 * Nothing the build publishes may carry an answer with a value in it.
 *
 * The earlier proof named three chunks and checked those three, and the answer key was still
 * downloadable from files nobody had named: the previous deployment's group chunks, which the
 * publish step left in place, and the interview bank inside the entry chunk. This gate looks at
 * every file the build publishes, not at a list somebody remembered.
 *
 * It fails with the file list, so a build that would publish an answer does not get to finish.
 *
 * usage: check-dist-answers.mjs [dist-dir]
 */
import fs from 'node:fs';
import path from 'node:path';

const dist = process.argv[2] || 'dist';

/* Values, not identifiers. The app's own code names these fields when it reads them, and that is
   fine: what must never ship is a field that carries the answer for an item. */
const PATTERNS = [
  { name: 'correct_index with a number', re: /correct_index\s*:\s*-?\d/ },
  { name: 'correct_indices with a number', re: /correct_indices\s*:\s*\[\s*-?\d/ },
  { name: 'explanation_correct with text', re: /explanation_correct\s*:\s*"[^"]/ },
  { name: 'interview correct with a number', re: /[,{]correct\s*:\s*-?\d/ },
  /* An interview answer travels as correct with a number followed by its why. A field called why
     on its own is ordinary content elsewhere on the site (a document note, a simulator parameter),
     so the pair is what is looked for rather than the word. */
  { name: 'interview correct with why', re: /correct\s*:\s*-?\d\s*,\s*why\s*:\s*"[^"]/ },
  { name: 'interview judgment with text', re: /[,{]judgment\s*:\s*"[^"]/ },
  { name: 'review key with a number', re: /[,{]k\s*:\s*-?\d/ },
  { name: 'row answer with a number', re: /[,{]correct\s*:\s*\[/ },
];

/* The drug library prints its own "why" on the page and is public by design; it is not an answer
   key for a question. Everything else is in scope, including files nothing links to. */
const ALLOW = [/^drugs\//];

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

if (!fs.existsSync(dist)) {
  console.error(`check-dist-answers: FAILED - ${dist} does not exist`);
  process.exit(1);
}

const files = walk(dist).filter((f) => !ALLOW.some((a) => a.test(path.relative(dist, f).split(path.sep).join('/'))));
const bad = [];
for (const f of files) {
  const ext = path.extname(f).toLowerCase();
  if (!['.js', '.json', '.html', '.mjs', '.css', '.txt', '.svg'].includes(ext)) continue;
  const s = fs.readFileSync(f, 'utf8');
  const hits = PATTERNS.filter((p) => p.re.test(s)).map((p) => p.name);
  if (hits.length) bad.push(`${path.relative(dist, f)} (${fs.statSync(f).size} bytes): ${hits.join(', ')}`);
}

if (bad.length) {
  console.error(`check-dist-answers: FAILED - ${bad.length} published file(s) carry an answer:`);
  for (const b of bad) console.error(`  ${b}`);
  process.exit(1);
}
console.log(`check-dist-answers: ${files.length} published file(s) checked, no answer value in any of them`);
