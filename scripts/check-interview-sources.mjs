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
 *             A hospital page is the exception, and it is an assertion rather than a skip: the
 *             owner's rule is that provenance stays in the data and in the credits ledger, never on
 *             the reading surface, so a hospital page must print no source line at all and this
 *             check fails if one appears. The general set still prints its lines and is still
 *             counted against the bank, which is what keeps a renderer that prints nothing from
 *             passing quietly at zero everywhere.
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
    /* A hospital page prints no source line. Zero is the assertion here, not an exemption: this is
       the line that fails if a source line comes back, whether from the renderer or from a hand
       edit. Rows still carry what the bank declares, so the printout says what was suppressed. */
    if (c.kind === 'hospital') {
      rows.push({ id: c.id, ...want, expectZero: true, got });
      if (got !== 0) problems.push(`${c.id}: ${got} source line(s) on a hospital page, which prints none (provenance stays in the data)`);
      continue;
    }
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
    const ok = r.expectZero ? r.got === 0 : r.got === r.total;
    const shown = r.expectZero ? `${String(r.got).padStart(3)}  ${ok ? 'ok' : 'MISMATCH'} (hospital: prints none, bank declares ${r.total})` : `${String(r.got).padStart(3)}  ${ok ? 'ok' : 'MISMATCH'}`;
    console.log(`  ${r.id.padEnd(14)} items ${String(r.all).padStart(3)}${r.sourceless ? ` (${r.sourceless} with no line)` : ''} + hiring ${r.hiring} + reports ${r.reports} = ${String(r.total).padStart(3)}  |  on the page ${shown}`);
  }
}

/* ------------------------------------------------------------------ licence */

/* The licence a cited item declares, read off the item itself. This bank carries it inside the
   source label, in brackets after the document's name - "(CC BY-NC-ND 4.0)", "(hospital patient
   information, no reuse terms stated)" - and the item is the only thing that knows it. An explicit
   source.licence wins when an item has one, so the day the field is added this reads it with no
   second edit. Nothing here holds a list of strings that are allowed: the licence is taken from the
   item and then classified by what it says, the way check-licences reads the practice bank. */
const TERMS = /(cc\s*by|cc0|public domain|open government licen[cs]e|licen[cs]e|copyright|\u00a9|all rights|reuse|prohibit|duplication|terms unresolved)/i;

export function licenceOf(source) {
  if (!isPlainObject(source)) return null;
  if (typeof source.licence === 'string' && source.licence.trim()) return source.licence.trim();
  const label = typeof source.label === 'string' ? source.label : '';
  for (const group of label.match(/\(([^()]*)\)/g) || []) {
    const inner = group.slice(1, -1);
    if (TERMS.test(inner)) return inner.trim();
  }
  /* A label can carry its terms inside a bracket that itself holds brackets - "(A.D.A.M. content,
     (c) 1997-2026 A.D.A.M., duplication or distribution prohibited)" - and a bracket that nests
     cannot be matched as a group. Reading the whole label for the phrase catches those, and it is
     the same phrase the families are built on, so nothing is admitted here that would be rejected
     one line up. */
  const loose = label.match(/(duplication or distribution prohibited|no reproduction|do not reproduce|no reuse terms stated|terms not stated|licence statement not captured|all rights (?:owned and )?reserved|cc\s*by[^,;)]*|cc0|public domain)/i);
  return loose ? loose[0].trim() : null;
}

/* Families, in the order they are tested. `usable` is a decision about what this bank may cite, not
   about what it may copy: the bank paraphrases and attributes, so a licence that reserves rights, or
   one that states no terms at all, is a licence we can cite a fact from and must say out loud. A
   licence that forbids reproduction of the content outright is one this bank has decided not to
   build on, and a string nobody can classify is not a pass - it is a decision somebody has to make. */
const LICENCE_FAMILIES = [
  ['forbidden', /(prohibit|no reproduction|do not reproduce|duplication or distribution)/i, false],
  ['cc by-nc', /cc\s*by[^)]*[-,]?\s*nc\b|non[-,]?commercial/i, true],
  ['cc by-nd', /cc\s*by[^)]*[-,]?\s*nd\b|no[-,]?deriv/i, true],
  ['cc by-sa', /cc\s*by[^)]*[-,]?\s*sa\b|share[-,]?alike/i, true],
  ['cc by', /cc\s*by/i, true],
  ['cc0 or public domain', /(cc0|public domain)/i, true],
  ['open government licence', /open government licen[cs]e/i, true],
  ['no terms stated', /(no reuse terms|terms not stated|licence statement not captured|not captured in the copy read)/i, true],
  /* A document whose terms could not be read is recorded as unresolved. That is a state a person
     put there on purpose after opening the document, and it is not the same as no terms stated -
     letting the two collapse into each other is how a broken extractor writes a claim. It is tested
     before rights reserved because the sentence that records it names the thing that was missing
     ("the document text carried no copyright line when read"), and a pattern reaching that word
     first would report a state nobody established. */
  ['terms unresolved', /(terms unresolved|terms could not be read)/i, true],
  ['rights reserved', /(all rights|\u00a9|copyright)/i, true],
];

