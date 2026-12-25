/* Feed paths are site-root paths, never page-relative: a page at /pathway/egypt/ must ask the
   site root for its data, not its own folder. */
const BASE = (import.meta as any).env?.BASE_URL || '/';
// Jobs feed reader.
//
// The feed is written once a day by a separate collector to /jobs/index.json in the repo
// root (served at runtime as jobs/index.json). Nothing here invents a country, a count or a
// listing: every row on screen came out of that file. A missing or broken file is a distinct
// state from "no jobs", and the two are never allowed to look the same.

/** the feed's own level when it sends one; empty when the row has to be read from its title */
export type Level = 'entry' | 'advanced' | 'specialist' | '';

export type Salary = {
  min: number;
  max: number;
  currency: string;
  period: 'hour' | 'month' | 'year';
  /** the feed could not read a figure from the posting and sent a range instead */
  estimated: boolean;
};

export type Job = {
  id: string;
  title: string;
  employer: string;
  city: string;
  cities?: string[];
  url: string;
  posted: string;
  /** the employer's own closing date, when the board publishes one */
  deadline: string;
  /** every requisition this card stands for, when one board published the same job more than once */
  requisitions?: Job[];
  /** the feed's own warning that the board may have taken this requisition down. A fact about the
      sweep, and it decides nothing except that this row never becomes the card for its group. */
  possiblyClosed?: boolean;
  /** the feed's own record that the board advertised this posting more than a year ago. A fact
      about the row, not a verdict on the employer: it decides only what the card says. */
  olderThanAYear?: boolean;
  /** the date the link sweep last probed this posting's URL, from the feed's own record.
      A fact about the check, not a claim that the posting is still open. */
  last_checked: string;
  source: string;
  sector: string;
  level: Level;
  salary: Salary | null;
};

export type Country = {
  code: string;
  name: string;
  nameAr: string;
  /** the feed's own short line about the route, shown verbatim above the country's list and only
      when the feed publishes one; never invented, never a second sentence of methodology */
  note: string;
  jobs: Job[];
};

export type Feed = {
  generatedAt: string | null;
  countries: Country[];
  total?: number;
  /** the feed's own checked/unchecked counts, written by the collector from the same field the
      card badge reads. Absent when the feed predates the field, never invented here. */
  linkCheck?: { checked: number; unchecked: number; total: number; checked_through: string };
};

export type JobsState =
  | { kind: 'loading' }
  | { kind: 'ok'; feed: Feed; skipped: number }
  | { kind: 'missing' }
  | { kind: 'error'; detail: string };

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const httpUrl = (v: unknown) => {
  const s = str(v);
  return /^https?:\/\//i.test(s) ? s : '';
};

const postedValue = (j: Job) => {
  const t = Date.parse(j.posted);
  return Number.isNaN(t) ? -1 : t;
};

const PERIODS: Salary['period'][] = ['hour', 'month', 'year'];

/** a pay range is only used when it is complete enough to print honestly: a real minimum and a currency */
function parseSalary(raw: any): Salary | null {
  if (!raw || typeof raw !== 'object') return null;
  const min = typeof raw.min === 'number' && Number.isFinite(raw.min) && raw.min > 0 ? raw.min : null;
  if (min === null) return null;
  const currency = str(raw.currency).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return null;
  const period = str(raw.period).toLowerCase() as Salary['period'];
  if (!PERIODS.includes(period)) return null;
  const rawMax = typeof raw.max === 'number' && Number.isFinite(raw.max) ? raw.max : min;
  const max = rawMax >= min ? rawMax : min;
  return { min, max, currency, period, estimated: raw.estimated === true };
}

/** newest posting first; anything with an unusable date sinks to the bottom */
export const byNewest = (a: Job, b: Job) =>
  postedValue(b) - postedValue(a) || a.title.localeCompare(b.title);

/**
 * Read the feed defensively. A row without a title, an employer or a real http(s) link is
 * dropped and counted, because a job row that cannot link out to the source posting has no
 * business on the page.
 */
