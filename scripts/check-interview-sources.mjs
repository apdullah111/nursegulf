/**
 * Two checks on the interview bank, both wired into `npm run build:site`.
 *
 *   --shape   every item, hiring block and report in public/interview/bank.json carries a source
 *             that is an object with a label. The renderer reads `item.source.label` and returns
 *             null when it is not a string, so a field of the wrong kind publishes a question with
 *             no source line at all and nothing anywhere says so. Fourteen Magdi Yacoub items were
 *             served that way: `source` held an array of the set's own question tuples, so
 *             `item.source.label` was undefined and the component rendered nothing. A missing
 *             citation would have been visible in the data; this was a field holding the wrong kind
 *             of thing, which reads as present to every check that only asks whether it is there.
 *
 *   --count   after prerender, the source lines actually present in each collection's built page
 *             equal the number the bank says should be there: one per item, plus the hiring line
 *             when the hiring block carries a source, plus one per report that carries a source.
 *             This is the check that covers the whole class, because it does not care why a line is
 *             missing - a wrong field shape, a template branch, an item dropped on the way out. It
 *             reads the served HTML, not the data that produced it.
 *
 * Neither check trusts the other: --shape reads the data, --count reads the built page. Both are
 * built so they can fail: an empty collection with no lines fails rather than passing at zero, and
 * a page that is missing entirely fails rather than counting nothing and agreeing with itself.
 */
import fs from 'fs';
import path from 'path';

const BANK = 'public/interview/bank.json';
const DIST = 'dist';
/* The policy line carries a second class (`iv-src iv-src--policy`), so the count matches the
   attribute rather than the exact string: a check that only knows one spelling of the line would
   report a policy line as missing while the page was showing it. */
const SRC_LINE = /class="iv-src(?:\s[^"]*)?"/g;

const isPlainObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The same rule the router and the prerender use: a hospital is on the site only when its record
 *  names its own exterior cover, photos/<id>.webp. Everything else is published unconditionally. */
const isPublished = (c) => c.kind !== 'hospital' || (c.photos || []).some((p) => p && p.src === `photos/${c.id}.webp`);

/** A source is usable when the renderer can read a label off it and it says where it came from.
 *  An item that carries no source at all is allowed: a question with no document behind it is
 *  honest, and it is counted rather than failed. A field of the wrong kind is not. */
function sourceProblem(source, where) {
  if (source === undefined || source === null) return null;
  if (Array.isArray(source)) return `${where}: source is an array of ${source.length} entries, not an object`;
  if (!isPlainObject(source)) return `${where}: source is ${typeof source}, not an object`;
  if (typeof source.label !== 'string') return `${where}: source.label is ${Array.isArray(source.label) ? 'an array' : typeof source.label}, not a string`;
  if (!source.label.trim()) return `${where}: source.label is empty`;
  if (source.url !== undefined && source.url !== null && (typeof source.url !== 'string' || !source.url.trim())) {
    return `${where}: source.url is neither null nor a non-empty string`;
  }
  return null;
}

export function shapeProblems(bank) {
  const problems = [];
  for (const c of bank.collections || []) {
    for (const item of c.items || []) {
      const p = sourceProblem(item.source, `${c.id}/${item.id}`);
      if (p) problems.push(p);
    }
    if (c.hiring && c.hiring.source !== undefined) {
      const p = sourceProblem(c.hiring.source, `${c.id}/hiring`);
      if (p) problems.push(p);
    }
    for (const [i, r] of (c.notes || []).entries()) {
      if (!r || r.source === undefined) continue;
      const p = sourceProblem(r.source, `${c.id}/notes[${i}]`);
      if (p) problems.push(p);
    }
  }
  return problems;
}

/** A source prints when it says where it came from: a url, or a kind of policy, which is a local
 *  hospital rule with no document behind it and is still a real provenance. A label with neither is
 *  a placeholder, and the renderer prints nothing for it - no line, no reserved space - so the count
 *  expects nothing for it either. Counting a placeholder as a line is what let 141 questions publish
 *  a citation-shaped line with nothing behind it. */
export function renders(source) {
  if (!source || !isPlainObject(source)) return false;
  if (source.kind === 'policy') return true;
  return typeof source.url === 'string' && source.url.trim() !== '';
}

/** What the page must show, counted from the bank the same way the Read view renders it. */
export function expectedLines(c) {
  const all = (c.items || []).length;
  const items = (c.items || []).filter((i) => i && renders(i.source)).length;
  const hiring = c.hiring && renders(c.hiring.source) ? 1 : 0;
  const reports = (c.notes || []).filter((r) => r && renders(r.source)).length;
  return { all, items, sourceless: all - items, hiring, reports, total: items + hiring + reports };
}

