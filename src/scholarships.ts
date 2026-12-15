/* Feed paths are site-root paths, never page-relative: a page at /pathway/egypt/ must ask the
   site root for its data, not its own folder. */
const BASE = (import.meta as any).env?.BASE_URL || '/';
// Scholarships and master's programmes reader.
//
// The file is scholarships/index.json, written by the collector in the shape
// { generated_at, entries: [...] }. Nothing here fills a gap in that data: a deadline that the
// source page did not state stays the words "not stated on the page", and funding is only ever
// one of the three values the file uses.

export type Funding = 'full' | 'partial' | 'none';

/** the collector's Egyptian-applicant check: can he actually use this entry */
export type Eligible = 'yes' | 'conditional' | 'no';

export type Level = 'bachelor' | 'masters' | 'phd';

/** the collector's type field: funder-run schemes, university master's and university PhD awards */
export type EntryType = 'scholarship_scheme' | 'masters_programme' | 'phd_programme' | '';

/** how old a page read is before the entry goes back on the check list */
export const STALE_DAYS = 7;

/** days since a page was read, or null when the entry carries no date */
export const ageDays = (iso: string): number | null => {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return null;
  return Math.floor((Date.now() - t) / 86_400_000);
};

export type Entry = {
  id: string;
  type: EntryType;
  name: string;
  country: string;
  countryCode: string;
  city: string;
  institution: string;
  level: Level;
  levelRaw: string;
  field: string;
  duration: string;
  fundingAmount: string;
  howToApply: string;
  applyUrl: string;
  infoUrl: string;
  language: string;
  lastChecked: string;
  funding: Funding;
  eligible: Eligible;
  covers: string;
  eligibility: string;
  deadlineRaw: string;
  deadline: Deadline;
  url: string;
  sourceChecked: string;
  /** the last daily sweep's verdict for this entry: verified, no_date, blocked, unreachable,
      unparsed, date_mismatch or quote_missing. A blocked or unreadable page keeps its last
      confirmed date and stops moving its "Page checked" line, and the count line says how many. */
  checkStatus: string;
  /** why the last sweep left the page as it was: a blocked host, a PDF, no readable text */
  checkNote: string;
  /** the requirement sentence the entry's own page states, word for word, and the page it came
      from. A stage is never inferred from the degree level, a cycle or a previous round. */
  stage: string;
  stageQuote: string;
  stageSource: string;
  /** stated: the page states a minimum and stageQuote carries it. none_stated: the page was read
      and states no minimum. unverified: the page could not be read this time. */
  stageState: string;
  /** live: the cited page answered on the last sweep. dead: it answered 404 or 410, so the card
      keeps the date it stated and offers no link to a page that no longer exists. A refusal
      (403, 429 and the rest) leaves this alone and is retried with the link intact. */
  linkState: string;
  /** the page that was found gone, and the day it was found */
  linkDeadUrl: string;
  linkChecked: string;
  /** the minimum school average the provider publishes, word for word, or "none stated". He asked
      twice for awards that do not need top marks, so this is the field that lets a reader judge
      that himself instead of trusting a ranking. */
  minGrade: string;
  /** what the funder's own page says an applicant must have cleared, in their words */
  barKind: string;
  barQuote: string;
  barNote: string;
  /** whether an application is being accepted, from the funder's own words: open, not_yet_open,
      closed, or dates_not_verified */
  windowState: string;
  windowQuote: string;
  /** the window the row publishes has run. A closed row stays on the page, in its own group below
      the open ones, because the date that closed it is the best evidence of when the next window
      opens. It is counted apart so the open number never absorbs it. */
  closed: boolean;
  /** the deadline date that closed it, when it is closed */
  closedOn: string;
  /** the page has not been re-read in STALE_DAYS, so the card says when and why */
  stale: boolean;
  /** how many days ago the page was read, in words on the card when it is stale */
  staleDays: number | null;
};

export type Deadline =
  | { kind: 'date'; iso: string; note: string }
  | { kind: 'none' }
  | { kind: 'text'; text: string };

export type Feed = { generatedAt: string | null; sweepBy: string; entries: Entry[];
  /** rows the collector holds out of the feed because they fund nothing; the page says so where a
      reader sees the count, because a list that is shorter than it was needs its reason on the page */
  heldOutUnfunded: number };

export type ScholarshipsState =
  | { kind: 'loading' }
  | { kind: 'ok'; feed: Feed; skipped: number }
  | { kind: 'missing' }
  | { kind: 'error'; detail: string };

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const httpUrl = (v: unknown) => {
  const s = str(v);
  return /^https?:\/\//i.test(s) ? s : '';
};

export const FUNDING: { key: Funding; label: string; short: string }[] = [
  { key: 'full', label: 'Fully funded', short: 'Full' },
  { key: 'partial', label: 'Partial funding', short: 'Partial' },
  { key: 'none', label: 'No funding', short: 'None' },
];

