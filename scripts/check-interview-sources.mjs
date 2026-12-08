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
const SRC_LINE = /class="iv-src"/g;

const isPlainObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A source is usable when the renderer can read a label off it and it says where it came from. */
function sourceProblem(source, where) {
  if (source === undefined || source === null) return `${where}: no source at all`;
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

/** What the page must show, counted from the bank the same way the Read view renders it. */
export function expectedLines(c) {
  const items = (c.items || []).length;
  const hiring = c.hiring && c.hiring.source ? 1 : 0;
  const reports = (c.notes || []).filter((r) => r && r.source).length;
  return { items, hiring, reports, total: items + hiring + reports };
}

export function countProblems(bank, distDir) {
  const problems = [];
  const rows = [];
  for (const c of bank.collections || []) {
    const file = path.join(distDir, 'interview', c.id, 'index.html');
    const want = expectedLines(c);
    if (!fs.existsSync(file)) {
      problems.push(`${c.id}: no built page at ${file}`);
      continue;
    }
    const html = fs.readFileSync(file, 'utf8');
    const got = (html.match(SRC_LINE) || []).length;
    rows.push({ id: c.id, ...want, got });
    if (want.items === 0) {
      problems.push(`${c.id}: the bank holds no items, so a page with no source lines proves nothing`);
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
  return { problems, rows };
}

function loadBank(file = BANK) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function printRows(rows) {
  for (const r of rows) {
    console.log(`  ${r.id.padEnd(14)} items ${String(r.items).padStart(3)} + hiring ${r.hiring} + reports ${r.reports} = ${String(r.total).padStart(3)}  |  on the page ${String(r.got).padStart(3)}  ${r.got === r.total ? 'ok' : 'MISMATCH'}`);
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
    ['source is null', { collections: [{ id: 'x', items: [{ id: 'a', source: null }] }] }],
    ['source is missing', { collections: [{ id: 'x', items: [{ id: 'a' }] }] }],
    ['source.label is empty', { collections: [{ id: 'x', items: [{ id: 'a', source: { label: '  ', url: null } }] }] }],
    ['source.url is a number', { collections: [{ id: 'x', items: [{ id: 'a', source: { label: 'x', url: 7 } }] }] }],
    ['hiring source is an array', { collections: [{ id: 'x', items: [{ id: 'a', source: { label: 'x', url: null } }], hiring: { source: ['a', 'b'] } }] }],
  ];
  let ok = 0;
  if (shapeProblems(good).length) {
    console.error('self-test FAILED: the shape check rejects a bank that is fine');
    process.exit(1);
  }
  for (const [name, bank] of cases) {
    if (shapeProblems(bank).length) ok += 1;
    else console.error(`self-test FAILED: the shape check accepts a bank where ${name}`);
  }

  /* The count check, against throwaway pages: one honest page, then the same page with a line
     removed, then a page that is not there at all. */
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'iv-src-'));
  const bank = { collections: [{ id: 'x', items: [{ id: 'a', source: { label: 'x', url: null } }, { id: 'b', source: { label: 'y', url: null } }] }] };
  const page = (n) => `<article class="iv-q"></article>${'<p class="iv-src"><span>x</span></p>'.repeat(n)}`;
  fs.mkdirSync(path.join(tmp, 'interview', 'x'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'interview', 'x', 'index.html'), page(2));
  if (countProblems(bank, tmp).problems.length) {
    console.error('self-test FAILED: the count check rejects a page that is right');
    process.exit(1);
  }
  fs.writeFileSync(path.join(tmp, 'interview', 'x', 'index.html'), page(1));
  if (countProblems(bank, tmp).problems.length) ok += 1;
  else console.error('self-test FAILED: the count check accepts a page missing a source line');
  fs.rmSync(path.join(tmp, 'interview', 'x', 'index.html'));
  if (countProblems(bank, tmp).problems.length) ok += 1;
  else console.error('self-test FAILED: the count check accepts a missing page');
  fs.rmSync(tmp, { recursive: true, force: true });

  const kinds = cases.length + 2;
  if (ok !== kinds) {
    console.error(`self-test: ${ok} of ${kinds} bad cases rejected`);
    process.exit(1);
  }
  console.log(`self-test: both checks reject all ${kinds} kinds of bad data they are built to catch`);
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
  const n = loadBank().collections.reduce((t, c) => t + (c.items || []).length, 0);
  console.log(`interview sources: ${n} item(s) carry an object source with a label`);
} else if (arg === '--count') {
  const { problems, rows } = countProblems(loadBank(), DIST);
  printRows(rows);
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
