// Bank loader. Reads a manifest, merges any number of batch files by item id,
// and never needs a rebuild when a new file is added: drop the file in and list it.

// @ts-ignore - a plain ESM module shared with scripts/source-line-test.mjs, so the rule the test
// asserts and the rule the loader applies cannot drift into two rules.
import { sourceLines } from '../scripts/source-line.mjs';
// @ts-ignore - plain ESM, shared with scripts/fact-groups-test.mjs so the rule the test proves and
// the rule a session runs cannot drift into two rules.
import { pickFromQueues } from '../scripts/fact-groups.mjs';
import { familyGroupOf, oneMemberPerFamily } from './families';
import type { TrackId } from './taxonomy';
import { sectionMeta } from './taxonomy';
import { GROUP_OF_SECTION } from './generated/bank/groups';

export type ItemType = 'mcq' | 'sata' | 'cloze' | 'highlight' | 'matrix' | 'bowtie' | 'case_study';

export type Exhibit = { label: string; body: string };

export type SourceLine = { title: string; fullTitle: string; url: string; section: string; licence: string; line: string;
  /** a document, or a local policy with no document behind it */ kind?: 'document' | 'policy' | null };

export type Item = {
  id: string;
  track: TrackId;
  section: string;
  topic: string;
  difficulty: string;
  itemType: ItemType;
  rawType: string;
  stem: string;
  options: string[];
  correctIndex: number;
  correctIndices: number[];
  explanationCorrect: string;
  /** explanation for each wrong option, keyed by option index */
  wrongExplanations: Record<number, string>;
  /** matrix only: the raw per-row notes, in the order the bank wrote them */
  rowNotes?: string[];
  keyPoint: string;
  interaction: any;
  caseId?: string;
  cjStep?: string;
  tags: string[];
  /** the published texts this item was written from: none, one, or a grid item's two. Each becomes
      one line under the explanation. Shaped by scripts/source-line.mjs, which is what
      scripts/source-line-test.mjs asserts over the whole bank. */
  sources?: SourceLine[];
  /** the ruled duplicate group this item belongs to, when the bank has ruled it: a session serves one
      item per group, so nine rewrites of the 15-15 rule cost one slot rather than nine */
  factGroup?: string;
  /** the group's verdict, when the item carries it: a group ruled legitimate may serve two */
  factGroupVerdict?: string;
  /** set only on an item copied from another track's item: the source id it was copied from */
  copiedFrom?: string;
  /** the date the copy was made, so two copies of one question can be traced and kept in step */
  copiedAt?: string;
};

export type CaseStudy = {
  id: string;
  title: string;
  stem: string;
  exhibits: Exhibit[];
  items: Item[];
};

export type Bank = {
  /** counts written into bank/index.json at build time, so the landing needs no batch files */
  counts?: Record<string, Record<string, number>>;
  topics?: Record<string, Record<string, Record<string, number>>>;
  types?: Record<string, Record<string, number>>;
  totals?: Record<string, number>;
  /** items that stand alone, outside a case set: what a timed mock can draw from */
  standalone?: Record<string, number>;
  /** items that belong to a case set, counted the way totals is: screens, not sets */
  caseItems?: Record<string, number>;
  /** items per focused-practice collection, per track: counted at build time, from the same
      predicates the app filters with, so a manifest screen can print a collection's size without
      loading the pool the collection is drawn from */
  collections?: Record<string, Record<string, number>>;
  /** case sets per track, with the first one's screen count, so the picker can count before loading */
  casesByTrack?: Record<string, { count: number; first: { id: string; screens: number } | null }>;
  summary?: { items: number; cases: number; files: number };
  items: Item[];
  cases: CaseStudy[];
  loaded: string[];
  errors: string[];
  disclaimer: string;
  title: string;
};

const KNOWN_TYPES: ItemType[] = ['mcq', 'sata', 'cloze', 'highlight', 'matrix', 'bowtie', 'case_study'];

const str = (v: any, fallback = '') => (typeof v === 'string' ? v : v == null ? fallback : String(v));
const arr = (v: any): any[] => (Array.isArray(v) ? v : v == null ? [] : [v]);

function normalizeType(raw: any, correctCount: number): ItemType {
  const t = str(raw).toLowerCase().replace(/[^a-z_]/g, '');
  if (KNOWN_TYPES.includes(t as ItemType)) return t as ItemType;
  if (t === 'select_all_that_apply' || t === 'sata' || t === 'multiple_response') return 'sata';
  if (t === 'dropdown' || t === 'dropdown_cloze') return 'cloze';
  if (t === 'highlight_text' || t === 'highlight') return 'highlight';
  if (t === 'matrix_multiple_choice' || t === 'matrix') return 'matrix';
  if (t === 'bow_tie' || t === 'bowtie') return 'bowtie';
  if (t === 'case' || t === 'case_study') return 'case_study';
  return correctCount > 1 ? 'sata' : 'mcq';
}

export function normalizeItem(raw: any, index: number): Item {
  const options = arr(raw.options).map((o: any) => str(o));
  const correctIndices = arr(raw.correct_indices).map((n: any) => Number(n)).filter((n) => Number.isFinite(n) && n >= 0);
  const ci = Number.isFinite(Number(raw.correct_index)) ? Number(raw.correct_index) : -1;
  if (ci >= 0 && !correctIndices.includes(ci)) correctIndices.unshift(ci);
  /* No key in the file is no key in the item. This used to fall back to index 0, so every served
     item - and the served bank carries no keys at all - arrived claiming option A was correct:
     a right answer to a question keyed [3] was compared against [0] and marked wrong, and the
     review screen printed option A as "Correct answer". The key comes from the account database
     (applyKey below) and nowhere else, so an item with no key has no correct index until it
     arrives, and -1 says so instead of inventing a plausible one. */
  const correctIndex = ci >= 0 ? ci : correctIndices[0] ?? -1;
  const itemType = normalizeType(raw.item_type ?? raw.itemType, correctIndices.length);

  /* explanations_wrong is keyed by option index: {"1": "...", "3": "..."}. It used to be a bare
     array that this loader mapped onto the wrong options in order, which printed the wrong reason
     under the wrong option wherever the array was not written in option order (gulf-0215 in
     batch-08 was one). A key says which option a reason argues against, so nothing is inferred
     from position any more, and an array is refused rather than renumbered. A matrix item's notes
     are one per row, not per option, and travel separately in row_notes. */
  const wrongExplanations = readWrongExplanations(
    raw.explanations_wrong ?? raw.explanationsWrong,
    options,
    correctIndices,
  );

  return {
    id: str(raw.id, `item-${index}`),
    track: str(raw.track).toLowerCase() === 'nclex' ? 'nclex' : 'gulf',
    section: str(raw.section, 'unfiled'),
    topic: str(raw.topic, ''),
    difficulty: str(raw.difficulty, 'medium'),
    itemType,
    rawType: str(raw.item_type ?? raw.itemType),
    stem: str(raw.stem ?? raw.question),
    options,
    correctIndex,
    correctIndices,
    explanationCorrect: str(raw.explanation_correct ?? raw.explanationCorrect ?? raw.why),
    wrongExplanations,
    rowNotes: itemType === 'matrix' ? arr(raw.row_notes ?? raw.rowNotes).map((t: any) => str(t)) : undefined,
    keyPoint: str(raw.key_point ?? raw.keyPoint),
    interaction: raw.interaction ?? null,
    caseId: raw.case_id ? str(raw.case_id) : undefined,
    cjStep: raw.cj_step ? str(raw.cj_step) : undefined,
    tags: arr(raw.tags).map((t: any) => str(t)),
    factGroup: str(raw.fact_group ?? raw.factGroup) || undefined,
    factGroupVerdict: str(raw.fact_group_verdict ?? raw.factGroupVerdict) || undefined,
    // No citation gives an empty list and the view renders nothing at all; a citation that cannot
    // become a line is a defect the test names, not something to print half of. Both shapes the
    // bank uses are read here: `source` on ordinary items, `sources` on grid items.
    sources: sourceLines(raw).length ? sourceLines(raw) : undefined,
    copiedFrom: raw.copied_from ? str(raw.copied_from) : undefined,
    copiedAt: raw.copied_at ? str(raw.copied_at) : undefined,
  };
}

