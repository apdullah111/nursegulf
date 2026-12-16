/* Feed paths are site-root paths, never page-relative: a page at /pathway/egypt/ must ask the
   site root for its data, not its own folder. */
const BASE = (import.meta as any).env?.BASE_URL || '/';
// Courses and events feeds.
//
// Two more files written by a collector, fetched at runtime exactly like jobs/index.json:
// courses/index.json and events/index.json. Nothing here invents a course, an event, a
// certificate or a date - every row on screen came out of those files. A missing file is not
// an error a visitor should ever see: the section simply has nothing to show.

export type Course = {
  id: string;
  title: string;
  provider: string;
  /** the provider's spoken name: no domain, no programme title, for the card's second line */
  providerDisplay: string;
  country: string;
  online: boolean;
  level: string;
  language: string;
  /** the language the course page shows, from the feed's card_language */
  cardLanguage: string;
  /** true only when the feed marks the row to show it; absent means nothing renders */
  showLanguageOnCard: boolean;
  duration: string;
  durationHours: number | null;
  topics: string[];
  certificate: string;
  /** the collector's own confirmation that the certificate is free from the issuing body */
  certificateFree: boolean;
  accreditedBy: string;
  /** the catalogue a row is listed on, where that is not the provider's own site. Not rendered on a
      card; the search reads it, so a reader who remembers the platform rather than the course can
      find the course. Empty when the feed names none. */
  platform: string;
  /** a diploma's awarding body; empty on a course */
  awardedBy: string;
  /** the SNLE blueprint domain this row maps to, empty when the feed maps none */
  snleDomain: string;
  /** true when the provider needs an account to start, false when a browser is enough,
      null when the feed says nothing either way - and null is never printed as either */
  accountRequired: boolean | null;
  /** the standing of the issuing body, 1 strongest to 5 weakest; null when the file has none */
  prestige: number | null;
  covers: string;
  whoCanApply: string;
  cost: string;
  url: string;
  directLink: string;
  lastChecked: string;
};

export type EventItem = {
  id: string;
  title: string;
  organiser: string;
  mode: string;
  country: string;
  city: string;
  starts: string;
  ends: string;
  language: string;
  level: string;
  topics: string[];
  /** the file's own wording for the dates when they are not a single day */
  dateText: string;
  recurring: boolean;
  free: boolean;
  fee: string;
  url: string;
  directLink: string;
  prestige: number | null;
  lastChecked: string;
};

export type Loaded<T> =
  /* `live` says whether these rows came from the network in this tab. It exists because the stamp
     the page prints is the feed's own generated_at, and a prerendered page carries the build's copy
     of the feed: a crawler or a no-JS reader would otherwise be shown a date the feed has since
     moved past, with no way to know. Only a live read is allowed to print a date. */
  | { kind: 'ok'; rows: T[]; generatedAt: string | null; live?: boolean }
  | { kind: 'missing' }
  | { kind: 'error' };

export const COURSES_PATH = 'courses/index.json';
export const EVENTS_PATH = 'events/index.json';
export const DIPLOMAS_PATH = 'diplomas/index.json';

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const httpUrl = (v: unknown) => {
  const s = str(v);
  return /^https?:\/\//i.test(s) ? s : '';
};
const list = (raw: any, ...keys: string[]) => {
  for (const k of keys) if (Array.isArray(raw?.[k])) return raw[k];
  return Array.isArray(raw) ? raw : [];
};

/** topics arrive as an array or as a comma-separated line */
const topicsOf = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.map(str).filter(Boolean);
  const s = str(v);
  return s ? s.split(/[,;]/).map((x) => x.trim()).filter(Boolean) : [];
};

const rank = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
};

const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** "Online", "Remote" and an explicit `online: true` all mean the same thing */
const isOnline = (raw: any) => {
  if (raw?.online === true) return true;
  const where = `${str(raw?.mode)} ${str(raw?.country)} ${str(raw?.location)}`.toLowerCase();
  return /\bonline\b|\bremote\b|\bvirtual\b|\bwebinar\b/.test(where);
};

