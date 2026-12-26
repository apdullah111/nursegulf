/* Teaching vacancies reader.
 *
 * The teaching track is a separate document from the nursing feed: jobs/teaching/index.json,
 * written by its own collector. It is never merged into jobs/index.json, because a nurse in
 * England and an English teacher in England are two different searches and one list would make
 * both worse.
 *
 * Everything the page says about the source comes out of the file itself: its own generated_at,
 * count, licence and attribution line. Nothing here invents a country, a subject or a count.
 */

const BASE = (import.meta as any).env?.BASE_URL || '/';

export type TeachingRow = {
  id: string;
  track: string;
  subject: string;
  title: string;
  employer: string;
  city: string;
  country: string;
  url: string;
  posted: string;
  deadline: string;
  source: string;
  sector: string;
  /* the academic track carries four more fields than the teaching one */
  /* the announcement's own Arabic heading, when the feed carries one; rendered under the English
     gloss only when the two differ */
  title_native?: string;
  /* an open pool with no closing date: the page writes the sentence, the file carries the flag */
  pool?: boolean;
  level?: string;
  department?: string;
  eligibility?: string;
  qualification?: string;
};

export type TeachingDoc = {
  generatedAt: string | null;
  track: string;
  country: string;
  subject: string;
  source: string;
  sourceUrl: string;
  licence: string;
  attribution: string;
  /** the licence forbids charging for contact, interview or hire through the reused data */
  paidSurfaceForbidden: boolean;
  note: string;
  count: number | null;
  /** boards the collector could not sweep on the run that wrote this file, or null when it did not
   *  say. null is not "nothing was missed": a file that does not report the sweep cannot be read as
   *  a clean one, and the page says so rather than letting an empty list speak for it. */
  boardsNotSwept: string[] | null;
  jobs: TeachingRow[];
};

export type TeachingState =
  | { kind: 'loading' }
  | { kind: 'ok'; doc: TeachingDoc; skipped: number }
  | { kind: 'missing' }
  | { kind: 'error'; detail: string };

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const httpUrl = (v: unknown) => {
  const s = str(v);
  return /^https?:\/\//i.test(s) ? s : '';
};

/** the row's own apply-by date as a day number, or null when it publishes none */
export const deadlineValue = (d: string) => {
  const t = Date.parse(d);
  return Number.isNaN(t) ? null : t;
};

/** still open for application: no published deadline, or a deadline that has not passed yet */
export const isOpen = (row: TeachingRow, now: number) => {
  const t = deadlineValue(row.deadline);
  return t === null || t >= now;
};

/** soonest apply-by first, rows with no deadline after them, title as the tie-break */
export const byApplyBy = (a: TeachingRow, b: TeachingRow) => {
  const ta = deadlineValue(a.deadline);
  const tb = deadlineValue(b.deadline);
  if (ta === null && tb === null) return a.title.localeCompare(b.title);
  if (ta === null) return 1;
  if (tb === null) return -1;
  return ta - tb || a.title.localeCompare(b.title);
};

/** The boards a feed says it could not sweep: names, or objects that carry one. null when unsaid. */
export function boardsNotSweptOf(raw: any): string[] | null {
  const v = raw?.boards_not_swept;
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') return v.trim() ? [v.trim()] : [];
  if (!Array.isArray(v)) return null;
  const out: string[] = [];
  for (const x of v) {
    const name = typeof x === 'string' ? x.trim() : str(x?.board) || str(x?.source) || str(x?.name) || str(x?.host);
    if (name) out.push(name);
  }
  return out;
}

export function normaliseTeaching(raw: any): { doc: TeachingDoc; skipped: number } {
  let skipped = 0;
  const rows: TeachingRow[] = [];
  const seen = new Set<string>();

  for (const j of Array.isArray(raw?.jobs) ? raw.jobs : []) {
    const url = httpUrl(j?.url);
    const title = str(j?.title);
    const employer = str(j?.employer);
    const id = str(j?.id) || url;
    if (!title || !employer || !url || seen.has(id)) {
      skipped += 1;
      continue;
    }
    seen.add(id);
    rows.push({
      id,
      track: str(j?.track),
      subject: str(j?.subject),
      title,
      employer,
      city: str(j?.city),
      country: str(j?.country).toUpperCase(),
      url,
      posted: str(j?.posted),
      deadline: str(j?.deadline),
      source: str(j?.source),
      sector: str(j?.sector),
      level: str(j?.level),
      department: str(j?.department),
      eligibility: str(j?.eligibility),
      qualification: str(j?.qualification),
      /* The flag has to be carried into the row or the page cannot write the sentence: the type
         alone renders nothing, which is how the first cut of this shipped - typed, printed in the
         JSX, and never once shown, because this mapper is what the page actually reads. */
      pool: j?.pool === true,
    });
  }

  const count = typeof raw?.count === 'number' && Number.isFinite(raw.count) ? raw.count : null;

  return {
    doc: {
      generatedAt: str(raw?.generated_at) || null,
      track: str(raw?.track),
      country: str(raw?.country).toUpperCase(),
      subject: str(raw?.subject),
      source: str(raw?.source),
      sourceUrl: httpUrl(raw?.source_url),
      licence: str(raw?.licence),
      attribution: str(raw?.attribution),
      paidSurfaceForbidden: raw?.paid_surface_forbidden === true,
      boardsNotSwept: boardsNotSweptOf(raw),
      note: str(raw?.note),
      count,
      jobs: rows.sort(byApplyBy),
    },
    skipped,
  };
}

/** a row whose eligibility names a nationality is closed to most readers; `Open` is not */
export const isRestricted = (row: TeachingRow) => {
  const e = (row.eligibility || '').trim();
  return e !== '' && !/^open$/i.test(e);
};

export async function loadTeaching(path: string): Promise<TeachingState> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { cache: 'no-cache' });
  } catch (e: any) {
    return { kind: 'error', detail: String(e?.message || e) };
  }
  if (res.status === 404) return { kind: 'missing' };
  if (!res.ok) return { kind: 'error', detail: `HTTP ${res.status}` };
  let raw: any;
  try {
    raw = await res.json();
  } catch (e: any) {
    return { kind: 'error', detail: 'the file is not valid JSON' };
  }
  const { doc, skipped } = normaliseTeaching(raw);
  return { kind: 'ok', doc, skipped };
}
