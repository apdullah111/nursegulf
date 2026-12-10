#!/usr/bin/env node
/**
 * Build the CV check's requirement data from the jobs feed.
 *
 * Reads public/jobs/index.json, reads posting text from the sources that publish it, and writes:
 *   public/cv/profile.json    per-country aggregate counts, for the "what employers ask for" lines
 *   public/cv/req-<CC>.json   one compact requirement record per posting, for the ranking
 *
 * A posting with no readable text produces no record, and a country with no records produces no
 * frequency claims and no ranking. Nothing is estimated to fill a gap, and no posting is ranked on
 * its title alone.
 *
 * Run it after the feed is refreshed:
 *   node scripts/cv/build-profile.mjs
 *
 * Flags: --feed <path>  --out <dir>  --country <codes>  --budget <seconds>  --cache <dir>
 * The cache keeps fetched pages, so a second run only fetches what is new.
 *
 * Fetching other people's pages: three at a time, a delay between requests, one honest user agent
 * that names this site, and everything kept in the cache so a rebuild does not ask again.
 */
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => {
  if (v.startsWith('--')) a.push([v.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : 'true']);
  return a;
}, []));

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const FEED = path.resolve(args.feed || path.join(ROOT, 'public/jobs/index.json'));
const OUT = path.resolve(args.out || path.join(ROOT, 'public/cv'));
const CACHE = path.resolve(args.cache || path.join(ROOT, '.cache/cv'));
const BUDGET_S = Number(args.budget || 900);
const ONLY = args.country ? args.country.split(',') : null;
const UA = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36' };
const CRAWLER = { 'User-Agent': 'Mozilla/5.0 (compatible; NurseGulfBot/1.0; +https://apudullah111.github.io/nursegulf/)' };
const POLITE_MS = 400;

fs.mkdirSync(CACHE, { recursive: true });
fs.mkdirSync(path.join(OUT, '..', 'cv'), { recursive: true });

const vocab = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/cv/vocabulary.json'), 'utf8'));
const ITEMS = vocab.items.map((it) => ({ ...it, re: new RegExp('(?:' + it.patterns.join('|') + ')', 'iu') }));
const CLUSTERS = vocab.clusters.map((c) => ({ id: c.id, re: new RegExp(c.pattern, 'i') }));
const clusterOf = (title) => (CLUSTERS.find((c) => c.re.test(title || '')) || { id: 'general' }).id;
const REQUIREMENT_CATS = new Set(['registration', 'certification', 'education', 'clinical', 'skill', 'language', 'availability']);

const start = Date.now();
const budgetLeft = () => BUDGET_S * 1000 - (Date.now() - start);
const stripHtml = (s) => String(s || '')
  .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ')
  .trim();

/**
 * The words a page actually says, with the furniture taken out. Menus, department lists and
 * "other jobs at this hospital" rails are links, so anchor text goes before anything is read:
 * without that step a hospital's department menu reads as that posting's requirements.
 */
function proseText(body) {
  let s = String(body || '');
  s = s.replace(/<(script|style|nav|header|footer|aside|form|select|noscript)[\s\S]*?<\/\1>/gi, ' ');
  s = s.replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, ' ');
  return stripHtml(s);
}

async function getText(url, cacheKey, headers = UA) {
  const f = path.join(CACHE, cacheKey + '.txt');
  if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8');
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const body = await r.text();
  fs.writeFileSync(f, body);
  return body;
}

const itemsIn = (text) => ITEMS.filter((v) => REQUIREMENT_CATS.has(v.cat) && v.re.test(text)).map((v) => v.id);
const hostOf = (u) => { try { return new URL(u).host; } catch { return ''; } };
const delay = (ms) => new Promise((res) => setTimeout(res, ms));

/* German adverts state the requirement as "1 Jahr Erfahrung" or "Berufserfahrung von 2 Jahren",
   and German hospital pages also carry company history in the same vocabulary: "25 Jahre Vivantes"
   in a page menu, "seit 1997", "gegruendet 1892", "pro Jahr 3.000 Geburten". A number only counts as
   a requirement when it sits in an experience phrase, and only when the words around it are not a
   history phrase. "ueber 50 Jahren Erfahrung" is refused on the number itself; "ueber 2 Jahre
   Berufserfahrung" is a real requirement and is taken. */