export function licenceFamily(text) {
  if (!text) return null;
  for (const [name, re, usable] of LICENCE_FAMILIES) if (re.test(text)) return { name, usable };
  return { name: 'unclassified', usable: false };
}

/** Every cited item, hiring source and sourced report must declare terms the check can classify.
 *  A local policy is exempt: it is a rule inside the hospital, not a licensed document, and the
 *  renderer gives it its own line for that reason. */
export function licenceProblems(bank) {
  const problems = [];
  const warnings = [];
  const counts = new Map();
  const check = (source, where) => {
    if (!renders(source) || source.kind === 'policy') return;
    const text = licenceOf(source);
    if (!text) {
      problems.push(`${where}: cites a document and declares no licence or terms`);
      return;
    }
    const family = licenceFamily(text);
    counts.set(family.name, (counts.get(family.name) || 0) + 1);
    /* A licence that forbids reproduction is a warning, not a failure. This bank states the fact in
       its own words and attributes it, so a prohibition on copying the text does not stop a citation,
       and failing the build on one would push the data towards hiding the terms instead of recording
       them. What it does mean is that nothing here may reproduce the source, which no check can see. */
    if (family.name === 'forbidden') warnings.push(`${where}: terms "${text}" forbid reproduction - the item must state the fact in our words`);
    else if (!family.usable) problems.push(`${where}: licence "${text}" is ${family.name}, which this bank does not build on`);
  };
  for (const c of bank.collections || []) {
    for (const item of c.items || []) check(item.source, `${c.id}/${item.id}`);
    if (c.hiring) check(c.hiring.source, `${c.id}/hiring`);
    for (const [i, r] of (c.notes || []).entries()) if (r) check(r.source, `${c.id}/notes[${i}]`);
  }
  return { problems, warnings, counts };
}

/* A close paraphrase that follows the original's sentence order is a derivative, and a no-derivatives
   licence forbids that while leaving the fact itself free to state. No machine can tell a summary from
   a derivative, so this warns instead of failing: every cited item under an ND licence whose source
   line runs long enough to paraphrase more than a sentence is put in front of a person. */