function normalizeExhibit(e: any, i: number): Exhibit {
  if (typeof e === 'string') return { label: `Exhibit ${i + 1}`, body: e };
  return {
    label: str(e?.label ?? e?.title ?? e?.name, `Exhibit ${i + 1}`),
    body: str(e?.body ?? e?.content ?? e?.text ?? e?.notes),
  };
}

export function normalizeCase(raw: any, index: number): CaseStudy {
  const exhibits = arr(raw.exhibits ?? raw.exhibit).map(normalizeExhibit);
  return {
    id: str(raw.case_id ?? raw.id, `case-${index}`),
    title: str(raw.title ?? raw.name, 'Case study'),
    stem: str(raw.stem ?? raw.case_stem ?? raw.scenario ?? raw.presentation ?? raw.description),
    exhibits,
    items: [],
  };
}

export type LoadResult = Bank;

const bankCache: { value: Bank | null } = { value: null };

/**
 * The manifest on its own: item counts per track and per section, and nothing else.
 *
 * The landing page shows four numbers. Loading 101 batch files to compute them was the single
 * largest cost on the site, so the counts are written into index.json at build time by
 * scripts/bank-counts.mjs and this reads only that file. Batches are fetched by loadBank() when a
 * session actually needs items.
 */
function summaryFromManifest(manifest: any, errors: string[] = []): Bank {
  return {
    items: [],
    cases: [],
    loaded: [],
    errors,
    disclaimer: '',
    title: '',
    counts: manifest?.counts,
    topics: manifest?.topics,
    types: manifest?.types,
    totals: manifest?.totals,
    standalone: manifest?.standalone,
    caseItems: manifest?.caseItems,
    collections: manifest?.collections,
    casesByTrack: manifest?.casesByTrack,
    summary: manifest?.summary,
  };
}

/**
 * The manifest as it was written into the page at build time.
 *
 * The first screen used to wait for a network round trip before it could paint anything, which on a
 * slow connection meant staring at a loading line. scripts/prerender.mjs copies the same index.json
 * into the HTML as JSON, so the landing has its counts before the first paint and asks for nothing.
 */
export function readInlineSummary(): Bank | null {
  try {
    const el = document.getElementById('ng-bank-summary');
    if (!el || !el.textContent) return null;
    const manifest = JSON.parse(el.textContent);
    return summaryFromManifest(manifest);
  } catch {
    return null;
  }
}

export async function loadBankSummary(opts: { fresh?: boolean } = {}): Promise<Bank> {
  const inline = opts.fresh ? null : readInlineSummary();
  if (inline) return inline;
  const base = (import.meta as any).env?.BASE_URL || '/';
  const root = `${base}bank/`.replace(/\/{2,}/g, '/');
  const errors: string[] = [];
  let manifest: any = {};
  try {
    const r = await fetch(`${root}index.json`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`manifest ${r.status}`);
    manifest = await r.json();
  } catch (e: any) {
    errors.push(`Could not read the bank manifest (${e?.message || e}).`);
  }
  return summaryFromManifest(manifest, errors);
}

const DEV = !!(import.meta as any).env?.DEV;

/* The bank ships inside the app: scripts/bank-bundle.mjs turns the 101 batch files into a handful
   of JS modules at build time. They are imported lazily so the landing never pays for them, and the
   picker preloads them the moment it mounts, which is what makes Start a read instead of a fetch.
   One promise, shared, so a preload and a Start never parse the bank twice. */
const bankModules = import.meta.glob('./generated/bank/exam-group-*.ts') as Record<string, () => Promise<{ default: { file: string; data: any }[] }>>;
const shardModules = import.meta.glob('./generated/bank/shard-*.ts') as Record<string, () => Promise<{ default: any[] }>>;
/* The generated review groups carry a fourth field, n, for per-row notes. The type predated that
   work, which is why reading it was a type error against data that is correct. */
type ReviewGroup = { e: string; w: Record<string, string>; k: string; n?: string | string[] };
const reviewModules = import.meta.glob('./generated/bank/review-group-*.ts') as Record<string, () => Promise<{ default: [string, ReviewGroup][] }>>;
let bundled: Promise<{ file: string; data: any }[]> | null = null;

/* A chunk that fails to load is usually transient, not missing: the mirror's edge serves a cached
   404 for about ninety seconds after a hiccup, so a reader who asks inside that window gets one
   failed import and then a good file. One retry after a second turns that into a beat instead of a
   group of questions that never arrives. A chunk that is genuinely gone still fails, after two
   attempts rather than one, and nothing here loops. */
const CHUNK_RETRY_MS = 1000;
/* A failed chunk import does not always reject: through the build's preload wrapper a 404 can come
   back as a resolved module with no default export, which is how a group disappears in silence and
   why a retry that only catches rejections never fires. So a load is retried once when it throws OR
   when it arrives empty, and after that second attempt it fails exactly as it does today. */
/* A chunk that has failed twice will not succeed on a third try in the same session, and asking
   again costs a reader on a weak connection real data: measured at 23 requests a second, sustained,
   while the failure card was already on screen. So a failed chunk is remembered here and not asked
   for again until the reader acts - Try again clears this set (clearFailedChunks, called from the
   one place that button lives), and a new page load starts clean. No timer and no backoff ladder:
   the reader's action is the retry trigger, which is what the card says it is. */
const failedChunks = new Set<string>();
export function clearFailedChunks() { failedChunks.clear(); }

function loadChunk<T>(key: string, load: () => Promise<T>): Promise<T> {
  if (failedChunks.has(key)) return Promise.reject(new Error('this question group did not load; try again'));
  const arrived = (m: any) => !!m && m.default !== undefined && m.default !== null;
  const again = (left: number): Promise<T> => load().then(
    (m) => (arrived(m) ? m : retry(left, 'a question group arrived empty')),
    (e) => retry(left, e),
  );
  const retry = (left: number, why: any): Promise<T> => {
    if (left <= 0) { failedChunks.add(key); return Promise.reject(why); }
    return new Promise<void>((r) => setTimeout(r, CHUNK_RETRY_MS)).then(() => again(left - 1));
  };
  return again(1);
}