export const fundingLabel = (f: Funding) => FUNDING.find((x) => x.key === f)?.label || '';

/* These labels answer one question: does the scheme admit an Egyptian applicant. They are not a
   judgement about the person reading the page - the feed cannot know whether he holds a degree
   yet - so they name the applicant group and never say "you". */
export const ELIGIBLE: { key: Eligible; label: string }[] = [
  { key: 'yes', label: 'Open to Egyptians' },
  { key: 'conditional', label: 'Conditions apply' },
  { key: 'no', label: 'Closed to Egyptians' },
];

export const eligibleLabel = (e: Eligible) => ELIGIBLE.find((x) => x.key === e)?.label || '';

export const LEVELS: { key: Level; label: string }[] = [
  { key: 'bachelor', label: "Bachelor's" },
  { key: 'masters', label: "Master's" },
  { key: 'phd', label: 'PhD' },
];

export const levelLabel = (l: Level) => LEVELS.find((x) => x.key === l)?.label || '';

/** a value the page did not state is not a value: it renders as a quiet dash, never a blank box */
export const stated = (v: string) => {
  const s = str(v);
  if (!s) return '';
  if (/^not stated on the page\.?$/i.test(s)) return '';
  if (/^amount not stated on the page\.?$/i.test(s)) return '';
  if (/^n\/?a$/i.test(s)) return '';
  return s;
};

const TYPES: EntryType[] = ['scholarship_scheme', 'masters_programme', 'phd_programme'];
const parseType = (raw: string): EntryType => {
  const s = raw.trim().toLowerCase();
  return (TYPES as string[]).includes(s) ? (s as EntryType) : '';
};

/* A level the page did not state is never guessed into a neighbouring one: an award for a
   school leaver is a bachelor's award, and it used to be folded into Master's because the mapping
   only knew two values. The order matters: a doctoral string can also contain the word master's. */
const parseLevel = (raw: string, type: string): Level => {
  const s = raw.toLowerCase();
  if (s.includes('phd') || s.includes('doctor') || s.includes('dphil')) return 'phd';
  if (s.includes('bachelor') || s.includes('undergrad') || s.includes('bsc') || s.includes('بكالوريوس')) return 'bachelor';
  return 'masters';
};

/**
 * A deadline is one of three things and the three never merge: a real calendar date (possibly
 * with the page's own words after it), the literal "not stated on the page", or plain text such
 * as "annual, opens August 2027". Only the first is ever rendered as a date.
 */
export function parseDeadline(raw: string, dateOnly?: string): Deadline {
  const iso = str(dateOnly);
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(Date.parse(iso))) {
    return { kind: 'date', iso, note: '' };
  }
  const s = str(raw);
  if (!s) return { kind: 'none' };
  if (/^not stated on the page\.?$/i.test(s)) return { kind: 'none' };
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(.*)$/);
  if (m) {
    const iso = `${m[1]}-${m[2]}-${m[3]}`;
    if (!Number.isNaN(Date.parse(iso))) {
      let note = m[4].trim();
      if (note.startsWith('(') && note.endsWith(')')) note = note.slice(1, -1).trim();
      return { kind: 'date', iso, note };
    }
  }
  return { kind: 'text', text: s };
}

export function normalise(raw: any): { feed: Feed; skipped: number } {
  let skipped = 0;
  const entries: Entry[] = [];
  const seen = new Set<string>();
  for (const e of Array.isArray(raw?.entries) ? raw.entries : []) {
    const name = str(e?.name);
    const country = str(e?.country);
    const url = httpUrl(e?.url);
    const id = str(e?.id) || url || name;
    const fundingRaw = (str(e?.funding_type) || str(e?.funding)).toLowerCase();
    const funding = fundingRaw === 'fully_funded' ? 'full' : fundingRaw === 'fully funded' ? 'full' : fundingRaw;
    const eligRaw = str(e?.eligible_egypt).toLowerCase();
    const eligible: Eligible = eligRaw === 'yes' || eligRaw === 'conditional' || eligRaw === 'no' ? eligRaw : 'conditional';
    if (!name || !country || !url || seen.has(id)) {
      skipped += 1;
      continue;
    }
    if (funding !== 'full' && funding !== 'partial' && funding !== 'none') {
      skipped += 1;
      continue;
    }
    seen.add(id);
    const levelRaw = str(e?.level);
    const infoUrl = httpUrl(e?.info_url) || url;
    entries.push({
      id,
      type: parseType(str(e?.type)),
      name,
      country,
      countryCode: str(e?.country_code).toUpperCase(),
      city: str(e?.city),
      institution: str(e?.institution),
      level: parseLevel(levelRaw, str(e?.type)),
      levelRaw,
      field: str(e?.field),
      duration: str(e?.duration),
      fundingAmount: str(e?.funding_amount),
      howToApply: str(e?.how_to_apply),
      applyUrl: httpUrl(e?.apply_url) || url,
      infoUrl,
      language: str(e?.language),
      lastChecked: str(e?.last_checked) || str(e?.source_checked),
      funding,
      eligible,
      covers: str(e?.covers),
      eligibility: str(e?.eligibility),
      deadlineRaw: str(e?.deadline_text) || str(e?.deadline),
      deadline: parseDeadline(str(e?.deadline_text) || str(e?.deadline), str(e?.deadline_date)),
      url,
      sourceChecked: str(e?.source_checked),
      checkStatus: str(e?.check_status),
      checkNote: str(e?.check_note),
      linkState: str(e?.link_state),
      linkDeadUrl: httpUrl(e?.link_dead_url),
      linkChecked: str(e?.link_checked),
      minGrade: str(e?.min_grade),
      barKind: str(e?.bar_kind),
      barQuote: str(e?.bar_quote),
      barNote: str(e?.bar_note),
      windowState: str(e?.window_state),
      windowQuote: str(e?.window_quote),
      closed: !!e?.closed,
      closedOn: str(e?.closed_on),
      staleDays: ageDays(str(e?.last_checked)),
      stale: (ageDays(str(e?.last_checked)) ?? 0) > STALE_DAYS,
      stage: str(e?.stage),
      stageQuote: str(e?.stage_quote),
      stageSource: str(e?.stage_source),
      stageState: str(e?.stage_state),
    });
  }
  const heldOut = Number(raw?.sweep?.held_out_unfunded);
  return { feed: { generatedAt: str(raw?.generated_at) || null, sweepBy: str(raw?.sweep?.by), entries,
                   heldOutUnfunded: Number.isFinite(heldOut) ? heldOut : 0 }, skipped };
}