/**
 * Whether the provider needs an account before a person can start.
 *
 * null means the feed did not say, and null is drawn as nothing: a card that guessed "no account
 * needed" for a course sitting behind a sign-up wall would send a reader into a form they did not
 * expect, which is the small version of the same fault as claiming an accreditation nobody gave.
 */
const accountOf = (c: any): boolean | null => {
  if (c?.no_account_required === true) return false;
  if (c?.account_required === true) return true;
  if (c?.account_required === false) return false;
  if (c?.signup_required === true) return true;
  if (c?.signup_required === false) return false;
  return null;
};

export function normaliseCourses(raw: any): Course[] {
  const out: Course[] = [];
  const seen = new Set<string>();
  for (const c of list(raw, 'courses', 'diplomas')) {
    const url = httpUrl(c?.url) || httpUrl(c?.apply_url) || httpUrl(c?.link);
    const title = str(c?.title) || str(c?.name);
    const provider = str(c?.provider) || str(c?.issuer) || str(c?.organisation);
    if (!title || !provider || !url) continue;
    const id = str(c?.id) || url;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      title,
      provider,
      providerDisplay: str(c?.provider_display) || provider,
      country: str(c?.country),
      online: isOnline(c),
      level: str(c?.level).toLowerCase(),
      language: str(c?.language),
      duration: str(c?.duration),
      durationHours: num(c?.duration_hours),
      topics: topicsOf(c?.topics),
      certificate: str(c?.certificate) || str(c?.certificate_note),
      cardLanguage: str(c?.card_language) || str(c?.language),
      showLanguageOnCard: c?.show_language_on_card === true,
      certificateFree: c?.certificate_free === true,
      accreditedBy: str(c?.accredited_by) || str(c?.accreditation),
      platform: str(c?.platform),
      snleDomain: str(c?.snle_domain),
      accountRequired: accountOf(c),
      awardedBy: str(c?.awarding_body) || str(c?.awarded_by),
      /* the feed's provider_rank is the order the list sorts on; prestige_rank is the older name
         for the same number and is kept so an older feed still sorts rather than flattening */
      prestige: rank(c?.provider_rank ?? c?.prestige_rank),
      covers: str(c?.covers) || str(c?.summary),
      whoCanApply: str(c?.who_can_apply) || str(c?.eligibility),
      cost: str(c?.cost) || str(c?.fee),
      url,
      directLink: httpUrl(c?.direct_link),
      lastChecked: str(c?.last_checked),
    });
  }
  return out;
}

export function normaliseEvents(raw: any): EventItem[] {
  const out: EventItem[] = [];
  const seen = new Set<string>();
  for (const e of list(raw, 'events')) {
    const url = httpUrl(e?.url) || httpUrl(e?.registration_url) || httpUrl(e?.link);
    const title = str(e?.title) || str(e?.name);
    const organiser = str(e?.organiser) || str(e?.organizer) || str(e?.provider);
    if (!title || !organiser || !url) continue;
    const id = str(e?.id) || url;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      title,
      organiser,
      mode: str(e?.mode).toLowerCase(),
      country: str(e?.country),
      city: str(e?.city),
      starts: str(e?.starts) || str(e?.start) || str(e?.date),
      ends: str(e?.ends) || str(e?.end),
      language: str(e?.language),
      level: str(e?.level).toLowerCase(),
      topics: topicsOf(e?.topics),
      dateText: str(e?.date_text),
      recurring: e?.recurring === true,
      free: e?.free === true,
      fee: str(e?.fee) || str(e?.cost),
      url,
      directLink: httpUrl(e?.direct_link),
      prestige: rank(e?.prestige_rank),
      lastChecked: str(e?.last_checked),
    });
  }
  return out;
}

// one fetch per file per page load, shared between the nav probe and the page itself
const cache = new Map<string, Loaded<any>>();
const inflight = new Map<string, Promise<Loaded<any>>>();