export function preloadBank() {
  if (!bundled) {
    const keys = Object.keys(bankModules).sort();
    bundled = Promise.all(keys.map((k) => loadChunk(k, () => bankModules[k]())))
      .then((mods) => mods.flatMap((m) => m.default))
      /* A memoised rejection is worse than the failure that caused it: every later Start in this
         tab would be refused by it, long after the edge recovered. Only a success stays cached. */
      .catch((e) => { bundled = null; throw e; });
  }
  return bundled;
}

/* The rationale is not part of what a question needs on screen: it is a second payload, streamed
   after the exam payload and attached by item id. Until it lands the review screen shows the
   question and its answer, with one quiet line where the rationale goes. */
let reviewMap: Map<string, ReviewGroup> | null = null;
/* One entry per load, not one for the whole set: a practice section only needs its own review
   group, and memoising that separately is what stops a second section's load from being answered
   by the first section's promise. */
const reviewPromises = new Map<string, Promise<void>>();
const reviewListeners = new Set<() => void>();

export const reviewIsLoading = () => reviewMap === null;
export function onReviewReady(fn: () => void) {
  reviewListeners.add(fn);
  return () => { reviewListeners.delete(fn); };
}

/* Reads a wrong-option reason block into the shape the renderer uses, keyed by option index. Both
   writers go through here - the bank as it assembles, and the review payload when it lands
   afterwards - so the data is read one way and never by position.

   The bank used to store these as an array in the order of the wrong options, and this function
   used to number them 0, 1, 2. For the third of the bank whose array was not in option order that
   printed one option's reason under another, and the correct answer could appear in the wrong
   list. Now a key carries the option number. An array is rejected instead of being renumbered,
   because renumbering is the guess that caused the defect; a key outside the option range, or one
   naming a correct option, is dropped. */
export function readWrongExplanations(raw: any, options: string[], correctIndices: number[]): Record<number, string> {
  const out: Record<number, string> = {};
  if (Array.isArray(raw)) {
    if (raw.length) {
      console.warn('bank: explanations_wrong is an array; it must be an object keyed by option index. '
        + 'Withholding the wrong-option reasons for that item rather than guessing their options.');
    }
    return out;
  }
  if (!raw || typeof raw !== 'object') return out;
  Object.keys(raw).forEach((k) => {
    const i = Number(k);
    if (!Number.isInteger(i) || i < 0 || i >= options.length) return;
    if (correctIndices.includes(i)) return;
    const t = str(raw[k]);
    if (t) out[i] = t;
  });
  return out;
}

/* ---------------------------------------------------------------- answer keys
 *
 * The key is no longer part of the bundle: correctIndex, correctIndices, the explanations, the key
 * point and a matrix or bowtie item's row answers all live in the account database, one row per
 * item, behind a function that answers for the item it is asked about. Each screen asks for the key
 * of the question it is showing, so the bank costs one request per question instead of one request
 * for everything.
 *
 * This is the only place the key enters the page. Every existing screen keeps reading the same
 * fields: applyKey() fills the item in place.
 */
const KEY_API = () => {
  const cfg = (typeof window !== 'undefined' && (window as any).NURSEGULF_AUTH) || {};
  const base = cfg.supabaseUrl || 'https://nqvloooqjaxdhyasmlvr.supabase.co';
  const anon = cfg.supabaseAnonKey || 'sb_publishable_A4FwNJlfVmdBnalGgp3dFg_RgB_J8Ax';
  /* The key is served to an account, not to the public. The page carries the signed-in account's
     token when there is one; the anon key stays in the apikey header because that names the
     project, but on its own it no longer gets an answer back. */
  let token = '';
  try {
    const auth = (window as any).NurseGulfAuth;
    const session = auth && typeof auth.getSession === 'function' ? auth.getSession() : null;
    token = (session && session.access_token) || '';
  } catch { token = ''; }
  return { url: String(base).replace(/\/$/, '') + '/rest/v1/rpc/ng_key', anon, token };
};

/* Is there an account in this page? The key is served to an account and refused to anon by design,
   so asking without one is a request we know will come back 401 - and the refusal then has to be
   explained to a reader who was never able to ask. Every caller that would ask checks this first. */
/* A refusal is not a delivery failure. The function answers 401 / permission denied (42501) when
   the token is stale or nobody is signed in, and that is the state a reader is most likely to be in
   mid-set: signed in when the set started, lapsed by the time the key is asked for. Telling them a
   courier lost the key is untrue and gives them nothing to do, so the refusal is recorded here and
   the dead token is dropped - the page then shows the sign-in gate, which is a thing they can act
   on, and the next load does not repeat the same failing call. */
let authRefused = false;

export function keyAuthRefused(): boolean {
  return authRefused;
}

function dropStaleSession(): void {
  try {
    const b = (window as any).NurseGulfAuth;
    if (b && typeof b.signOut === 'function') { b.signOut(); return; }
  } catch { /* fall through to the storage clear */ }
  try {
    for (const k of Object.keys(window.localStorage)) {
      if (/auth-token|supabase.*auth/i.test(k)) window.localStorage.removeItem(k);
    }
  } catch { /* nothing else to drop */ }
}

export function hasSession(): boolean {
  try {
    const auth = (window as any).NurseGulfAuth;
    const session = auth && typeof auth.getSession === 'function' ? auth.getSession() : null;
    return !!(session && session.access_token);
  } catch { return false; }
}

const keyLoaded = new Set<string>();
/* The key itself, not just the fact that one arrived. The bank is rebuilt whenever a batch or a
   track's first pass lands (App.tsx replaces bank on loadBank()/loadBankSection), and a rebuild
   makes new item objects. "Loaded" was tracked by id alone, so a new object for an id whose key had
   already arrived was told its key was loaded and given nothing: the results screen then graded a
   right answer as wrong while the row written at submit, on the old object, said ok true. The
   payload is kept and re-applied to whichever object asks. */
const keyCache = new Map<string, any>();
const keyPending = new Map<string, Promise<boolean>>();
const keyListeners = new Set<() => void>();
/* One retry, short backoff. A key request that fails on a flaky phone connection used to leave the
   item ungraded until the reader pressed Check answer again, which reads as the site being broken. */
const KEY_RETRY_MS = 400;
/* The account bundle is a separate download that the page starts on load plus idle, and it is what
   defines window.NurseGulfAuth. A reader who finishes a mock in ninety seconds can beat it, and the
   key ask that arrives first used to answer "did not arrive" at once - no request, no pending state,
   nothing to re-ask when the session turned up - so a fast attempt went unmarked. This waits for the
   bundle, once for the whole page, with a bound, and never sends a request without a token. */
