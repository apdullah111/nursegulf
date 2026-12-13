/**
 * Generate the cf-root tree's build:site chain from the source tree's chain.
 *
 * The mirror used to keep a hand-curated copy of the chain. On 13 December 2026 that copy was missing
 * the script that writes src/generated/credits-ledger.ts, which src/Credits.tsx imports; every cf-root
 * build then died at vite with "Could not resolve ./generated/credits-ledger" while the source CI stayed
 * green, and four publishes reached github.io and never reached pages.dev.
 *
 * So the chain is generated. A step added to the source chain is in the mirror by default. A step can
 * only be absent when deploy/cfroot-chain.json names it with a reason, and this script refuses to write
 * a chain that drops a step without one, or that keeps an exclusion whose step no longer exists.
 *
 * usage: node scripts/cfroot-chain.mjs --tree /downloads/root-tree [--check]
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const treeAt = args.indexOf('--tree');
const srcAt = args.indexOf('--source');
const TREE = treeAt >= 0 ? args[treeAt + 1] : '/downloads/root-tree';
/* The source tree is named, not assumed: this runs from the publish script, whose working directory
   is not the source checkout. Reading 'package.json' from the CWD failed exactly that way on the
   first run of this generator. */
const SOURCE = srcAt >= 0 ? args[srcAt + 1] : '.';
const CHECK = args.includes('--check');

const CONFIG = 'deploy/cfroot-chain.json';
const src = JSON.parse(fs.readFileSync(path.join(SOURCE, 'package.json'), 'utf8'));
const cfg = JSON.parse(fs.readFileSync(path.join(SOURCE, CONFIG), 'utf8'));
const sourceChain = src.scripts['build:site'];
if (!sourceChain) { console.error('cfroot-chain: package.json has no build:site'); process.exit(1); }

const steps = sourceChain.split('&&').map((s) => s.trim()).filter(Boolean);
const exclude = cfg.exclude || {};
const insertAfter = cfg.insertAfter || {};

for (const key of Object.keys(exclude)) {
  if (!steps.includes(key)) {
    console.error(`cfroot-chain: ${CONFIG} excludes "${key}", which is no longer a step in the source chain. Remove the exclusion so a stale rule cannot hide a real step.`);
    process.exit(1);
  }
}

const out = [];
for (const step of steps) {
  if (exclude[step]) continue;
  out.push(step);
  for (const extra of insertAfter[step] || []) if (!out.includes(extra)) out.push(extra);
}
for (const [anchor, extras] of Object.entries(insertAfter)) {
  if (!steps.includes(anchor)) {
    console.error(`cfroot-chain: ${CONFIG} inserts after "${anchor}", which is not a step in the source chain`);
    process.exit(1);
  }
  for (const extra of extras) if (!out.includes(extra)) {
    console.error(`cfroot-chain: "${extra}" is meant to follow "${anchor}" but the anchor was excluded, so it would be dropped`);
    process.exit(1);
  }
}

const target = path.join(TREE, 'package.json');
const mirror = JSON.parse(fs.readFileSync(target, 'utf8'));
const wanted = out.join(' && ');
const current = mirror.scripts['build:site'];

if (current === wanted) {
  console.log(`cfroot-chain: the mirror's chain already matches the source chain minus ${Object.keys(exclude).length} named exclusion(s)`);
  process.exit(0);
}
if (CHECK) {
  console.error('cfroot-chain: the mirror chain is out of date with the source chain:');
  const cur = current.split('&&').map((s) => s.trim()).filter(Boolean);
  for (const s of out) if (!cur.includes(s)) console.error(`  missing: ${s}`);
  for (const s of cur) if (!out.includes(s)) console.error(`  extra:   ${s}`);
  process.exit(1);
}
mirror.scripts['build:site'] = wanted;
fs.writeFileSync(target, JSON.stringify(mirror, null, 2) + '\n');
console.log(`cfroot-chain: wrote the mirror chain - ${out.length} step(s), ${Object.keys(exclude).length} excluded by name, ${Object.values(insertAfter).flat().length} inserted`);
