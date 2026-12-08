/**
 * Fails when public/bank and src/generated/bank disagree on the set of item ids.
 *
 * The two directories are different populations of the same data: public/bank is the source of
 * truth a reviewer reads, and src/generated/bank is what the app actually bundles. bank-bundle.mjs
 * writes the second from the first, so in a normal build they agree. When they do not, the build is
 * about to ship items that were removed on purpose - which is how 47 ids, one of them dropped
 * because its licence could not be verified, came within one plain `vite build` of being published
 * after they had been deleted from the bank.
 *
 * It prints the ids, not a count. A count tells you something is wrong; the ids tell you what.
 */
import fs from 'fs';
import path from 'path';

const sourceDir = 'public/bank';
const genDir = 'src/generated/bank';

function sourceIds() {
  const ids = new Set();
  for (const name of fs.readdirSync(sourceDir).filter((f) => /^batch-.*\.json$/.test(f)).sort()) {
    const data = JSON.parse(fs.readFileSync(path.join(sourceDir, name), 'utf8'));
    const items = Array.isArray(data) ? data : data.items || data.questions || [];
    for (const it of items) if (it && it.id) ids.add(it.id);
  }
  return ids;
}

function generatedIds() {
  const ids = new Set();
  if (!fs.existsSync(genDir)) return ids;
  for (const name of fs.readdirSync(genDir).filter((f) => /^(exam|review)-group-\d+\.ts$/.test(f)).sort()) {
    const src = fs.readFileSync(path.join(genDir, name), 'utf8');
    const start = src.indexOf('= [');
    const end = src.lastIndexOf('];');
    if (start < 0 || end < start) throw new Error(`${name}: cannot find the emitted batch array`);
    for (const batch of JSON.parse(src.slice(start + 2, end + 1))) {
      const data = batch.data || batch;
      const items = Array.isArray(data) ? data : data.items || data.questions || [];
      for (const it of items) if (it && it.id) ids.add(it.id);
    }
  }
  return ids;
}

const source = sourceIds();
const generated = generatedIds();
const onlySource = [...source].filter((id) => !generated.has(id)).sort();
const onlyGenerated = [...generated].filter((id) => !source.has(id)).sort();

console.log(`bank sets: ${sourceDir} ${source.size} ids, ${genDir} ${generated.size} ids`);

if (onlySource.length || onlyGenerated.length) {
  if (onlyGenerated.length) {
    console.error(`FAIL: ${onlyGenerated.length} id(s) in ${genDir} are not in ${sourceDir}:`);
    for (const id of onlyGenerated) console.error(`  ${id}`);
  }
  if (onlySource.length) {
    console.error(`FAIL: ${onlySource.length} id(s) in ${sourceDir} are missing from ${genDir}:`);
    for (const id of onlySource) console.error(`  ${id}`);
  }
  console.error('The generated bank is stale or hand-edited. Run scripts/bank-bundle.mjs, or delete');
  console.error('src/generated/bank so the build regenerates it, then rebuild.');
  process.exit(1);
}

console.log('OK: the bank and the generated bank carry the same ids.');