/* Which feed directories the deploy actually publishes. Those five directories are written on
   the deploy side, not built here, and diplomas/ has never been published: asking for it painted a
   404 in the console on every visit to Courses, Events and Diplomas. feeds.json is one small file
   the deploy job can rewrite in the same run that writes the directories. If it is missing or
   unreadable nothing is skipped and the old behaviour stands. */
let publishedFeeds: Promise<Set<string> | null> | null = null;
function feedIsPublished(path: string): Promise<boolean> {
  if (!publishedFeeds) {
    publishedFeeds = fetch(BASE + 'feeds.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((raw: any) => (Array.isArray(raw?.published) ? new Set<string>(raw.published.map(String)) : null))
      .catch(() => null);
  }
  return publishedFeeds.then((set) => !set || set.has(path.split('/')[0]));
}

/* The catalogue page carries its own feed in the page (scripts/courses-inline.mjs). A seed read
   synchronously here means the first render already has the rows, so the client's first render
   matches the server's markup and a crawler reads a real catalogue. The fetch below stays the
   refresh path and the only path on every other page. */
let seededFeeds: Record<string, any> | null = null;

/** Server side (scripts/prerender.tsx): hand the same feed the page will carry. */
export function setInlineFeed(path: string, raw: any) {
  (seededFeeds ||= {})[path] = raw;
}

function inlineFeed(path: string): any | null {
  if (seededFeeds && seededFeeds[path]) return seededFeeds[path];
  if (typeof document === 'undefined') return null;
  const el = document.getElementById('ng-courses-feed');
  if (!el) return null;
  try {
    const map = JSON.parse(el.textContent || 'null');
    return map && typeof map === 'object' ? (map[path] ?? null) : null;
  } catch {
    return null;
  }
}

/** The first-render value for a feed, or null when the page did not ship one. */
export function seedFeed<T>(path: string, normalise: (raw: any) => T[]): Loaded<T> | null {
  const raw = inlineFeed(path);
  if (!raw) return null;
  /* A feed that is not published yet is seeded as absent rather than as an empty list, so the
     served page says "No events yet" instead of painting an empty catalogue and then correcting
     itself on the client. */
  if (raw.__missing) return { kind: 'missing' };
  return { kind: 'ok', rows: normalise(raw), generatedAt: str(raw?.generated_at) || null };
}

async function read<T>(path: string, normalise: (raw: any) => T[]): Promise<Loaded<T>> {
  const hit = cache.get(path);
  if (hit) return hit as Loaded<T>;
  const running = inflight.get(path);
  if (running) return running as Promise<Loaded<T>>;
  /* The live file wins. The embedded copy is only the fallback.
     It used to be the other way round: a page shipped the feed it was built with and the client
     never asked the network, so a feed updated without rebuilding the pages was shadowed by old
     rows with no error anywhere. The embed stays in the HTML because it is what a crawler and a
     no-JS reader get, and because a fetch that fails should still leave the tab readable. */
  const seeded = inlineFeed(path);
  const fallback = (): Loaded<T> | null => {
    if (!seeded) return null;
    if (seeded.__missing) return { kind: 'missing' };
    return { kind: 'ok', rows: normalise(seeded), generatedAt: str(seeded?.generated_at) || null };
  };
  const job = (async (): Promise<Loaded<T>> => {
    if (!(await feedIsPublished(path))) return fallback() || { kind: 'missing' };
    let res: Response;
    try {
      res = await fetch(BASE + path, { cache: 'no-store' });
    } catch {
      return fallback() || { kind: 'missing' };
    }
    if (res.status === 404) return fallback() || { kind: 'missing' };
    if (!res.ok) return { kind: 'error' };
    let raw: any;
    try {
      raw = await res.json();
    } catch {
      return fallback() || { kind: 'error' };
    }
    return { kind: 'ok', rows: normalise(raw), generatedAt: str(raw?.generated_at) || null, live: true };
  })();
  inflight.set(path, job);
  const result = await job;
  inflight.delete(path);
  cache.set(path, result);
  return result;
}

export const loadCourses = () => read(COURSES_PATH, normaliseCourses);
export const seedCourses = () => seedFeed(COURSES_PATH, normaliseCourses);
export const seedEvents = () => seedFeed(EVENTS_PATH, normaliseEvents);
export const seedDiplomas = () => seedFeed(DIPLOMAS_PATH, normaliseCourses);
export const loadDiplomas = () => read(DIPLOMAS_PATH, normaliseCourses);
export const loadEvents = () => read(EVENTS_PATH, normaliseEvents);

/**
 * Does the section have anything to show? The nav entry is built from this, so a file that is
 * not there yet cannot produce a nav item leading to an empty page.
 */
let probe: Promise<{ courses: boolean; events: boolean; diplomas: boolean }> | null = null;
export function probeSection() {
  if (!probe) {
    /* This runs on every route. It used to download courses/index.json and events/index.json on
       /study/, /sim/, /credits/ and everywhere else just to decide whether the Courses tab should
       exist - two feed downloads per page view on pages that will never show a course. feeds.json
       is a few hundred bytes and answers exactly that question, so the probe is a decision rather
       than a download. The row check goes with it: a published feed with no rows would now show the
       tab, which is the lesser evil against downloading both files on every route to find out. */
    probe = Promise.all([
      feedIsPublished('courses/index.json'),
      feedIsPublished('events/index.json'),
      feedIsPublished('diplomas/index.json'),
    ]).then(([courses, events, diplomas]) => ({ courses, events, diplomas }));
  }
  return probe;
}

// ---------------------------------------------------------------- labels

export const LEVEL_LABELS: Record<string, string> = {
  student: 'Students',
  nursing_student: 'Students',
  nurse: 'Nurses',
  registered_nurse: 'Nurses',
  advanced: 'Advanced',
  specialist: 'Advanced',
  any: 'Any level',
};

export const levelLabel = (raw: string) => LEVEL_LABELS[raw] || (raw ? raw.replace(/[_-]+/g, ' ') : '');

export const fmtStamp = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(+d)) return '';
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export const fmtDay = (iso: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(+d)) return iso;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** "14–16 Mar 2027" when the two dates share a month and year, "28 Feb – 2 Mar 2027" otherwise */
export function dateRange(starts: string, ends: string) {
  const a = starts ? new Date(starts) : null;
  const b = ends ? new Date(ends) : null;
  if (!a || Number.isNaN(+a)) return '';
  if (!b || Number.isNaN(+b) || +b === +a) return fmtDay(starts);
  const sameMonth = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
  const tail = b.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return sameMonth
    ? `${a.getDate()}–${tail}`
    : `${a.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} – ${tail}`;
}