export function normalise(raw: any): { feed: Feed; skipped: number } {
  let skipped = 0;
  const countries: Country[] = [];
  const seenCountry = new Set<string>();
  const rawCountries = Array.isArray(raw?.countries) ? raw.countries : [];

  for (const c of rawCountries) {
    const code = str(c?.code).toUpperCase();
    const name = str(c?.name);
    if (!code || !name || seenCountry.has(code)) {
      skipped += 1;
      continue;
    }
    seenCountry.add(code);

    const jobs: Job[] = [];
    const seenJob = new Set<string>();
    for (const j of Array.isArray(c?.jobs) ? c.jobs : []) {
      const url = httpUrl(j?.url);
      const title = str(j?.title);
      const employer = str(j?.employer);
      const id = str(j?.id) || url;
      if (!title || !employer || !url || seenJob.has(id)) {
        skipped += 1;
        continue;
      }
      seenJob.add(id);
      const level = str(j?.level).toLowerCase();
      jobs.push({
        id,
        title,
        employer,
        city: str(j?.city),
        url,
        posted: str(j?.posted),
        deadline: str(j?.deadline),
        possiblyClosed: j?.possibly_closed === true,
        olderThanAYear: j?.older_than_a_year === true,
        last_checked: str(j?.last_checked),
        source: str(j?.source),
        sector: str(j?.sector),
        level: level === 'entry' || level === 'advanced' || level === 'specialist' ? (level as Level) : '',
        salary: parseSalary(j?.salary),
      });
    }
    jobs.sort(byBestForYou);
    countries.push({ code, name, nameAr: str(c?.name_ar), note: str(c?.note), jobs });
  }

  return { feed: { generatedAt: str(raw?.generated_at) || null, countries }, skipped };
}

export async function loadJobs(): Promise<JobsState> {
  let res: Response;
  try {
    res = await fetch(BASE + 'jobs/index.json', { cache: 'no-store' });
  } catch {
    return { kind: 'missing' };
  }
  if (res.status === 404) return { kind: 'missing' };
  if (!res.ok) return { kind: 'error', detail: `The feed answered with HTTP ${res.status}.` };
  let raw: any;
  try {
    raw = await res.json();
  } catch {
    return { kind: 'error', detail: 'The feed file is not readable as JSON.' };
  }
  if (!raw || !Array.isArray(raw.countries)) {
    return { kind: 'error', detail: 'The feed file loaded but has no countries list.' };
  }
  return { kind: 'ok', ...normalise(raw) };
}

/** jobs per country come from the rows themselves, never from the feed's own count field */
export const totalJobs = (feed: Feed) => feed.countries.reduce((n, c) => n + c.jobs.length, 0);

export const fmtDate = (iso: string) => {
  const d = new Date(iso);
  if (!iso || Number.isNaN(+d)) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

export const fmtStamp = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(+d)) return '';
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/** hours since the feed was generated, or null when it carries no usable timestamp */
export const feedAgeHours = (iso: string | null) => {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return (Date.now() - t) / 3600000;
};


// ---------- who the job is for ----------
//
// Three groups, in the order a registered nurse with a bachelor's wants them: his own level
// first, specialist and advanced posts next, leadership and anything unrecognised last.
// The feed may send its own `level`; when it does that wins and the title is not read at all.

const LEADERSHIP = /\b(directors?|chiefs?|managers?|matrons?|consultants?|superintendents?|head of|dean|executives?)\b/i;
const ADVANCED = /\b(charge nurses?|sisters?|head nurses?|clinical nurse specialists?|nurse specialists?|specialists?|nurse practitioners?|practitioners?|nurse educators?|educators?|midwives?|theatre|operating|icu|intensive care|critical care|emergency|a&e|er|advanced|senior|coordinators?|team lead|lead nurses?)\b/i;
const ENTRY = /\b(staff nurses?|registered nurses?|registered general nurses?|practice nurses?|community nurses?|newly qualified|newly-qualified|graduate nurses?|nurses?|rn|rgn)\b/i;

/** 0 = his level, 1 = advanced and specialist, 2 = leadership and everything else */
export function titleGroup(title: string): 0 | 1 | 2 {
  if (LEADERSHIP.test(title)) return 2;
  if (ADVANCED.test(title)) return 1;
  if (ENTRY.test(title)) return 0;
  return 2;
}

export const levelGroup = (job: Job): 0 | 1 | 2 => {
  if (job.level === 'entry') return 0;
  if (job.level === 'advanced' || job.level === 'specialist') return 1;
  return titleGroup(job.title);
};

/** the default order: his level first, newest first inside each group */
export const byBestForYou = (a: Job, b: Job) => levelGroup(a) - levelGroup(b) || byNewest(a, b);

/** the midpoint of the range, annualised for ranking only; the card always shows pay as stated */
const annualPay = (s: Salary) => {
  const mid = (s.min + s.max) / 2;
  return s.period === 'hour' ? mid * 2080 : s.period === 'month' ? mid * 12 : mid;
};
const payRank = (job: Job) => (job.salary ? annualPay(job.salary) : -1);