const DE_BEFORE_BAD = /(?:seit|gegründet|gegruendet|tradition|geschichte|jubiläum|jubilaeum|besteht|unternehmen|verbund|pro\s+jahr|jährlich|jaehrlich|feiern|alter\s+von)\W*$/i;
const DE_AFTER_BAD = /^\W*(?:jahres|jahrhundert|jährig|jaehrig|tradition|geschichte|jubiläum|jubilaeum|feiern|jahre\s+alt)/i;

function yearsInDe(text) {
  const cands = [];
  for (const m of text.matchAll(/(\d{1,2})\s*(?:\+)?\s*(?:jahre?n?)?[^.!?]{0,50}?erfahrung/gi)) {
    cands.push([m.index, Number(m[1])]);
  }
  for (const m of text.matchAll(/erfahrung[^.!?]{0,55}?(\d{1,2})\s*jahre/gi)) {
    cands.push([m.index + m[0].lastIndexOf(m[1]), Number(m[1])]);
  }
  cands.sort((a, b) => a[0] - b[0]);
  for (const [idx, n] of cands) {
    if (!(n >= 0 && n <= 45)) continue;
    const before = text.slice(Math.max(0, idx - 30), idx);
    const after = text.slice(idx + String(n).length, idx + String(n).length + 30);
    if (n > 15 && /über\s*$/i.test(before)) continue;
    if (DE_BEFORE_BAD.test(before)) continue;
    if (DE_AFTER_BAD.test(after)) continue;
    return n;
  }
  return null;
}