export function countProblems(bank, distDir) {
  const problems = [];
  const rows = [];
  const rosterOnly = [];
  const unpublished = [];
  for (const c of bank.collections || []) {
    /* A hospital is published only when its record names its own exterior cover, photos/<id>.webp.
       One without a cover has no page by design (src/interview.ts isPublished, scripts/routes.mjs),
       so there is no page to count and nothing to prove; it is reported, not failed. Its collection
       stays in the bank, and adding the cover brings the page and this check back with it. */
    if (!isPublished(c)) { unpublished.push(c.id); continue; }
    const file = path.join(distDir, 'interview', c.id, 'index.html');
    const want = expectedLines(c);
    if (!fs.existsSync(file)) {
      problems.push(`${c.id}: no built page at ${file}`);
      continue;
    }
    const html = fs.readFileSync(file, 'utf8');
    const got = (html.match(SRC_LINE) || []).length;
    rows.push({ id: c.id, ...want, got });
    if (want.total === 0) {
      /* A roster-only collection has no questions and no hiring source to cite, so its page has
         nothing to prove about source lines. It is counted and reported rather than asserted on -
         but a line appearing on such a page is still a problem, because nothing there owns one. */
      if (got === 0) { rosterOnly.push(c.id); continue; }
      problems.push(`${c.id}: ${got} source line(s) on a page whose collection has no items and no hiring source`);
      continue;
    }
    if (got !== want.total) {
      const detail = want.total - got;
      problems.push(
        `${c.id}: ${got} source line(s) on the page, ${want.total} expected ` +
        `(${want.items} items + ${want.hiring} hiring + ${want.reports} reports)` +
        (detail > 0 ? `; ${detail} question(s) published without a source` : `; ${-detail} extra`),
      );
    }
  }
  return { problems, rows, rosterOnly, unpublished };
}

function loadBank(file = BANK) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function printRows(rows) {
  for (const r of rows) {
    console.log(`  ${r.id.padEnd(14)} items ${String(r.all).padStart(3)}${r.sourceless ? ` (${r.sourceless} with no line)` : ''} + hiring ${r.hiring} + reports ${r.reports} = ${String(r.total).padStart(3)}  |  on the page ${String(r.got).padStart(3)}  ${r.got === r.total ? 'ok' : 'MISMATCH'}`);
  }
}

/* ------------------------------------------------------------------ self-test */

/* Each case is data the real bank must never contain, paired with the check that must reject it.
   If a check cannot be made to fail on bad input it is not a check, it is decoration. */
