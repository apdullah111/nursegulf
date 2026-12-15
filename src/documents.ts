import PROBE_SOURCES from './probe-sources.json';
/** The documents section's data.
 *
 *  One manifest, written by documents/build.py from documents/catalog.json. The manifest is the
 *  thing whose dates are true: it carries the status, the size, the sha256 and the day each address
 *  was last read, so nothing on the page has to be inferred from the catalogue.
 */
export type Doc = {
  id: string;
  title: string;
  line?: string | null;
  country: string;
  purpose: string;
  authority?: string | null;
  version?: string | null;
  filename?: string | null;
  status: string;
  bytes?: number | null;
  content_type?: string | null;
  last_verified?: string | null;
  download?: string | null;
  url: string;
  publishing_page?: string | null;
  /** 'guides' rows sit in their own group: reference, not paperwork to print and sign. */
  section?: string | null;
  /** true when the publisher refuses automated fetches, so there is no mirrored copy here. */
  link_only?: boolean | null;
};

export type DocumentsState =
  | { kind: 'ok'; documents: Doc[]; counts: Record<string, number>; probeAt: string }
  | { kind: 'missing' }
  | { kind: 'error'; detail: string };

const BASE = (import.meta as any).env?.BASE_URL || '/';

/** The order a nurse looks in: the four countries the audience asks about, then anything else. */
export const COUNTRY_ORDER = ['Egypt', 'Saudi Arabia', 'United Arab Emirates', 'United States'];

export const PURPOSE_LABEL: Record<string, string> = {
  licensure: 'Licensure',
  exam: 'Exam registration',
  immigration: 'Immigration and visa',
  employment: 'Employment',
  leave: 'Leave and insurance',
  academic: 'Academic and training',
  clinical: 'Clinical and ward paperwork',
  travel: 'Travel and access',
};

const PURPOSE_ORDER = Object.keys(PURPOSE_LABEL);

export const purposeLabel = (p: string) => PURPOSE_LABEL[p] || 'Other';
export const purposeRank = (p: string) => {
  const i = PURPOSE_ORDER.indexOf(p);
  return i < 0 ? PURPOSE_ORDER.length : i;
};

/** A file we can hand over. Anything else is a row that explains why it cannot. */
export const downloadable = (d: Doc) =>
  !d.link_only && (d.status === 'ok' || d.status === 'unverified') && !!d.download;

export const fmtSize = (bytes?: number | null) =>
  bytes ? `${Math.round(bytes / 1024)} KB` : '';

/** The format the publisher actually serves, named the way a person names it. */
export const fmtKind = (ct?: string | null) => {
  const t = (ct || '').toLowerCase();
  if (t.includes('word')) return 'Word';
  if (t.includes('excel') || t.includes('spreadsheet')) return 'Excel';
  if (t.includes('pdf')) return 'PDF';
  return 'File';
};

export const fmtChecked = (iso?: string | null) => {
  if (!iso) return 'not checked yet';
  const d = new Date(iso);
  if (Number.isNaN(+d)) return 'not checked yet';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

/* The sweep stamp prints a time and not only a date. A page that tells a reader when it last ran
   has to say when: "15 Dec 2026" cannot be told apart from a sweep an hour old or one a day old,
   and on 15 December this page carried a date with no time while claiming a five-hour cadence. */
export const fmtSweep = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(+d)) return '';
  const date = d.toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
  const time = d.toLocaleTimeString('en-GB', {
    hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC',
  });
  return `${date}, ${time} UTC`;
};

/* The completed-probe rule, in one place: a manifest's probe_at counts only when the manifest says
   where it came from and that answer is in the shared list. Nothing here reads the emit clock. */
export const trustedProbeAt = (raw: any): string => {
  const at = raw && typeof raw.probe_at === 'string' ? raw.probe_at : '';
  const source = raw && typeof raw.probe_source === 'string' ? raw.probe_source : '';
  return at && (PROBE_SOURCES as string[]).includes(source) ? at : '';
};

export const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
};

export async function loadDocuments(): Promise<DocumentsState> {
  let res: Response;
  try {
    res = await fetch(BASE + 'documents/manifest.json', { cache: 'no-store' });
  } catch {
    return { kind: 'missing' };
  }
  if (res.status === 404) return { kind: 'missing' };
  if (!res.ok) return { kind: 'error', detail: `The manifest answered with HTTP ${res.status}.` };
  let raw: any;
  try {
    raw = await res.json();
  } catch {
    return { kind: 'error', detail: 'The manifest file is not readable as JSON.' };
  }
  if (!raw || !Array.isArray(raw.documents)) {
    return { kind: 'error', detail: 'The manifest loaded but has no documents list.' };
  }
  return {
    kind: 'ok',
    /* A row with status 'link' is a document the publisher will not let a script read: there is no
       copy here, so the card must not offer a download. Derived here as well as in the build so the
       two paths cannot disagree. */
    documents: (raw.documents as Doc[]).map((d) => ({ ...d, link_only: d.link_only ?? d.status === 'link' })),
    counts: (raw.counts || {}) as Record<string, number>,
    /* Never raw.generated_at: that is the emit's clock, and a page that dates its sweep from a
       build is dating itself wrongly. WC-B2.
       And not every probe_at either. A manifest written before probe_source existed carries an
       emit time in that field, which is 50 seconds later than the sweep it describes; the build's
       bundle has always refused it and fallen back to the newest completed probe, and this fetcher
       did not - so the page printed one stamp in its HTML and a different one after hydration.
       Both paths now read the same list of provenance values from src/probe-sources.json. Empty
       means this fetch has nothing trustworthy to say and the caller keeps the build's value. */
    probeAt: trustedProbeAt(raw),
  };
}

/** Countries in the order a reader expects, then whatever else the catalogue holds. */
export function countryGroups(documents: Doc[]) {
  const present = Array.from(new Set(documents.map((d) => d.country || 'Other')));
  const ordered = COUNTRY_ORDER.filter((c) => present.includes(c));
  const rest = present.filter((c) => !COUNTRY_ORDER.includes(c)).sort();
  return [...ordered, ...rest];
}