/**
 * The file's issuer field is sometimes a sentence of evidence rather than a name. Only a name is
 * ever rendered: a leading "Issued by" is dropped and the value is cut at the first full stop or
 * at the first spaced dash. Nothing here adds anything the file did not say.
 */
export function issuerName(raw: string): string {
  let v = raw.trim();
  while (/^issued by\s+/i.test(v)) v = v.replace(/^issued by\s+/i, '');
  const stop = v.search(/\.(\s|$)/);
  if (stop > 0) v = v.slice(0, stop);
  const dash = v.search(/\s[-–—]\s/);
  if (dash > 0) v = v.slice(0, dash);
  const clean = v.trim().replace(/[.;,:]+$/, '').trim();
  // a cut sentence can leave a lowercase "the" at the front; a name starts with a capital
  return /^[a-z]/.test(clean) ? clean.charAt(0).toUpperCase() + clean.slice(1) : clean;
}

/**
 * What a card may print as the issuer. A card is a name only: a value carrying a full stop or
 * running past 60 characters is a sentence of evidence, not a name, and is not printed at all.
 */
export const cardIssuer = (row: { accreditedBy: string; awardedBy: string; provider: string }): string => {
  const raw = (row.accreditedBy || row.awardedBy || '').trim();
  // a sentence break is a full stop followed by a space, or a value that ends in one; a brand
  // like "Nurse.com (Relias LLC)" keeps its dot and is still a name
  if (!raw || /\.\s|\.$/.test(raw) || raw.length > 60) return '';
  const name = issuerName(raw);
  return name && name !== row.provider ? name : '';
};