/** highest stated pay first, rows with no stated pay after them, level order as the tiebreak */
export const byHighestPay = (a: Job, b: Job) => payRank(b) - payRank(a) || byBestForYou(a, b);

const closingValue = (j: Job) => {
  const t = Date.parse(j.deadline);
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
};

/** soonest closing date first; a row with no closing date sorts after every dated one */
/** The card for a group of requisitions: one the sweep did not flag comes before one it did, then
    the newest posted date, then the URL so the order is stable. A row with no posted date sorts
    behind any row that has one, because "unknown" is not "recent". */
export const byCardOrder = (a: Job, b: Job) =>
  Number(!!a.possiblyClosed) - Number(!!b.possiblyClosed)
  || (b.posted || '').localeCompare(a.posted || '')
  || a.url.localeCompare(b.url);

export const byClosingSoonest = (a: Job, b: Job) =>
  (closingValue(a) === closingValue(b) ? 0 : closingValue(a) < closingValue(b) ? -1 : 1) || a.url.localeCompare(b.url);

/**
 * One board can publish the same job many times over - Queensland lists a vacancy once per
 * requisition - and a reader should not have to read the same title fourteen times. Rows that
 * share title, employer and city become one card carrying every requisition, so no URL is lost
 * and the count of vacancies stays the board's own number.
 */
/** The advert's own identity, with the search terms a board appends stripped off. Two URLs that
    differ only in a query parameter the search added are one posting, not two. */
const TRACKING_PARAM = /^(utm_.*|career_page_search|ref|src|gclid|fbclid|mc_cid|mc_eid|page|lang|source|_gl)$/i;
const canonicalKey = (j: Job): string => {
  try {
    const u = new URL(j.url);
    const jn = u.searchParams.get('in_jnCounter');
    if (jn) return `jn:${jn}`;
    /* Strip only the parameters a board added for its own search, never the one that names the
       advert. Stripping the whole query made every posting a board publishes on one path with its
       id in the query a single advert: Saudi Arabia showed 15 listings for 24 vacancies with 21
       links reachable, Lebanon 1 listing for 4, Italy 1 listing for 28 (2026-12-16). */
    const keep = [...u.searchParams.entries()].filter(([k]) => !TRACKING_PARAM.test(k));
    keep.sort((a, b) => `${a[0]}=${a[1]}`.localeCompare(`${b[0]}=${b[1]}`));
    u.search = '';
    const base = u.toString().replace(/\/+$/, '');
    return keep.length ? `${base}?${keep.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}` : base;
  } catch {
    return j.url.split('?')[0].replace(/\/+$/, '');
  }
};

export function groupRequisitions(jobs: Job[]): Job[] {
  const order: string[] = [];
  const groups = new Map<string, Job[]>();
  /* First pass: one row per advert. A board that appends its search term to the link produced a
     row per keyword for the same requisition; those collapse here, keeping the shortest link. */
  const byAdvert = new Map<string, Job>();
  const advertOrder: string[] = [];
  for (const j of jobs) {
    const k = canonicalKey(j);
    const seen = byAdvert.get(k);
    if (!seen) { byAdvert.set(k, j); advertOrder.push(k); }
    else if (j.url.length < seen.url.length) byAdvert.set(k, j);
  }
  const unique = advertOrder.map((k) => byAdvert.get(k) as Job);
  for (const j of unique) {
    const key = `${j.title.toLowerCase()}|${j.employer.toLowerCase()}|${(j.city || '').toLowerCase()}`;
    const g = groups.get(key);
    if (g) g.push(j); else { groups.set(key, [j]); order.push(key); }
  }
  const out: Job[] = [];
  for (const key of order) {
    const g = groups.get(key) as Job[];
    if (g.length === 1) { out.push(g[0]); continue; }
    /* Which requisition speaks for the group. It used to be byClosingSoonest, which compares
       closing dates and then URLs - so a group with no closing dates anywhere fell through to the
       URL and the survivor was arbitrary. That is how the Vivantes Pflegefachassistenz card came to
       read "posted 5 Jun 2026" with a link the sweep had flagged possibly_closed, while the same role
       re-advertised on 7 Dec sat inside the expander. The card is now the newest posted row, and a
       row the sweep flagged possibly_closed never wins over one it did not. */
    const sorted = [...g].sort(byCardOrder);
    out.push({ ...sorted[0], requisitions: sorted });
  }
  return out;
}