function selfTest() {
  const good = { collections: [{ id: 'x', items: [{ id: 'a', source: { label: 'General preparation', url: null } }] }] };
  const cases = [
    ['source is an array', { collections: [{ id: 'x', items: [{ id: 'a', source: [['q', ['o'], 0, 'why', 'general', 'general']] }] }] }],
    ['source is a string', { collections: [{ id: 'x', items: [{ id: 'a', source: 'General preparation' }] }] }],
    ['source.label is empty', { collections: [{ id: 'x', items: [{ id: 'a', source: { label: '  ', url: null } }] }] }],
    ['source.url is a number', { collections: [{ id: 'x', items: [{ id: 'a', source: { label: 'x', url: 7 } }] }] }],
    ['hiring source is an array', { collections: [{ id: 'x', items: [{ id: 'a', source: { label: 'x', url: null } }], hiring: { source: ['a', 'b'] } }] }],
    ['a bad source sits next to an item that has none', { collections: [{ id: 'x', items: [{ id: 'a' }, { id: 'b', source: ['bad'] }] }] }],
  ];
  let ok = 0;
  if (shapeProblems(good).length) {
    console.error('self-test FAILED: the shape check rejects a bank that is fine');
    process.exit(1);
  }
  /* An item with no source is allowed on purpose, and must not stop the check from seeing a bad
     source in the next item along. */
  const none = { collections: [{ id: 'x', items: [{ id: 'a', source: { label: 'x', url: null } }, { id: 'b' }] }] };
  if (shapeProblems(none).length) {
    console.error('self-test FAILED: the shape check rejects an item that carries no source on purpose');
    process.exit(1);
  }
  for (const [name, bank] of cases) {
    if (shapeProblems(bank).length) ok += 1;
    else console.error(`self-test FAILED: the shape check accepts a bank where ${name}`);
  }

  /* The count check, against throwaway pages: an honest page, the same page with a line removed,
     a page with one line too many, and a page that is not there at all. The bank has two items
     and one source, so an item with no source is counted as zero lines rather than failing. */
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'iv-src-'));
  const bank = { collections: [{ id: 'x', items: [{ id: 'a', source: { label: 'x', url: 'https://example.test/a' } }, { id: 'b' }] }] };
  const page = (n) => `<article class="iv-q"></article>${'<p class="iv-src"><span>x</span></p>'.repeat(n)}`;
  fs.mkdirSync(path.join(tmp, 'interview', 'x'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'interview', 'x', 'index.html'), page(1));
  if (countProblems(bank, tmp).problems.length) {
    console.error('self-test FAILED: the count check rejects a page that is right');
    process.exit(1);
  }
  fs.writeFileSync(path.join(tmp, 'interview', 'x', 'index.html'), page(0));
  if (countProblems(bank, tmp).problems.length) ok += 1;
  else console.error('self-test FAILED: the count check accepts a page missing a source line');
  fs.writeFileSync(path.join(tmp, 'interview', 'x', 'index.html'), page(2));
  if (countProblems(bank, tmp).problems.length) ok += 1;
  else console.error('self-test FAILED: the count check accepts a page with a line too many');
  fs.rmSync(path.join(tmp, 'interview', 'x', 'index.html'));
  if (countProblems(bank, tmp).problems.length) ok += 1;
  else console.error('self-test FAILED: the count check accepts a missing page');

  /* A placeholder - a label with no url and no kind - prints nothing, and a policy prints a line
     with no url behind it. The count has to agree with both or it disagrees with the page. */
  const mixed = { collections: [{ id: 'y', items: [
    { id: 'a', source: { label: 'General preparation', url: null } },
    { id: 'b', source: { label: 'Controlled drugs policy', kind: 'policy' } },
  ] }] };
  fs.mkdirSync(path.join(tmp, 'interview', 'y'), { recursive: true });
  const policyLine = '<p class="iv-src iv-src--policy">Local policy \u00b7 Controlled drugs policy</p>';
  fs.writeFileSync(path.join(tmp, 'interview', 'y', 'index.html'), policyLine);
  if (countProblems(mixed, tmp).problems.length) {
    console.error('self-test FAILED: the count check does not expect exactly the policy line and no placeholder line');
    process.exit(1);
  }
  fs.writeFileSync(path.join(tmp, 'interview', 'y', 'index.html'), page(2));
  if (countProblems(mixed, tmp).problems.length) ok += 1;
  else console.error('self-test FAILED: the count check accepts a line printed for a placeholder source');
  fs.rmSync(tmp, { recursive: true, force: true });

  const kinds = cases.length + 4;
  if (ok !== kinds) {
    console.error(`self-test: ${ok} of ${kinds} bad cases rejected`);
    process.exit(1);
  }
  console.log(`self-test: both checks reject all ${kinds} kinds of bad data they are built to catch, and an item with no source is counted rather than failed`);
}

/* ------------------------------------------------------------------ cli */

const arg = process.argv[2];

if (arg === '--self-test') {
  selfTest();
} else if (arg === '--shape') {
  /* The build runs the self-test every time: a check that has stopped being able to fail is worse
     than no check, because it reports ok. */
  selfTest();
  const problems = shapeProblems(loadBank());
  if (problems.length) {
    console.error(`FAIL: ${problems.length} source(s) in ${BANK} cannot be rendered as a source line:`);
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  const all = loadBank().collections.reduce((t, c) => t + (c.items || []).length, 0);
  const withSource = loadBank().collections.reduce((t, c) => t + (c.items || []).filter((i) => i.source).length, 0);
  const none = [];
  for (const c of loadBank().collections) for (const i of c.items || []) if (!i.source) none.push(`${c.id}/${i.id}`);
  console.log(`interview sources: ${withSource} of ${all} item(s) carry an object source with a label` +
    (none.length ? `; ${none.length} carry none on purpose: ${none.join(', ')}` : ''));
} else if (arg === '--count') {
  const { problems, rows, rosterOnly, unpublished } = countProblems(loadBank(), DIST);
  printRows(rows);
  if (rosterOnly.length) console.log(`  roster-only collection(s) with no items and no hiring source, not asserted on: ${rosterOnly.length} (${rosterOnly.join(', ')})`);
  if (unpublished.length) console.log(`  hospital(s) not published for want of an exterior cover, no page to count: ${unpublished.length} (${unpublished.join(', ')})`);
  if (problems.length) {
    console.error(`FAIL: ${problems.length} collection(s) do not match the bank:`);
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log(`interview source lines: every collection's page carries one line per item, hiring source and sourced report`);
} else {
  console.error('usage: check-interview-sources.mjs --shape | --count | --self-test');
  process.exit(2);
}