export async function loadScholarships(): Promise<ScholarshipsState> {
  let res: Response;
  try {
    res = await fetch(BASE + 'scholarships/index.json', { cache: 'no-store' });
  } catch {
    return { kind: 'missing' };
  }
  if (res.status === 404) return { kind: 'missing' };
  if (!res.ok) return { kind: 'error', detail: `The file answered with HTTP ${res.status}.` };
  let raw: any;
  try {
    raw = await res.json();
  } catch {
    return { kind: 'error', detail: 'The file is not readable as JSON.' };
  }
  if (!raw || !Array.isArray(raw.entries)) {
    return { kind: 'error', detail: 'The file loaded but has no entries list.' };
  }
  return { kind: 'ok', ...normalise(raw) };
}

export const counts = (entries: Entry[]) => ({
  all: entries.length,
  full: entries.filter((e) => e.funding === 'full').length,
  partial: entries.filter((e) => e.funding === 'partial').length,
  none: entries.filter((e) => e.funding === 'none').length,
  schemes: entries.filter((e) => e.type === 'scholarship_scheme').length,
  masters: entries.filter((e) => e.type === 'masters_programme').length,
  phdProgrammes: entries.filter((e) => e.type === 'phd_programme').length,
  yes: entries.filter((e) => e.eligible === 'yes').length,
  conditional: entries.filter((e) => e.eligible === 'conditional').length,
  blocked: entries.filter((e) => e.eligible === 'no').length,
  usable: entries.filter((e) => e.eligible !== 'no').length,
  /** entries whose cited page could not be re-read on the last sweep */
  unverified: entries.filter((e) => e.checkStatus === 'blocked' || e.checkStatus === 'unreachable' || e.checkStatus === 'unparsed').length,
  /** what the entry's own page says an applicant must already hold, kept apart by level: a
      bachelor's row asks for a secondary-school certificate, a master's or PhD row asks for a
      completed degree, and a row whose page states no minimum is counted on its own rather than
      guessed into either group. */
  openToStudents: entries.filter((e) => e.stage === 'final_year_bachelor').length,
  secondaryCert: entries.filter((e) => e.level === 'bachelor' && e.stageState === 'stated' && e.stage !== 'final_year_bachelor').length,
  needsDegree: entries.filter((e) => e.level !== 'bachelor' && e.stageState === 'stated' && e.stage !== 'final_year_bachelor').length,
  noStatedMinimum: entries.filter((e) => e.stageState === 'none_stated').length,
  stageUnchecked: entries.filter((e) => e.stageState === 'unverified').length,
  /** entries whose page has not been re-read in STALE_DAYS */
  stale: entries.filter((e) => e.stale).length,
});

/** how many of one funding group he can actually use, versus the true file count */
export const usableIn = (entries: Entry[], funding: Funding) =>
  entries.filter((e) => e.funding === funding && e.eligible !== 'no').length;

export const fmtDate = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(+d)) return iso;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

export const fmtStamp = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(+d)) return '';
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/** whole days from today to the deadline date; negative once it has passed */
export const daysUntil = (iso: string) => {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const today = new Date();
  const a = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const b = Date.parse(iso.slice(0, 10));
  return Math.round((b - a) / 86400000);
};

export const CLOSE_DAYS = 60;