const AUTH_WAIT_MS = 6000;
const AUTH_POLL_MS = 250;
let authWait: Promise<void> | null = null;

function authBundleReady(): boolean {
  try {
    const auth = (window as any).NurseGulfAuth;
    return !!(auth && typeof auth.getSession === 'function');
  } catch {
    return false;
  }
}

export function waitForAuthBundle(): Promise<void> {
  if (authBundleReady()) return Promise.resolve();
  if (authWait) return authWait;
  authWait = new Promise<void>((resolve) => {
    const started = Date.now();
    const tick = () => {
      if (authBundleReady() || Date.now() - started >= AUTH_WAIT_MS) { authWait = null; resolve(); return; }
      setTimeout(tick, AUTH_POLL_MS);
    };
    tick();
  });
  return authWait;
}

/* The bound above is a clock, and what it waits for is a separate 255 KB download on a connection
   that is often a phone on mobile data. Six seconds can expire with the bundle still in flight, and
   until now nothing asked again when it landed: the attempt stayed unmarked for good even though the
   session turned up a second later. So the page keeps one watch past the bound. When a token
   appears, every key screen is told once and re-asks its own items - the objects the reader is
   looking at, not the ones that were refused. One round, then the watch stops, so a bundle that
   announces itself twice or a screen that re-renders cannot start a second round of key traffic. */
const AUTH_LATE_MS = 90000;
const AUTH_LATE_POLL_MS = 500;
let authLateTimer: any = null;
let authLateDone = false;
let authLateWanted = false;
const authArrived = new Set<() => void>();

/** Told once when a session arrives after the wait expired. Not a key event: it fires at most once
 *  per page, which is what keeps the re-ask to a single round. */
export function onAuthArrived(fn: () => void) {
  authArrived.add(fn);
  return () => { authArrived.delete(fn); };
}

function watchForLateAuth() {
  if (authLateDone || authLateWanted) return;
  authLateWanted = true;
  const started = Date.now();
  const tick = () => {
    authLateTimer = null;
    if (authLateDone) return;
    if (KEY_API().token) {
      authLateDone = true;
      authArrived.forEach((fn) => { try { fn(); } catch { /* one screen's throw must not stop the rest */ } });
      return;
    }
    if (Date.now() - started >= AUTH_LATE_MS) { authLateDone = true; return; }
    authLateTimer = setTimeout(tick, AUTH_LATE_POLL_MS);
  };
  tick();
}

export const keyIsLoaded = (id: string) => keyLoaded.has(id);
/** A key that has been asked for and has not answered yet. Not the same as one that did not arrive:
 *  a screen that says "did not arrive" while the request is still in flight is telling a reader on a
 *  slow connection that something failed when nothing has. */
export const keyIsPending = (id: string) => keyPending.has(id);
export function onKeyReady(fn: () => void) {
  keyListeners.add(fn);
  return () => { keyListeners.delete(fn); };
}

/* A response fills the item in place. Every field is optional: a response that names no row leaves
   the item as it was rather than blanking what another load already put there. */
function applyKey(item: Item, k: any) {
  if (!k || typeof k !== 'object' || k.found === false) return;
  const ints = (v: any) => (Array.isArray(v) ? v.map((n: any) => Number(n)).filter((n: number) => Number.isFinite(n) && n >= 0) : []);
  const idx = ints(k.k);
  if (idx.length) {
    item.correctIndices = idx;
    item.correctIndex = idx[0];
  }
  if (typeof k.e === 'string') item.explanationCorrect = k.e;
  if (k.w && typeof k.w === 'object') item.wrongExplanations = readWrongExplanations(k.w, item.options, item.correctIndices);
  if (typeof k.p === 'string') item.keyPoint = k.p;
  if (Array.isArray(k.n)) item.rowNotes = k.n.map((t: any) => str(t));
  const rows = (item.interaction && Array.isArray(item.interaction.rows)) ? item.interaction.rows : null;
  if (rows && Array.isArray(k.rows)) {
    k.rows.forEach((v: any, i: number) => {
      const r = rows[i];
      if (r && typeof r === 'object') r.correct = Number(v);
    });
  }
  if (rows && k.buckets && typeof k.buckets === 'object') {
    rows.forEach((r: any) => {
      if (!r || typeof r !== 'object') return;
      const own = k.buckets[String(r.bucket)];
      if (Array.isArray(own)) r.correct_indices = own.map((n: any) => Number(n));
    });
  }
  if (Array.isArray(k.icol) && item.interaction) item.interaction = { ...item.interaction, correct: k.icol.map((n: any) => Number(n)) };
  keyCache.set(item.id, k);
  keyLoaded.add(item.id);
}

/** The key for one item. Resolves true once that item's key is in hand, false when it did not
    arrive (a session that ended, a network drop, a refusal), so the caller can say so instead of
    marking an answer against an empty key. */
export function ensureKey(item: Item): Promise<boolean> {
  if (!item || !item.id) return Promise.resolve(false);
  if (keyLoaded.has(item.id)) {
    /* Re-apply on every ask: this object may be a rebuild of one that already had the key. */
    const held = keyCache.get(item.id);
    if (held) {
      const wasMissing = keyMissing(item);
      applyKey(item, held);
      /* A key that lands from memory has to be announced like one that lands from the network.
         Without this, a screen that asked a rebuilt item was filled in silently: the results screen
         of a finished mock drew the twenty questions of the paper, the bank was replaced under it a
         few seconds later, the new objects were filled from the cache, and the screen kept the
         verdicts it had computed against an empty key - so a paper that was marked perfectly said
         its answer keys never arrived. One round: the second ask finds the item already keyed and
         says nothing, which is what stops the loop. */
      if (wasMissing && !keyMissing(item)) keyListeners.forEach((fn) => fn());
    }
    return Promise.resolve(true);
  }
  const started = keyPending.get(item.id);
  if (started) return started;
  const api = KEY_API();
  /* No account, no request. The function refuses anon by design, so calling it signed out buys a
     401 and nothing else, and the screen that asked then has to explain a failure it created.

     A token that is absent because the account bundle has not landed yet is a different thing from a
     reader who is not signed in, and it is the one that cost a submitted attempt its whole score: the
     results screen asked, the bundle was still downloading, every item answered false at once, and
     nothing asked again. So wait for the bundle - once for the page, bounded, shared by every item
     that is waiting - and only then decide. A reader whose bundle is already here and who has no
     session still gets an immediate no, which is the case that must not sit for seconds. */
  if (!api.token) {
    if (!authBundleReady()) {
      return waitForAuthBundle().then(() => {
        if (KEY_API().token) return ensureKey(item);
        /* Late, not absent: keep the page watching so this screen is told once when the bundle
           lands, instead of the refusal being final. */
        watchForLateAuth();
        return false;
      });
    }
    return Promise.resolve(false);
  }
  const post = () => fetch(api.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: api.anon, Authorization: 'Bearer ' + (api.token || api.anon) },
    body: JSON.stringify({ p_item: item.id }),
  })
    .then((r) => {
      if (r.ok) return r.json();
      /* 401 and 403 are the server saying it does not know this reader; 42501 is Postgres saying the
         role may not read the row. Both mean "not signed in", not "the key was lost". */
      if (r.status === 401 || r.status === 403) { authRefused = true; dropStaleSession(); return null; }
      return r.json().catch(() => null).then((body: any) => {
        const code = String((body && (body.code || body.error_code)) || '');
        if (code === '42501') { authRefused = true; dropStaleSession(); }
        return null;
      });
    })
    .then((k) => { applyKey(item, k); keyListeners.forEach((fn) => fn()); })
    /* A key that did not arrive is reported back as false rather than swallowed: the screen that
       asked has to tell the reader, because an empty rationale under a marked answer reads as a
       wrong answer. Nothing is cached as loaded, so the next screen that asks tries again. */
    .catch(() => {});
  const p = post()
    .then(() => (keyLoaded.has(item.id) ? undefined : new Promise<void>((res) => { setTimeout(res, KEY_RETRY_MS); }).then(post)))
    .then(() => { keyPending.delete(item.id); return keyLoaded.has(item.id); });
  keyPending.set(item.id, p);
  return p;
}