export function ndWarnings(bank) {
  const out = [];
  for (const c of bank.collections || []) {
    for (const item of c.items || []) {
      const source = item.source;
      if (!renders(source) || source.kind === 'policy') continue;
      const text = licenceOf(source);
      if (!text) continue;
      if (!/nd/.test(licenceFamily(text).name)) continue;
      const label = String(source.label || '');
      const after = label.includes('): ') ? label.slice(label.lastIndexOf('): ') + 3) : label.slice(label.indexOf(': ') + 2);
      if (after.length > 120) out.push(`${c.id}/${item.id}: ${after.length}-character paraphrase on a no-derivatives licence - check it is the fact in our words, not the source's sentence order`);
    }
  }
  return out;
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
  /* A hospital page prints no source line, and the count has to refuse one that appears. This is
     the case that fails if the renderer starts printing again, or if somebody puts a line back by
     hand. It is the assertion the owner's rule rests on, so it lives in the build's self-test. */
  const hosp = { collections: [{ id: 'h', kind: 'hospital', photos: [{ src: 'photos/h.webp' }], items: [{ id: 'a', source: { label: 'x', url: 'https://example.test/a' } }], hiring: { lines: ['a'], source: { label: 'y', url: 'https://example.test/b' } } }] };
  fs.mkdirSync(path.join(tmp, 'interview', 'h'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'interview', 'h', 'index.html'), page(0));
  if (countProblems(hosp, tmp).problems.length) {
    console.error('self-test FAILED: the count check rejects a hospital page that prints no source line');
    process.exit(1);
  }
  fs.writeFileSync(path.join(tmp, 'interview', 'h', 'index.html'), page(2));
  if (countProblems(hosp, tmp).problems.length) ok += 1;
  else console.error('self-test FAILED: the count check accepts source lines on a hospital page');
  fs.rmSync(tmp, { recursive: true, force: true });


  /* The licence check. Each case is a cited item whose terms are wrong in one way, and the check
     has to reject every one of them; a permissive licence and a declared no-terms statement have to
     pass, or the gate would push the bank towards inventing a licence it does not have. */
  const cited = (label) => ({ collections: [{ id: 'x', items: [{ id: 'a', source: { kind: 'document', label, url: 'https://example.test/a' } }] }] });
  const licenceBad = [
    ['a cited item declares no terms', cited('NICE NG185 Acute coronary syndromes; read 8 Dec 2026')],
    ['a licence nobody can classify', cited('Some chapter (open access, all usual conditions apply); read 8 Dec 2026')],
  ];
  const licenceGood = [
    ['a cc by licence', cited('Chapter (CC BY 4.0): the fact; read 8 Dec 2026')],
    ['a no-derivatives licence', cited('Chapter (CC BY-NC-ND 4.0): the fact; read 8 Dec 2026')],
    ['a document that states no terms', cited('Fact sheet (hospital patient information, no reuse terms stated): the fact; read 8 Dec 2026')],
    ['a local policy', { collections: [{ id: 'x', items: [{ id: 'a', source: { kind: 'policy', label: 'Controlled drugs policy' } }] }] }],
    /* A licence that forbids reproduction is recorded and warned about, not failed: the bank states
       the fact in its own words, so the prohibition stops copying, not citation. */
    ['a licence that forbids reproduction', cited('Patient handout (duplication or distribution prohibited); read 8 Dec 2026')],
  ];
  for (const [name, bank] of licenceBad) {
    if (licenceProblems(bank).problems.length) ok += 1;
    else console.error(`self-test FAILED: the licence check accepts a bank where ${name}`);
  }
  for (const [name, bank] of licenceGood) {
    if (licenceProblems(bank).problems.length) console.error(`self-test FAILED: the licence check rejects a bank where ${name}`);
  }
  /* An item left unresolved on purpose records why in a sentence that can contain the word
     "copyright". The families are tested in order, so that sentence must still be read as
     unresolved rather than as a licence anybody established. */
  const unresolvedCase = cited('Some code (terms unresolved: the document text carried no copyright line when read); read 8 Dec 2026');
  if (licenceFamily(licenceOf(unresolvedCase.collections[0].items[0].source)).name === 'terms unresolved') ok += 1;
  else console.error('self-test FAILED: an unresolved label that names the missing copyright line is read as rights reserved');
  if (ok !== cases.length + 5 + licenceBad.length + 1) {
    console.error(`self-test: ${ok} of ${cases.length + 5 + licenceBad.length + 1} bad cases rejected`);
    process.exit(1);
  }
  console.log(`self-test: the three checks reject all ${ok} kinds of bad data they are built to catch, and an item with no source is counted rather than failed`);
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
  const lic = licenceProblems(loadBank());
  if (lic.problems.length) {
    const byFamily = [...lic.counts.entries()].map(([n, v]) => `${v} ${n}`).join(', ');
    console.error(`FAIL: ${lic.problems.length} cited source(s) do not declare a licence this bank can stand behind` + (byFamily ? ` (declared: ${byFamily})` : '') + ':');
    for (const p of lic.problems) console.error(`  ${p}`);
    process.exit(1);
  }
  for (const w of lic.warnings) console.warn(`WARN: ${w}`);
  for (const w of ndWarnings(loadBank())) console.warn(`WARN: ${w}`);
  const all = loadBank().collections.reduce((t, c) => t + (c.items || []).length, 0);
  const withSource = loadBank().collections.reduce((t, c) => t + (c.items || []).filter((i) => i.source).length, 0);
  const none = [];
  for (const c of loadBank().collections) for (const i of c.items || []) if (!i.source) none.push(`${c.id}/${i.id}`);
  console.log(`interview sources: ${withSource} of ${all} item(s) carry an object source with a label` +
    (none.length ? `; ${none.length} carry none on purpose: ${none.join(', ')}` : ''));
} else if (arg === '--licence') {
  const { problems, warnings, counts } = licenceProblems(loadBank());
  console.log('licences declared by cited sources: ' + ([...counts.entries()].map(([n, v]) => `${v} ${n}`).join(', ') || 'none'));
  if (problems.length) {
    console.error(`FAIL: ${problems.length} cited source(s) do not declare a licence this bank can stand behind:`);
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log('interview licences: every cited source declares terms the check can classify');
  for (const w of (warnings || [])) console.log('warning: ' + w);
  for (const w of ndWarnings(loadBank())) console.log('warning: ' + w);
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
  console.log(`interview source lines: hospital pages print none, and every other collection's page carries one line per item, hiring source and sourced report`);
} else {
  console.error('usage: check-interview-sources.mjs --shape | --count | --licence | --self-test');
  process.exit(2);
}
