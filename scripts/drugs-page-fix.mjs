/**
 * Rewrites every committed drug page with three fixes, uniformly, so no page is hand-edited.
 *
 * The fault this exists for: the drug pages carry their own CSS inline and their tables sit directly
 * in <main>. A sources table with long unbroken cells and an id column that could not wrap pushed the
 * document wider than the phone, so every drug page scrolled sideways. And twenty rows cited the
 * simulator's own uncalibrated estimate in the same shape as a label citation - an id in the id
 * column and a "document" name beside it - so an estimate read as if a label said it.
 *
 * Fixes, in the order they appear in a page:
 *   1. .s no longer forbids wrapping. It is worn by the id cell and by the inline [ref] markers; both
 *      were the widest thing on the page at 390px.
 *   2. Every table is wrapped in <div class="tw"> with max-width:100% and overflow-x:auto, so a wide
 *      table scrolls inside its own box instead of widening the document.
 *   3. The model-estimate rows lose their id and their document name: a badge in the id column,
 *      "No label source" in the document column, the caveat kept as a small line, and a tinted row
 *      with an amber left bar.
 *
 * Idempotent: a page already carrying the wrapper, the rule or the badge is left alone, so running it
 * twice reports zero changes.
 *
 * usage: node scripts/drugs-page-fix.mjs [--dry]
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'public/drugs';
const DRY = process.argv.includes('--dry');

const OLD_S = '.s{color:var(--muted);font-size:12px;white-space:nowrap}';
const NEW_S = '.s{color:var(--muted);font-size:12px}';
const TABLE_RULE = 'table{border-collapse:collapse;width:100%;margin:8px 0 0;font-size:14px}';
const EXTRA_CSS = [
  '.tw{max-width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch}',
  '.est td{background:var(--band)}',
  '.est td:first-child{border-left:3px solid var(--bandline)}',
  '.est-badge{font-size:11px;text-transform:uppercase;letter-spacing:.05em;border:1px solid var(--bandline);border-radius:4px;padding:1px 6px;color:#8a6a12;background:#fff;white-space:nowrap}',
  '@media (max-width:560px){table{font-size:13px}th,td{padding:5px 6px}.est-badge{white-space:normal}h1{font-size:26px}}@media (max-width:380px){h1{font-size:22px}}',
].join('');

const EST_ROWS = [
  {
    from: '<tr><td class="s">model-uncalibrated</td><td>Uncalibrated starting estimate, not a clinical value and not a measurement<br><span class="s">pd block</span></td>',
    to: '<tr class="est"><td><span class="est-badge">Model estimate</span></td><td>No label source<br><span class="s">Uncalibrated starting estimate, not a clinical value and not a measurement</span></td>',
  },
  {
    from: '<tr><td class="s">model-sim-curve</td><td>Simulator measured drug curve (internal calibration), not a clinical source<br><span class="s">drug census report, noradrenaline pressure arm</span></td>',
    to: '<tr class="est"><td><span class="est-badge">Simulator measurement</span></td><td>Internal calibration<br><span class="s">Simulator measured curve, not a clinical source</span></td>',
  },
];

let files = 0, cssFixed = 0, tablesWrapped = 0, estRows = 0;
const untouched = [];

for (const name of fs.readdirSync(ROOT).filter((f) => f.endsWith('.html')).sort()) {
  const file = path.join(ROOT, name);
  let html = fs.readFileSync(file, 'utf8');
  const before = html;

  if (html.includes(OLD_S)) { html = html.split(OLD_S).join(NEW_S); cssFixed++; }

  if (html.includes('@media (max-width:560px){table{font-size:13px}th,td{padding:5px 6px}.est-badge{white-space:normal}}')) {
    html = html.replace('@media (max-width:560px){table{font-size:13px}th,td{padding:5px 6px}.est-badge{white-space:normal}}',
      '@media (max-width:560px){table{font-size:13px}th,td{padding:5px 6px}.est-badge{white-space:normal}h1{font-size:26px}}@media (max-width:380px){h1{font-size:22px}}');
    cssFixed++;
  }

  if (html.includes('h1{overflow-wrap:anywhere}')) {
    html = html.split('h1{overflow-wrap:anywhere}}').join('h1{font-size:26px}}@media (max-width:380px){h1{font-size:22px}}');
    cssFixed++;
  }

  if (!html.includes('@media (max-width:560px)') && html.includes('.est-badge{')) {
    html = html.replace('.est-badge{font-size:11px;text-transform:uppercase;letter-spacing:.05em;border:1px solid var(--bandline);border-radius:4px;padding:1px 6px;color:#8a6a12;background:#fff;white-space:nowrap}',
      '.est-badge{font-size:11px;text-transform:uppercase;letter-spacing:.05em;border:1px solid var(--bandline);border-radius:4px;padding:1px 6px;color:#8a6a12;background:#fff;white-space:nowrap}@media (max-width:560px){table{font-size:13px}th,td{padding:5px 6px}.est-badge{white-space:normal}h1{font-size:26px}}@media (max-width:380px){h1{font-size:22px}}');
    cssFixed++;
  }

  if (!html.includes('.tw{max-width:100%')) {
    if (!html.includes(TABLE_RULE)) throw new Error(name + ': the table rule this script anchors on is missing');
    html = html.replace(TABLE_RULE, TABLE_RULE + EXTRA_CSS);
  }

  /* Wrap each table that is not already inside the wrapper. The pages carry no nested tables. */
  html = html.replace(/<table[\s\S]*?<\/table>/g, (block, offset, whole) => {
    const pre = whole.slice(Math.max(0, offset - 30), offset);
    if (pre.includes('<div class="tw">')) return block;
    tablesWrapped++;
    return '<div class="tw">' + block + '</div>';
  });

  if (html.includes('<span class="est-badge">Model estimate</span></td><td>No label source<br><span class="s">Simulator measured curve, internal calibration, not a clinical source</span>')) {
    html = html.replace('<span class="est-badge">Model estimate</span></td><td>No label source<br><span class="s">Simulator measured curve, internal calibration, not a clinical source</span>',
      '<span class="est-badge">Simulator measurement</span></td><td>Internal calibration<br><span class="s">Simulator measured curve, not a clinical source</span>');
    estRows++;
  }

  for (const row of EST_ROWS) {
    if (html.includes(row.from)) { html = html.split(row.from).join(row.to); estRows++; }
  }

  if (html !== before) {
    files++;
    if (!DRY) fs.writeFileSync(file, html);
  } else {
    untouched.push(name);
  }
}

console.log(`drug pages rewritten: ${files}${DRY ? ' (dry run, nothing written)' : ''}`);
console.log(`  .s nowrap removed on: ${cssFixed} pages`);
console.log(`  tables wrapped: ${tablesWrapped}`);
console.log(`  model-estimate rows restyled: ${estRows}`);
if (untouched.length) console.log(`  already clean: ${untouched.length}`);