/* Every Bank built on this page. A section load builds its own Bank and never writes bankCache, so
   re-attaching the rationale only to the cached bank left the practice screen's items with an empty
   explanation for good: the heading rendered, the paragraph under it never had text. */
const liveBanks = new Set<Bank>();

function attachReview(bank: Bank) {
  if (!reviewMap) return;
  bank.items.forEach((it) => {
    const r = reviewMap!.get(it.id);
    if (!r) return;
    if (r.e) it.explanationCorrect = r.e;
    if (r.w) {
      const mapped = readWrongExplanations(r.w, it.options, it.correctIndices);
      if (Object.keys(mapped).length) it.wrongExplanations = mapped;
    }
    if (r.n) it.rowNotes = arr(r.n).map((t: any) => str(t));
    if (r.k) it.keyPoint = r.k;
  });
}

/* The rationale for one section, or for everything when the caller has no section in hand (an
   attempt that can span every section, and the results screen that reviews it). Loading all twelve
   groups because a section's screen is open is what put 416 KB of rationale on a page that needed
   one group of it. */
export function preloadReview(track?: TrackId, section?: string) {
  const groups = track && section ? sectionGroupNumbers(track, section) : null;
  const key = groups && groups.length ? `${track}|${section}` : 'all';
  const started = reviewPromises.get(key);
  if (started) return started;
  const keys = Object.keys(reviewModules).sort();
  const wanted = (groups && groups.length ? groups.map((n) => keys[n - 1]).filter(Boolean) : keys) as string[];
  const p = Promise.all(wanted.map((k) => reviewModules[k]()))
    .then((mods) => {
      /* groups are disjoint by item id, so merging into whatever is already loaded is safe and
         lets a second section add its own group without discarding the first */
      const map = reviewMap ?? new Map<string, ReviewGroup>();
      mods.forEach((m) => m.default.forEach(([id, r]) => map.set(id, r)));
      reviewMap = map;
      liveBanks.forEach((b) => attachReview(b));
      reviewListeners.forEach((f) => f());
    })
    .catch(() => {
      /* a failed group must not look like "everything is loaded": keep the map null so the review
         screen still says the rationale is on its way */
      reviewPromises.delete(key);
      reviewListeners.forEach((f) => f());
    });
  reviewPromises.set(key, p);
  return p;
}

/* One place that turns batch payloads into a Bank, so a full load and a single-section load cannot
   drift apart in what they normalise or what they attach. */
function assembleBank(results: { f: string; data?: any; error?: string }[]): Bank {
  const byId = new Map<string, Item>();
  const casesById = new Map<string, CaseStudy>();
  const loaded: string[] = [];
  const errors: string[] = [];
  let disclaimer = '';
  let title = '';
  results.forEach((res: any) => {
    if (res.error) { errors.push(`${res.f}: ${res.error}`); return; }
    const data = res.data || {};
    loaded.push(res.f);
    if (!disclaimer && data.disclaimer) disclaimer = str(data.disclaimer);
    if (!title && data.title) title = str(data.title);
    arr(data.items).forEach((raw: any, k: number) => {
      const item = normalizeItem(raw, k);
      byId.set(item.id, item);
    });
    arr(data.cases).forEach((raw: any, k: number) => {
      const c = normalizeCase(raw, k);
      const prev = casesById.get(c.id);
      casesById.set(c.id, prev ? { ...prev, ...c, exhibits: c.exhibits.length ? c.exhibits : prev.exhibits } : c);
    });
  });
  const items = [...byId.values()];
  items.forEach((item) => {
    if (!item.caseId) return;
    const c = casesById.get(item.caseId);
    if (c) c.items.push(item);
  });
  const cases = [...casesById.values()].map((c) => ({
    ...c,
    items: c.items.sort((a, b) => cjRank(a.cjStep) - cjRank(b.cjStep)),
  }));
  const bank: Bank = { items, cases, loaded, errors, disclaimer, title };
  liveBanks.add(bank);
  attachReview(bank);
  return bank;
}

/* A section's groups, resolved through taxonomy: the generated map is keyed by the bank's own raw
   section value ("nclex|pharm"), while a route carries the taxonomy id ("pharmacology"). Comparing
   the two directly silently loads the wrong group. */
export function sectionGroupNumbers(track: TrackId, section: string): number[] {
  const out = new Set<number>();
  Object.entries(GROUP_OF_SECTION).forEach(([k, n]) => {
    const [t, raw] = k.split('|');
    if (t !== track) return;
    if (sectionMeta(track, raw).id !== section) return;
    out.add(n);
  });
  return [...out].sort((a, b) => a - b);
}

const sectionPromises = new Map<string, Promise<{ file: string; data: any }[]>>();

/* Only the groups that can answer this section. Memoised per section, so opening another section
   later fetches only what that one needs. */
export function preloadSection(track: TrackId, section: string) {
  const key = `${track}|${section}`;
  let p = sectionPromises.get(key);
  if (!p) {
    const keys = Object.keys(bankModules).sort();
    const wanted = sectionGroupNumbers(track, section).map((n) => keys[n - 1]).filter(Boolean) as string[];
    p = Promise.all(wanted.map((k) => loadChunk(k, () => bankModules[k]())))
      /* A group that did not arrive resolves to nothing: the preload helper swallows the failure
         once the handler has claimed it, so a missing module is an undefined entry here rather
         than a rejection. Name it instead of letting a TypeError escape. */
      .then((mods) => mods
        .map((m, i) => {
          if (!m || !(m as any).default) throw new Error(`group ${wanted[i]} did not arrive`);
          return (m as any).default as any[];
        })
        .flat())
      /* A failed section must be retryable: a memoised rejection would make every retry answer
         with the first failure. Only a success stays cached. */
      .catch((e) => {
        sectionPromises.delete(key);
        /* The group name is a build path: useful in the console, noise on a student's screen. */
        console.warn('[bank] section group failed:', e?.message || e);
        throw new Error('one question file did not arrive');
      });
    sectionPromises.set(key, p);
  }
  return p;
}