/** a fact the file did not carry shows a quiet dash, never an empty box */
/** the card chip carries one short phrase; the full fee text stays on the detail view */
const FEE_CUR = 'EUR|USD|GBP|EGP|SAR|AED|CHF|CAD|AUD|JPY|INR|PKR|QAR|KWD|OMR|BHD|JOD|MAD|TND|DZD|LYD|SDG|TRY|CNY|HKD|SGD|MYR|IDR|PHP|THB|VND|BRL|MXN|ZAR|NGN|KES|GHS|RUB|PLN|SEK|NOK|DKK|CZK|HUF|RON|UAH|ILS';
const FEE_AMOUNT = new RegExp(
  `(${FEE_CUR})\\s?(\\d[\\d,.]*)|(\\d[\\d,.]*)\\s?(${FEE_CUR})|[€$£]\\s?\\d[\\d,.]*|\\d[\\d,.]*\\s?[€$£]`,
  'gi',
);

function feeAmounts(fee: string) {
  const out: { key: string; value: number; text: string }[] = [];
  for (const m of fee.matchAll(FEE_AMOUNT)) {
    const text = m[0].replace(/\s+/g, ' ').trim();
    const key = (m[1] || m[4] || (text.match(/[€$£]/) || [''])[0]).toUpperCase();
    const value = parseFloat((m[2] || m[3] || text.replace(/[^\d.,]/g, '')).replace(/,/g, ''));
    if (key && Number.isFinite(value)) out.push({ key, value, text });
  }
  return out;
}

/** a chip never holds more than a short phrase: the one fact a visitor needs to decide */
export function feeChip(raw: string): string {
  const fee = (raw || '').replace(/\s+/g, ' ').trim();
  if (!fee) return '';
  const head = fee.split(/[;:,]/)[0].trim();
  const trim = (s: string) => {
    const four = s.split(' ').slice(0, 4).join(' ');
    return four.length > 32 ? four.slice(0, 32).replace(/[\s,;:.\-]+$/, '') + '…' : four;
  };
  if (/^free/i.test(fee)) return head.length <= 30 ? head : 'Free';
  if (/^no\s+(fee|cost|charge)/i.test(fee)) return 'Free';
  const amounts = feeAmounts(fee);
  if (amounts.length) {
    const key = amounts[0].key;
    const same = amounts.filter((a) => a.key === key);
    const lowest = same.reduce((a, b) => (b.value < a.value ? b : a));
    return same.length > 1 ? `Paid, from ${lowest.text}` : `Paid, ${lowest.text}`;
  }
  if (/paid|fee|cost|charge|price/i.test(fee)) return 'Paid';
  return trim(head || fee);
}

export const stated = (v: string) => (v && v.trim() && !/^(n\/?a|none|unknown|-|—)$/i.test(v.trim()) ? v.trim() : '');
export const DASH = '—';


/**
 * Default order everywhere: strongest issuing body first. Rows the file left unranked go last,
 * never first. The number itself is never shown - the provider and the awarding body say it.
 */
export const prestigeOf = (row: { prestige: number | null }) => (row.prestige === null ? 6 : row.prestige);
export const byPrestige = (a: { prestige: number | null }, b: { prestige: number | null }) => prestigeOf(a) - prestigeOf(b);

/* ---------------------------------------------------------------------------------------------
   What a card may say about the certificate
   --------------------------------------------------------------------------------------------- */