const SYMBOL: Record<string, string> = { GBP: '£', USD: '$', EUR: '€' };

const money = (n: number, currency: string) => {
  const num = Math.round(n).toLocaleString('en-GB');
  const sym = SYMBOL[currency];
  return sym ? sym + num : `${currency} ${num}`;
};

/**
 * "£36,483–£44,962 / year", "~$45–60 / hour", "€1,900–2,300 / month".
 * The tilde is the only mark that a range was estimated; nothing else is added anywhere.
 */
export const fmtSalary = (s: Salary) => {
  const from = money(s.min, s.currency);
  const to = s.max !== s.min ? `–${money(s.max, s.currency)}` : '';
  return `${s.estimated ? '~' : ''}${from}${to} / ${s.period}`;
};

/* The picker's file: every country with its count and no rows, about 2.8 KB gzipped. The country
   list used to wait for jobs/index.json, which carried all 5,509 rows inside it (2,848 KB), so the
   picker could not be tappable until the whole feed had arrived. */
export async function loadManifest(): Promise<JobsState> {
  let res: Response;
  try {
    res = await fetch(BASE + 'jobs/manifest.json', { cache: 'no-store' });
  } catch {
    return { kind: 'missing' };
  }
  if (res.status === 404) return { kind: 'missing' };
  if (!res.ok) return { kind: 'error', detail: `The list answered with HTTP ${res.status}.` };
  let raw: any;
  try { raw = await res.json(); } catch { return { kind: 'error', detail: 'The list file is not readable as JSON.' }; }
  if (!raw || !Array.isArray(raw.countries)) return { kind: 'error', detail: 'The list file has no countries.' };
  const countries = raw.countries.map((c: any) => ({
    code: String(c.code || ''),
    name: String(c.name || ''),
    nameAr: String(c.name_ar || ''),
    count: Number(c.count || 0),
    file: String(c.file || `countries/${c.code}.json`),
    note: str(c.note),
    jobs: [],
    descParts: c.desc_parts || [],
    descChunk: Number(c.desc_chunk || 0),
  }));
  const lc = raw.link_check;
  const linkCheck = lc && typeof lc === 'object'
    ? { checked: Number(lc.checked || 0), unchecked: Number(lc.unchecked || 0), total: Number(lc.total || 0), checked_through: str(lc.checked_through) }
    : undefined;
  return { kind: 'ok', feed: { generatedAt: raw.generated_at || null, countries, total: Number(raw.total || 0), linkCheck }, skipped: 0 };
}

/* One country's rows, fetched when that country is opened. The writer stamps each country file with
   the same generated_at as the manifest, so a country older than the list is detectable rather than
   silently mixed in. */
export async function loadCountryRows(file: string): Promise<{ generatedAt: string | null; jobs: Job[] }> {
  const res = await fetch(BASE + 'jobs/' + file.replace(/^\/+/, ''), { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const raw: any = await res.json();
  const { feed } = normalise({ countries: [{ ...raw, jobs: raw.jobs || [] }] });
  return { generatedAt: raw.generated_at || null, jobs: feed.countries[0]?.jobs || [] };
}

/* A note written when a country carried no rows stays in the feed after rows arrive, and then the
   page tells a reader the list is empty directly above the cards it is showing. Jordan read that
   way on 16 December: "Jordan is empty today rather than padded" above four vacancies.

   Suppress a note only when it claims emptiness while rows exist. Every other note is left alone,
   because a provenance note or a licensing note is still true when rows are present, and the guard
   must not become a reason to hide the sentences that tell a reader where the data came from. */
/** True when a note says the country's list is bare.
 *
 *  One rule, two jobs: whether the note may stand beside rows (countryNote) and whether the
 *  empty-state card may make a claim of its own (the country view). Canada's note explains the
 *  emptiness from our own limits and a publisher's terms; the card underneath used to say the
 *  emptiness was "the current state of the feed, not a filter hiding anything", which denies the
 *  note four lines above it. The more specific claim wins, so the card defers to the note.
 */
export function noteClaimsEmpty(note?: string): boolean {
  return /\b(empty|no vacancies|no rows|nothing open|is empty)\b/i.test((note || '').trim());
}

export function countryNote(country: { note?: string; jobs?: unknown[] }): string {
  const note = (country.note || '').trim();
  if (!note) return '';
  const hasRows = Array.isArray(country.jobs) && country.jobs.length > 0;
  return noteClaimsEmpty(note) && hasRows ? '' : note;
}