/* A Bank holding one section, with the manifest's counts kept so every picker and badge that reads
   counts still answers from metadata rather than from what happens to be loaded. */
export async function loadBankSection(track: TrackId, section: string): Promise<Bank> {
  const results: { f: string; data?: any; error?: string }[] = [];
  try {
    (await preloadSection(track, section)).forEach((b) => results.push({ f: b.file, data: b.data }));
  } catch (e: any) {
    const why = String(e?.message || e || '').replace(/\s+/g, ' ').slice(0, 120);
    results.push({ f: section, error: why ? `Could not read this section's questions (${why}).` : `Could not read this section's questions.` });
  }
  const bank = assembleBank(results);
  try {
    const summary = await loadBankSummary();
    bank.counts = summary.counts;
    bank.topics = summary.topics;
    bank.types = summary.types;
    bank.totals = summary.totals;
    bank.standalone = summary.standalone;
    bank.caseItems = summary.caseItems;
    bank.collections = summary.collections;
    bank.casesByTrack = summary.casesByTrack;
    bank.summary = summary.summary;
  } catch { /* the manifest is a nicety here, not a requirement */ }
  return bank;
}

/* A mixed session needs a pool to draw from, not the whole bank. One group per section of the
   track is a fifth of the exam payload and still hundreds of items, and it is the difference
   between a learner reading question one in three seconds and in eight. The rest streams in
   after the first question is on screen; see preloadBank's caller. */
export function firstPassGroups(track: TrackId): number[] {
  const out = new Set<number>();
  Object.entries(GROUP_OF_SECTION).forEach(([k, n]) => {
    const [t] = k.split('|');
    if (t === track) out.add(Number(n));
  });
  return [...out].sort((a, b) => a - b);
}

export async function loadBankFirstPass(track: TrackId): Promise<Bank> {
  (window as any).__ngBankBusy = true;
  try {
  const results: { f: string; data?: any; error?: string }[] = [];
  const shardKey = './generated/bank/shard-' + track + '.ts';
  const shard = shardModules[shardKey] ? await loadChunk(shardKey, () => shardModules[shardKey]()).catch(() => null) : null;
  if (shard && (shard as any).default) {
    results.push({ f: 'shard', data: { items: (shard as any).default, cases: [] } });
  } else {
    const keys = Object.keys(bankModules).sort();
    const wanted = firstPassGroups(track).map((n) => keys[n - 1]).filter(Boolean) as string[];
    /* This is the path that loses a group in silence: a chunk that 404s resolves to null here and
       the section simply has fewer questions. One retry first, so a transient edge failure does
       not become a missing group; the null fallback stays for a chunk that is genuinely gone. */
    const mods = await Promise.all(wanted.map((k) => loadChunk(k, () => bankModules[k]()).catch(() => null)));
    mods.forEach((m, i) => {
      if (m && (m as any).default) results.push(...((m as any).default as any[]));
      else results.push({ f: wanted[i], error: 'Could not read this section\'s questions.' });
    });
  }
  const bank = assembleBank(results);
  try {
    const summary = await loadBankSummary();
    bank.counts = summary.counts;
    bank.topics = summary.topics;
    bank.types = summary.types;
    bank.totals = summary.totals;
    bank.standalone = summary.standalone;
    bank.caseItems = summary.caseItems;
    bank.casesByTrack = summary.casesByTrack;
    bank.summary = summary.summary;
  } catch { /* the manifest is a nicety here, not a requirement */ }
  return bank;
  } finally { (window as any).__ngBankBusy = false; }
}

export async function loadBank(opts: { fixtures?: boolean } = {}): Promise<Bank> {
  if (bankCache.value && !opts.fixtures) return bankCache.value;

  const base = (import.meta as any).env?.BASE_URL || '/';
  const root = `${base}bank/`.replace(/\/{2,}/g, '/');
  const errors: string[] = [];
  const results: { f: string; data?: any; error?: string }[] = [];
  try {
    (await preloadBank()).forEach((b) => results.push({ f: b.file, data: b.data }));
  } catch (e: any) {
    errors.push(`Could not read the question bank (${e?.message || e}).`);
  }
  /* Fixtures are a development tool: the file is not in the build, so this can never point at a
     shipped file. ?fixtures=1 in a production URL must not be able to show invented items. */
  if (opts.fixtures && DEV) {
    try {
      const r = await fetch(`${root}_fixtures.json`, { cache: 'no-store' });
      if (r.ok) results.push({ f: '_fixtures.json', data: await r.json() });
    } catch { /* dev only */ }
  }

  const byId = new Map<string, Item>();
  const casesById = new Map<string, CaseStudy>();
  const loaded: string[] = [];
  let disclaimer = '';
  let title = '';

  results.forEach((res: any, i) => {
    if (res.error) { errors.push(`${res.f}: ${res.error}`); return; }
    const data = res.data || {};
    loaded.push(res.f);
    if (!disclaimer && data.disclaimer) disclaimer = str(data.disclaimer);
    if (!title && data.title) title = str(data.title);
    arr(data.items).forEach((raw: any, k: number) => {
      const item = normalizeItem(raw, k);
      byId.set(item.id, item); // later files win, so a correction can supersede an item
    });
    arr(data.cases).forEach((raw: any, k: number) => {
      const c = normalizeCase(raw, k);
      const prev = casesById.get(c.id);
      casesById.set(c.id, prev ? { ...prev, ...c, exhibits: c.exhibits.length ? c.exhibits : prev.exhibits } : c);
    });
  });

  const items = [...byId.values()];
  items.forEach((item) => {
    if (!item.caseId) return;
    const c = casesById.get(item.caseId);
    if (c) c.items.push(item);
  });

  const cases = [...casesById.values()].map((c) => ({
    ...c,
    items: c.items.sort((a, b) => cjRank(a.cjStep) - cjRank(b.cjStep)),
  }));

  const bank: Bank = { items, cases, loaded, errors, disclaimer, title };
  if (!opts.fixtures) {
    liveBanks.add(bank);
    bankCache.value = bank;
  }
  attachReview(bank);
  return bank;
}

export const CJ_STEPS = ['recognize_cues', 'analyze_cues', 'prioritize_hypotheses', 'generate_solutions', 'take_action', 'evaluate_outcomes'];

export function cjRank(step?: string) {
  if (!step) return 99;
  const s = step.toLowerCase().replace(/[^a-z]+/g, '_');
  const i = CJ_STEPS.findIndex((x) => x === s || x.startsWith(s) || s.startsWith(x));
  return i < 0 ? 99 : i;
}