export type CertificateStanding = {
  kind: 'accredited' | 'provider' | 'completion' | 'unstated';
  /** the short phrase a card carries, never longer than a chip */
  label: string;
  /** one plain sentence for the detail view, in the file's own terms */
  sentence: string;
};

/**
 * The certificate, described by who accredits it.
 *
 * The site's rule is that a certificate is named by its accrediting body, and where the file names
 * none the page says so. That is the difference between this and a page that prints "accredited"
 * over a collection: a reader can check this phrase against the provider, and a row with nothing
 * behind it is not dressed up as a row that has something behind it.
 *
 * Only bodies the file itself names are ever printed. No body is inferred from a provider's
 * reputation, and "ANCC" appears only when the row's own accredited_by field says ANCC.
 */
/* The row's accredited_by is written for us, not for a reader. It names the body, says who listed it,
   and sometimes carries the platform's own wording after a semicolon. This turns that into one plain
   sentence for the card.
   On 14 December the card printed the raw field after a sentence that had already named the issuer, so
   a reader read the same clause twice, once of them ending "...as CNE-accredited issues it." - a
   template joining a value onto a sentence that had already finished - and the second copy was
   introduced with "The file names an accreditation in the row's own words", which is our plumbing on
   a page a nursing student reads. One sentence, the body named, the accreditation described. */
function plainAccreditation(by: string, provider: string): string {
  const parts = by.split(';').map((s) => s.trim()).filter(Boolean);
  const head = (parts[0] || '').replace(/\s*\(as listed by the platform\)\s*$/i, '').trim() || provider;
  const qualifier = parts.slice(1).join(' ').replace(/\.+$/, '').trim();
  if (!qualifier) return `${head} accredits it.`;
  /* A clause that starts in lower case joins the same sentence; one that starts with a capital keeps
     its own, so a proper noun is never lowercased to fit a template. */
  return /^[a-z]/.test(qualifier) ? `${head} accredits it, and ${qualifier}.` : `${head} accredits it. ${qualifier}.`;
}

export function certificateStanding(row: {
  accreditedBy: string;
  certificate: string;
  provider: string;
}): CertificateStanding {
  const by = stated(row.accreditedBy);
  const cert = stated(row.certificate);

  if (!by) {
    if (/certificate of (completion|attendance|participation)/i.test(cert)) {
      return {
        kind: 'completion',
        label: 'Certificate of completion',
        sentence: `${row.provider} issues a certificate of completion. The file names no accrediting body for it, and this page does not add one.`,
      };
    }
    return {
      kind: 'unstated',
      label: 'No named accrediting body',
      sentence: 'The file names no accrediting body for this certificate. Read the provider page before counting it as continuing education.',
    };
  }

  if (/no separate|issuing body|names no/i.test(by)) {
    return {
      kind: 'provider',
      label: 'Provider-issued',
      sentence: `${issuerName(by) || row.provider} issues it. No separate nursing accreditor is named for it.`,
    };
  }

  const bodies: string[] = [];
  if (/ancc/i.test(by)) bodies.push('ANCC');
  if (/accme/i.test(by)) bodies.push('ACCME');
  if (/acpe/i.test(by)) bodies.push('ACPE');

  if (bodies.length) {
    return {
      kind: 'accredited',
      label: `${bodies.join('/')} accredited`,
      sentence: `${issuerName(by) || row.provider} issues the certificate as a provider accredited by ${bodies.join(', ')}.`,
    };
  }

  return {
    kind: 'accredited',
    label: 'Accredited provider',
    sentence: plainAccreditation(by, row.provider),
  };
}

/** the chip on a card: the standing, and whether the certificate itself costs nothing */
export const certificateChip = (row: {
  accreditedBy: string;
  certificate: string;
  provider: string;
  certificateFree: boolean;
}): string => certificateStanding(row).label;

/* ---------------------------------------------------------------------------------------------
   Start here: four ways into a hundred and ten courses
   --------------------------------------------------------------------------------------------- */