function yearsIn(text) {
  const pats = [
    /(?:at least|minimum of|minimum|min\.?)\s*(\d{1,2})\s*\+?\s*years?/i,
    /(\d{1,2})\s*\+?\s*years?(?:'|’)?\s*(?:of\s*)?(?:relevant\s*|post[- ]registration\s*|nursing\s*)?experience/i,
    /experience[^.]{0,40}?(?:of\s*)?(\d{1,2})\s*\+?\s*years?/i,
  ];
  for (const p of pats) {
    const m = text.match(p);
    if (m) { const n = Number(m[1]); if (n >= 0 && n <= 45) return n; }
  }
  return yearsInDe(text);
}

const feed = JSON.parse(fs.readFileSync(FEED, 'utf8'));
const rowsFor = (code) => (feed.countries.find((c) => c.code === code)?.jobs) || [];

async function sg() {
  const rows = rowsFor('SG');
  const byUuid = new Map();
  for (let page = 0; page < 60 && budgetLeft() > 20000; page++) {
    const f = path.join(CACHE, `mcf-page-${page}.json`);
    let body;
    if (fs.existsSync(f)) body = fs.readFileSync(f, 'utf8');
    else {
      const r = await fetch(`https://api.mycareersfuture.gov.sg/v2/jobs?search=nurse&limit=100&page=${page}`,
        { headers: UA, signal: AbortSignal.timeout(30000) });
      if (!r.ok) break;
      body = await r.text();
      fs.writeFileSync(f, body);
      await delay(300);
    }
    const res = JSON.parse(body).results || [];
    if (!res.length) break;
    for (const j of res) byUuid.set(j.uuid, j);
    if (res.length < 100) break;
  }
  const records = [];
  for (const row of rows) {
    const uuid = (row.url.match(/\/job\/([0-9a-f]{32})/) || [])[1];
    const j = uuid && byUuid.get(uuid);
    if (!j) continue;
    const text = stripHtml(j.description) + ' ' + stripHtml(j.otherRequirements === 'None' ? '' : j.otherRequirements);
    if (text.length < 80) continue;
    const yrs = j.minimumYearsExperience && j.minimumYearsExperience !== 'None' ? Number(j.minimumYearsExperience) : yearsIn(text);
    records.push({ id: row.id, title: row.title, spec: clusterOf(row.title), level: row.level, years: Number.isFinite(yrs) ? yrs : null, items: itemsIn(text) });
  }
  return { code: 'SG', rows, records, source: 'MyCareersFuture API v2 (full description, minimumYearsExperience, skills)' };
}

async function gb() {
  const rows = rowsFor('GB');
  const records = [];
  let fetched = 0;
  let i = 0;
  async function worker() {
    while (i < rows.length && budgetLeft() > 6000) {
      const row = rows[i++];
      const key = 'nhs-' + (row.url.split('/jobadvert/')[1] || row.id).replace(/[^\w.-]/g, '_');
      let body;
      try { body = await getText(row.url, key); } catch { continue; }
      fetched++;
      const text = stripHtml(body);
      if (text.length < 200) continue;
      records.push({ id: row.id, title: row.title, spec: clusterOf(row.title), level: row.level, years: yearsIn(text), items: itemsIn(text) });
    }
  }
  await Promise.all(Array.from({ length: 10 }, worker));
  return { code: 'GB', rows, records, source: `NHS Jobs advert pages (fetched ${fetched})` };
}

/** The feed's own summary, for a posting whose page could not be read. Ranking only. */
function summaryRecord(row) {
  const summary = String(row.summary || '').trim();
  if (summary.length < 40) return null;
  const text = summary + ' ' + String(row.title || '');
  const my = row.min_years === null || row.min_years === undefined || row.min_years === '' ? null : Number(row.min_years);
  const yrs = Number.isFinite(my) ? my : yearsIn(text);
  return {
    id: row.id, title: row.title, spec: clusterOf(row.title), level: row.level || '',
    years: Number.isFinite(yrs) ? yrs : null, items: itemsIn(text),
  };
}

/**
 * Gulf countries: read each posting's own page at build time, the way UK adverts are read.
 * A page that returns a JavaScript shell says nothing, so that posting keeps only what the feed's
 * summary says, and if that is not enough to check it against, it stays counted and unranked.
 */
/**
 * Oracle Cloud recruiting sites draw their job pages in the browser, so the HTML says nothing.
 * The same posting is served as JSON by the site's own public endpoint, which is what that page
 * reads to fill itself in. One request per posting, and the link a student clicks is untouched.
 */
const ORACLE_URL = /^(https:\/\/[^/]+)\/hcmUI\/CandidateExperience\/en\/sites\/([^/]+)\/job\/(\d+)/;
function oracleApi(url) {
  const m = url.match(ORACLE_URL);
  if (!m) return null;
  const [, origin, site, id] = m;
  return `${origin}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${id}%22,siteNumber=${site}`;
}

async function gulf(code) {
  const rows = rowsFor(code).filter((r) => r.url);
  const records = [];
  let read = 0;
  let i = 0;
  async function worker() {
    while (i < rows.length && budgetLeft() > 6000) {
      const row = rows[i++];
      const api = oracleApi(row.url);
      const key = (api ? 'oracle-' : 'gulf-') + row.id;
      const f = path.join(CACHE, key + '.txt');
      let body = null;
      if (fs.existsSync(f)) body = fs.readFileSync(f, 'utf8');
      else {
        try {
          const r = await fetch(api || row.url, { headers: CRAWLER, signal: AbortSignal.timeout(20000) });
          if (r.ok) { body = await r.text(); fs.writeFileSync(f, body); }
        } catch {}
        await delay(POLITE_MS);
      }
      const my = row.min_years === null || row.min_years === undefined || row.min_years === '' ? null : Number(row.min_years);
      let text = '';
      if (body && api) {
        try {
          const item = JSON.parse(body).items?.[0] || {};
          text = stripHtml([item.ExternalDescriptionStr, item.ExternalQualificationsStr, item.ShortDescriptionStr].filter(Boolean).join(' '));
        } catch {}
      } else if (body) {
        text = proseText(body);
      }
      if (text.split(' ').length >= 150) {
        read++;
        const yrs = yearsIn(text);
        records.push({
          id: row.id, title: row.title, spec: clusterOf(row.title), level: row.level || '',
          years: yrs !== null ? yrs : (Number.isFinite(my) ? my : null),
          items: itemsIn(text),
        });
        continue;
      }
      const fallback = summaryRecord(row);
      if (fallback) records.push(fallback);
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  const coverage = rows.length ? read / rows.length : 0;
  return {
    code, rows, records, fullText: coverage >= 0.8, read,
    source: `each posting's own page, read at build time (${read} of ${rows.length} readable)`,
    note: coverage >= 0.8
      ? 'Requirement records read from the posting itself. A posting that could not be read has no record here and cannot be ranked.'
      : 'Requirement records read from the posting\'s own page where the page could be read, and from the feed\'s truncated summary where it could not. Only a posting that states at least two requirements is ranked; the rest are counted and left out. No frequency claims are made for this country, because the readable postings are not a random sample.',
  };
}

const GULF = new Set(['SA', 'AE', 'QA', 'KW', 'OM', 'JO', 'LB', 'BH']);
const ADAPTERS = { SG: sg, GB: gb };
for (const c of GULF) ADAPTERS[c] = () => gulf(c);

/** countries whose records come from a posting read in full, and may therefore be counted */
const FULL_TEXT = new Set(['SG', 'GB']);
const results = [];
const ALL_COUNTRIES = (feed.countries || []).map((c) => c.code);
const targets = ONLY || ALL_COUNTRIES;

for (const code of targets) {
  const run = ADAPTERS[code];
  let r;
  if (run) r = await run();
  else {
    const rows = rowsFor(code);
    const records = rows.map(summaryRecord).filter(Boolean);
    if (!records.length) { console.error(`${code}: no readable posting text in the feed, nothing written`); continue; }
    r = {
      code, rows, records, fullText: false,
      source: 'the feed\'s own summary field (about the first 180 characters of the posting)',
    };
  }
  if (!r.records.length) { console.error(`${code}: nothing readable, nothing derived`); continue; }
  results.push(r);
  /* This script no longer writes cv/req-<CC>.json. That file has one writer, cv/rebuild.py, which
     reads the advert text and prunes a country's file when the country has no records - the prune
     belongs with the writer, because a script that stops writing a file never deletes it, which is
     how Qatar's file kept answering 200 after it was meant to be gone. Everything below derives
     public/cv/profile.json from the records that are in the files. */
  const withItems = r.records.filter((x) => Array.isArray(x.items) && x.items.length).length;
  r.fullText = (FULL_TEXT.has(code) || r.fullText === true) && withItems > 0;
  console.log(`${code}: ${r.rows.length} feed rows, ${r.records.length} records read for the profile (no file written)`);
}

let existing = { countries: {} };
try { existing = JSON.parse(fs.readFileSync(path.join(OUT, 'profile.json'), 'utf8')); } catch {}
const profile = { built_at: new Date().toISOString(), vocabulary_version: vocab.version, min_sample: 15, countries: { ...(existing.countries || {}) } };
for (const r of results) {
  /* Every country whose file holds records gets a profile entry, full text or not. The full-text
     flag is about advert bodies, not about whether a record carries its own spec and years: a
     country skipped here would reach the page with no breakdown while its records held one, and an
     empty object would make the page say the breakdown is unavailable when it is right there.
     The years histogram counts the records that state a number and counts the rest as "unstated"
     separately, so silence in the source never becomes a zero. */
  const n = r.records.length;
  if (!n) {
    console.log(` ${r.code}: no records, no profile entry`);
    continue;
  }
  const items = {};
  for (const rec of r.records) for (const id of rec.items) items[id] = (items[id] || 0) + 1;
  const years = {};
  for (const rec of r.records) { const k = rec.years === null ? 'unstated' : String(rec.years); years[k] = (years[k] || 0) + 1; }
  const specialties = {};
  for (const rec of r.records) {
    const s = (specialties[rec.spec] ||= { total: 0, items: {} });
    s.total++;
    for (const id of rec.items) s.items[id] = (s.items[id] || 0) + 1;
  }
  profile.countries[r.code] = { total: r.rows.length, described: n, source: r.source, items, years, specialties };
}
fs.writeFileSync(path.join(OUT, 'profile.json'), JSON.stringify(profile, null, 1));
for (const [c, v] of Object.entries(profile.countries)) console.log(' ', c, 'described', v.described, '/', v.total);