export const cjLabel = (step?: string) => {
  if (!step) return '';
  const s = step.toLowerCase().replace(/[^a-z]+/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

// ---------------------------------------------------------------- seen items

const SEEN_KEY = 'ng.seen.v1';

type SeenMap = Record<string, number>;

export function readSeen(): SeenMap {
  try { return JSON.parse(localStorage.getItem(SEEN_KEY) || '{}'); } catch { return {}; }
}

export function markSeen(ids: string[]) {
  const seen = readSeen();
  const now = Date.now();
  ids.forEach((id) => { seen[id] = (seen[id] || 0) + 1; });
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch { /* storage full or blocked */ }
  return now;
}

export function unseenCount(items: Item[]) {
  const seen = readSeen();
  return items.filter((i) => !seen[i.id]).length;
}

/**
 * Prefer items this device has never shown. Least-seen first, then random,
 * so a section only recycles once its pool is used up.
 */
/* A mixed session has to actually be mixed: one item per section in turn, so every section the
   pool holds is in the session. */
export function pickMixed(items: Item[], count: number, seed = Date.now()): Item[] {
  /* One member per duplicate family, before the pool is split into sections: a mixed set is the
     session where two rewrites of one fact hurt most, and the split would otherwise put the siblings
     in different queues and serve both. */
  const pool = oneMemberPerFamily(items);
  const by = new Map<string, Item[]>();
  for (const it of pool) {
    const k = String((it as any).section || '');
    if (!by.has(k)) by.set(k, []);
    by.get(k)!.push(it);
  }
  const seen = readSeen();
  const order = (list: Item[]) => [...list]
    .map((item) => ({ item, r: pseudoRandom(seed, item.id) }))
    .sort((a, b) => (seen[a.item.id] || 0) - (seen[b.item.id] || 0) || a.r - b.r)
    .map((x) => x.item);
  /* Round-robin over the sections, one item per fact group per session: the same rule the plain
     picker applies, because a mixed set is the session where nine rewrites of one fact hurt most. */
  return pickFromQueues([...by.values()].map(order), count, { groupOf: familyGroupOf });
}

export function pickItems(items: Item[], count: number, seed = Date.now()): Item[] {
  const seen = readSeen();
  /* The duplicate families from scripts/duplicate-stems-baseline.json, one member per family per
     draw. The filter runs before the order is chosen so the member the baseline keeps is the one that
     survives; pickFromQueues gets the same families as a group so a queue can never spend two slots
     on one family even if a caller passes an unfiltered pool. */
  const shuffled = [...oneMemberPerFamily(items)]
    .map((item) => ({ item, r: pseudoRandom(seed, item.id) }))
    .sort((a, b) => (seen[a.item.id] || 0) - (seen[b.item.id] || 0) || a.r - b.r)
    .map((x) => x.item);
  /* At most one item per ruled duplicate group. Items with no group are untouched: each is a fact of
     its own. A session returns fewer items rather than repeating a fact to reach the count. */
  return pickFromQueues([shuffled], count, { groupOf: familyGroupOf });
}

function pseudoRandom(seed: number, key: string) {
  let h = seed ^ 0x9e3779b9;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 2654435761);
  return ((h >>> 0) % 100000) / 100000;
}

// ---------------------------------------------------------------- answers

export type Answer = number | number[] | null;

/** Nothing was picked: no answer at all, or a set-type answer holding no pick. A candidate who
 *  selects an option and then clears it has answered nothing, and a screen that counts that as an
 *  answer is describing a pick that is not there. */
export function answerIsBlank(a: Answer): boolean {
  if (a === null || a === undefined) return true;
  if (typeof a === 'number') return !(a >= 0);
  if (!Array.isArray(a)) return true;
  return !a.some((x) => typeof x === 'number' && x >= 0);
}

export function emptyAnswer(item: Item): Answer {
  switch (item.itemType) {
    case 'sata':
    case 'bowtie':
      return [];
    case 'matrix':
      return matrixRows(item).map(() => -1);
    default:
      return null;
  }
}

export function matrixColumns(item: Item): string[] {
  const cols = item.interaction?.columns;
  if (Array.isArray(cols) && cols.length) return cols.map((c: any) => (typeof c === 'string' ? c : str(c?.name ?? c?.label)));
  const mcols = item.interaction?.matrix?.columns;
  if (Array.isArray(mcols) && mcols.length) return mcols.map((c: any) => str(c?.name ?? c?.label ?? c));
  return ['Indicated', 'Not indicated'];
}

export function matrixRows(item: Item): { label: string; correct: number }[] {
  const rows = item.interaction?.rows;
  if (Array.isArray(rows) && rows.length) {
    /* A row may name its correct column instead of numbering it ("Registered nurse" rather than
       0). Number("Registered nurse") is NaN, and NaN never equals the column a candidate picked,
       so those items could never be scored correct however the candidate answered. Resolve a name
       against the table's own columns; a number passes through untouched. */
    const cols = matrixColumns(item);
    const columnOf = (v: any) => {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
      const name = str(v).trim().toLowerCase();
      const at = name ? cols.findIndex((c) => c.trim().toLowerCase() === name) : -1;
      return at >= 0 ? at : NaN;
    };
    return rows.map((r: any, i: number) => ({
      label: str(r?.label ?? r?.text ?? r?.statement ?? r),
      /* No fallback to column 0. When the key has not arrived there is no correct column to grade
         against, and defaulting to 0 marked a right answer wrong and an all-first-column answer
         right on the 34 of 35 matrix items whose true key is not column 0. NaN means "not known",
         and every reader of this value has to treat it as ungraded rather than as a verdict. */
      correct: (() => {
        const raw = r?.correct ?? r?.correct_column ?? r?.correct_index ?? r?.answer ?? item.interaction?.correct?.[i];
        return raw === undefined || raw === null ? NaN : columnOf(raw);
      })(),
    }));
  }
  const correct = arr(item.interaction?.correct ?? item.interaction?.correct_indices).map((n: any) => Number(n));
  return item.options.map((label, i) => ({ label, correct: Number.isFinite(correct[i]) ? correct[i] : i === item.correctIndex ? 1 : 0 }));
}

export function bowtieBuckets(item: Item): { name: string; correct: number[] }[] {
  const it = item.interaction || {};
  const names: string[] = Array.isArray(it.buckets) ? it.buckets : [];
  const rows: any[] = Array.isArray(it.rows) ? it.rows : [];
  if (!names.length || !rows.length) return [];
  const label = (b: string) => String(b).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  return names.map((b) => {
    const row = rows.find((r) => String(r.bucket) === String(b)) || {};
    const correct = arr(row.correct_indices).map((n: any) => Number(n)).filter((n) => Number.isFinite(n));
    return { name: label(b), correct };
  });
}

export function bowtieColumns(item: Item): { name: string; count: number }[] {
  const buckets = bowtieBuckets(item);
  if (buckets.length) return buckets.map((b) => ({ name: b.name, count: b.correct.length || 2 }));
  const cols = item.interaction?.columns ?? item.interaction?.bowtie?.columns;
  if (Array.isArray(cols) && cols.length) {
    return cols.map((c: any) => ({ name: str(c?.name ?? c?.label ?? c), count: Number(c?.count) || 2 }));
  }
  return [];
}

// ---------------------------------------------------------------- multiple response scoring
//
// Two rules, one switch, no item changes. "partial" is the NCLEX plus/minus method: +1 for each
// correct option picked, -1 for each wrong option picked, floored at zero, over the number of
// correct options. An item counts as correct when that score reaches half. "all" is the plain
// all-or-nothing rule: every correct option and nothing else.

export type SataRule = 'partial' | 'all';

const SATA_RULE_KEY = 'ng.sata.rule.v1';

function readSataRule(): SataRule {
  try { return localStorage.getItem(SATA_RULE_KEY) === 'all' ? 'all' : 'partial'; } catch { return 'partial'; }
}

let SATA_RULE: SataRule = readSataRule();

export const getSataRule = (): SataRule => SATA_RULE;
export function setSataRule(rule: SataRule) {
  SATA_RULE = rule === 'all' ? 'all' : 'partial';
  try { localStorage.setItem(SATA_RULE_KEY, SATA_RULE); } catch { /* storage blocked */ }
}

export type SataScore = {
  /** how many of the correct options were picked */
  hits: number;
  /** how many wrong options were picked */
  misses: number;
  /** how many options are correct in this item */
  correctCount: number;
  /** plus/minus points, never below zero */
  credit: number;
  /** credit as a share of the item, 0 to 1 */
  fraction: number;
  /** whether the item counts as correct under the active rule */
  correct: boolean;
  /** whether the answer is exactly the key, whatever the rule */
  exact: boolean;
};

export function scoreSata(item: Item, answer: Answer, rule: SataRule = SATA_RULE): SataScore {
  const key = item.correctIndices || [];
  const picked = Array.isArray(answer) ? (answer as number[]).filter((n) => typeof n === 'number' && n >= 0) : [];
  const hits = picked.filter((n) => key.includes(n)).length;
  const misses = picked.filter((n) => !key.includes(n)).length;
  const correctCount = key.length || 1;
  const credit = Math.max(0, hits - misses);
  const fraction = Math.min(1, credit / correctCount);
  const exact = hits === key.length && misses === 0;
  return {
    hits,
    misses,
    correctCount,
    credit,
    fraction,
    exact,
    correct: rule === 'all' ? exact : fraction >= 0.5,
  };
}

/** No key, no verdict.
 *
 *  An item's key arrives on its own, from the account database. A key that has not arrived is not a
 *  wrong answer: graded against an empty key every pick reads as wrong, the correct answer prints as
 *  nothing, and a matrix prints "column NaN". The matrix row list and ItemView already refuse to
 *  mark that state, and the exam shell already leaves such an item out of the score it stores; this
 *  is the one question every screen asks about it, asked in one place. */
export function keyMissing(item: Item): boolean {
  if (item.itemType === 'matrix') return matrixRows(item).some((r) => !Number.isFinite(r.correct));
  return item.correctIndices.length === 0;
}

export function isCorrect(item: Item, answer: Answer): boolean {
  if (answer == null) return false;
  /* An item whose key never arrived has no correct answer, so nothing can equal it. Without this,
     an empty answer matched an empty key - eq([], []) is true - and a question nobody could have
     got right was scored as correct. The callers that already exclude key-missing rows are
     unaffected; the ones that do not now get false, which is the only honest answer. */
  if (keyMissing(item)) return false;
  const eq = (a: number[], b: number[]) => a.length === b.length && [...a].sort().join(',') === [...b].sort().join(',');
  switch (item.itemType) {
    case 'sata':
      return scoreSata(item, answer).correct;
    case 'bowtie': {
      const buckets = bowtieBuckets(item);
      if (buckets.length && Array.isArray(answer)) {
        let slot = 0;
        return buckets.every((b) => {
          const got = [(answer as number[])[slot], (answer as number[])[slot + 1]].filter((x) => typeof x === 'number' && x >= 0);
          slot += 2;
          return eq(got, b.correct);
        });
      }
      return Array.isArray(answer) && eq((answer as number[]).filter((x) => x >= 0), item.correctIndices);
    }
    /* A highlight item's answer is the set of segments the candidate picked, so it has to be
       compared as a set against correctIndices. Without this case it fell through to the
       single-number branch below, and a highlight item could never score: every attempt,
       right or wrong, came back as a miss. */
    case 'highlight':
      return Array.isArray(answer)
        && eq((answer as number[]).filter((n) => typeof n === 'number' && n >= 0), item.correctIndices);
    case 'matrix': {
      const rows = matrixRows(item);
      /* A matrix item with no key is not a wrong answer, it is an unchecked one. Saying false here
         would record a wrong answer for a candidate who may have been right. */
      if (rows.some((r) => !Number.isFinite(r.correct))) return false;
      return Array.isArray(answer) && rows.every((r, i) => (answer as number[])[i] === r.correct);
    }
    default:
      return typeof answer === 'number' && item.correctIndices.includes(answer);
  }
}

/* A highlight item either states how many findings to pick or it does not. That stated number is
   the only total this screen may print: correctIndices.length is the size of the answer, and showing
   it on an item whose stem never says the count hands the reader the size of the key before they
   start. Read from the instruction sentence only, so a number in the case details cannot be mistaken
   for the requirement, and null where the stem names no number at all. */
const COUNT_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

export function highlightAsked(item: Item): number | null {
  const sentences = (item.stem || '').split(/(?<=[.!?])\s+/);
  const ask = sentences.find((x) => /\b(highlight|select|identify|tap|choose|mark)\b/i.test(x)) || sentences[sentences.length - 1] || '';
  const m = ask.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i);
  if (!m) return null;
  const word = m[1].toLowerCase();
  const n = /^\d+$/.test(word) ? parseInt(word, 10) : COUNT_WORDS[word];
  return n && n > 0 ? n : null;
}