export type StartRoute = {
  id: string;
  title: string;
  /** one line on what the route is for, in the site's own words */
  line: string;
  pick: (rows: Course[]) => Course[];
};

export const ROUTE_SIZE = 4;

const hasTopic = (c: Course, re: RegExp) => re.test(`${c.topics.join(' ')} ${c.title} ${c.covers}`);

/** the ground a first job stands on, named as the feed names it */
const BASIC = { hasTopic: (c: Course) => hasTopic(c, /fundamental|basic|essent|introduction|foundation|safety|infection|hygiene|medication|assessment/i) };

/**
 * Routes are selections over the rows the feed already carries, not a hand-written curriculum.
 * Every course on a route comes from courses/index.json, keeps its own provider and certificate,
 * and is on the route for a reason the reader can see in the line under it: its level, its
 * length, its topic, or the fact that its certificate is free. A route with no rows is not drawn
 * at all, so a route can never advertise a course that is not there.
 */
export const START_ROUTES: StartRoute[] = [
  {
    id: 'first',
    title: 'Your first certificate',
    /* A start-here route has to be small enough to be a choice. The first version of this was
       every row with a free certificate - 107 of 110 - which is the list with a different label
       and tells a beginner nothing. The rule is now narrow enough to defend in one sentence:
       free, an hour or less, on the basics a first job asks for, and nothing written for
       advanced practice. */
    line: 'Free, one contact hour or less, and on the basics a first job asks for: safety, infection, medication, assessment.',
    pick: (rows) => rows
      .filter((c) => c.certificateFree && c.level !== 'advanced')
      .filter((c) => (c.durationHours ?? 99) <= 1)
      .filter((c) => BASIC.hasTopic(c))
      .sort((a, b) => {
        const sa = a.level === 'student' ? 0 : 1;
        const sb = b.level === 'student' ? 0 : 1;
        return sa - sb || (a.durationHours ?? 99) - (b.durationHours ?? 99) || byPrestige(a, b);
      }),
  },
  {
    id: 'browser',
    title: 'Nothing to sign up for',
    line: 'Courses a reader can start with nothing but a browser. No account, no licence number, no employer.',
    pick: (rows) => rows
      .filter((c) => c.accountRequired === false)
      .sort(byPrestige),
  },
  {
    id: 'hour',
    title: 'An hour of CE tonight',
    line: 'One contact hour or less, certificate included. Finish one between two shifts.',
    pick: (rows) => rows
      .filter((c) => c.certificateFree && c.durationHours !== null && c.durationHours <= 1)
      .sort((a, b) => (a.durationHours ?? 99) - (b.durationHours ?? 99) || byPrestige(a, b)),
  },
  {
    id: 'gulf',
    title: 'Aimed at the Gulf licence',
    line: 'Courses the feed already maps to an SNLE blueprint domain, for the licence you are actually sitting.',
    pick: (rows) => rows
      .filter((c) => Boolean(c.snleDomain) || hasTopic(c, /\bsnle\b|saudi|gulf|prometric/i))
      .sort(byPrestige),
  },
  {
    id: 'critical',
    title: 'Critical care and the ICU',
    line: 'Rows that name critical care, intensive care or emergencies. The sections that hire fastest.',
    pick: (rows) => rows
      .filter((c) => hasTopic(c, /\bicu\b|critical care|intensive care|emergency|resuscitat/i))
      .sort(byPrestige),
  },
];

/** why a course sits on a route, from the row's own facts and nothing else */
export function routeWhy(c: Course): string {
  if (c.snleDomain) return `SNLE: ${c.snleDomain}`;
  const bits: string[] = [];
  if (c.level === 'student') bits.push('Student level');
  else if (c.level === 'advanced') bits.push('Advanced');
  else if (c.level) bits.push(levelLabel(c.level));
  if (c.duration) bits.push(c.duration);
  if (c.certificateFree) bits.push('free certificate');
  if (!bits.length) bits.push(levelLabel(c.level) || 'Course');
  return bits.join(' · ');
}
