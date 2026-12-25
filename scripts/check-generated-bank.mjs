/**
 * Two gates around the bank bundle, in the order the build runs them.
 *
 *   --pre    before scripts/bank-bundle.mjs emits anything: public/bank and src/generated/bank must
 *            carry the same item ids. This is the gate that catches a stale generated directory,
 *            which is how 47 removed ids - one of them dropped because its licence could not be
 *            verified - came within one plain `vite build` of being published.
 *   --post   after the bundle is emitted and before scripts/bank-counts.mjs writes index.json:
 *            the emitted bundle must hold the same number of items as public/bank. bank-counts
 *            counts the bundle, not the batch files, because the landing has to show what the app
 *            can serve; that is right, and it is exactly why the count must not be written from a
 *            bundle that disagrees with the bank.
 *
 * Both print what they compared and which directory each number came from, and print ids rather
 * than a count when the sets differ: a count says something is wrong, the ids say what.
 */
import fs from 'fs';
import path from 'path';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';

const stage = process.argv.includes('--post') ? 'post' : 'pre';
const sourceDir = BANK_INPUT;
const genDir = 'src/generated/bank';

function batchFiles() {
  return fs.readdirSync(sourceDir).filter((f) => /^batch-.*\.json$/.test(f)).sort();
}

function itemsOf(data) {
  if (Array.isArray(data)) return data;
  return data.items || data.questions || [];
}

function sourceItems() {
  const items = [];
  for (const name of batchFiles()) {
    for (const it of itemsOf(JSON.parse(fs.readFileSync(path.join(sourceDir, name), 'utf8')))) {
      if (it && it.id) items.push(it.id);
    }
  }
  return items;
}

function generatedItems() {
  const ids = [];
  if (!fs.existsSync(genDir)) return ids;
  for (const name of fs.readdirSync(genDir).filter((f) => /^(exam|review)-group-\d+\.ts$/.test(f)).sort()) {
    const src = fs.readFileSync(path.join(genDir, name), 'utf8');
    const start = src.indexOf('= [');
    const end = src.lastIndexOf('];');
    if (start < 0 || end < start) throw new Error(`${name}: cannot find the emitted batch array`);
    for (const batch of JSON.parse(src.slice(start + 2, end + 1))) {
      for (const it of itemsOf(batch.data || batch)) if (it && it.id) ids.push(it.id);
    }
  }
  return ids;
}

const source = sourceItems();
const generated = generatedItems();
const sourceSet = new Set(source);
const generatedSet = new Set(generated);

if (stage === 'pre') {
  const onlySource = [...sourceSet].filter((id) => !generatedSet.has(id)).sort();
  const onlyGenerated = [...generatedSet].filter((id) => !sourceSet.has(id)).sort();
  console.log(`bank sets before bundling: ${sourceDir} ${sourceSet.size} ids in ${batchFiles().length} files, ${genDir} ${generatedSet.size} ids`);
  if (onlySource.length || onlyGenerated.length) {
    if (onlyGenerated.length) {
      console.error(`FAIL: ${onlyGenerated.length} id(s) in ${genDir} are not in ${sourceDir}:`);
      for (const id of onlyGenerated) console.error(`  ${id}`);
    }
    if (onlySource.length) {
      console.error(`FAIL: ${onlySource.length} id(s) in ${sourceDir} are missing from ${genDir}:`);
      for (const id of onlySource) console.error(`  ${id}`);
    }
    console.error('The generated bank is stale or hand-edited. The build stops here rather than');
    console.error('bundling it: run scripts/bank-bundle.mjs, or delete src/generated/bank.');
    process.exit(1);
  }
  console.log('OK: the bank and the generated bank carry the same ids.');
  process.exit(0);
}

/* --post: the bundle has just been written. Compare item counts, not ids, because this gate sits
   between the bundle and the count that index.json publishes. */
console.log(`bank counts after bundling: ${sourceDir} ${source.length} items in ${batchFiles().length} files, ${genDir} ${generated.length} items`);
if (source.length !== generated.length) {
  console.error(`FAIL: the emitted bundle holds ${generated.length} items and ${sourceDir} holds ${source.length}.`);
  console.error(`  ${sourceDir}: ${source.length}`);
  console.error(`  ${genDir}: ${generated.length}`);
  const missing = [...sourceSet].filter((id) => !generatedSet.has(id)).sort();
  const extra = [...generatedSet].filter((id) => !sourceSet.has(id)).sort();
  if (extra.length) { console.error(`  in ${genDir} only (${extra.length}):`); for (const id of extra.slice(0, 40)) console.error(`    ${id}`); }
  if (missing.length) { console.error(`  in ${sourceDir} only (${missing.length}):`); for (const id of missing.slice(0, 40)) console.error(`    ${id}`); }
  console.error('index.json has not been written. Fix the bundle before the count is published.');
  process.exit(1);
}
console.log('OK: the emitted bundle holds the same number of items as the bank.');