export function answeredCount(answers: Record<string, Answer>) {
  return Object.values(answers).filter((a) => a !== null && (!Array.isArray(a) || a.some((x) => x >= 0))).length;
}

// ---------------------------------------------------------------- selection helpers

export function itemsForSection(bank: Bank, track: TrackId, section: string) {
  return bank.items.filter((i) => i.track === track && sectionMeta(track, i.section).id === section && !i.caseId);
}

export function sectionCounts(bank: Bank, track: TrackId) {
  const map = new Map<string, number>();
  /* The manifest's own count is the answer whenever it is there: it is the size of the track, and it
     does not move as batches arrive. Counting loaded items instead made every screen that reads this
     show the size of the first-pass shard - 15 per section on a cold load, against the 600 / 508 /
     338 / 161 the same bank object already held from the manifest - and it did not correct itself
     until the last batch was parsed, so the wrong numbers lasted the whole load. The fallback stays
     for a manifest that carries no counts at all, which is the case the old test was written for. */
  const pre = bank.counts?.[track];
  if (pre) {
    Object.entries(pre).forEach(([k, v]) => map.set(sectionMeta(track, k).id, v));
    return map;
  }
  bank.items.forEach((i) => {
    if (i.track !== track) return;
    const id = sectionMeta(track, i.section).id;
    map.set(id, (map.get(id) || 0) + 1);
  });
  return map;
}
