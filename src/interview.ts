/** The interview bank's data.
 *
 *  One file, public/interview/bank.json, read at runtime. That is deliberate: adding a hospital, or
 *  replacing a set with the owner's own questions when his files arrive, is an edit to that file and
 *  nothing else - no rebuild, no code.
 *
 *  Two things every item carries, because this section is about a real interview at a real hospital:
 *  `origin` says whether the item comes from a published account of that hospital's interview
 *  ('account') or is general preparation ('generic'), and `source` says where it came from. An item
 *  with no source is either a defect or a decision, and a decision carries `no_source_note` saying
 *  why: the page shows that line where the source line would be, so a reader is never left to guess.
 */

import { useEffect, useState } from 'react';
import { shuffleCollection, dealOrders } from './interview-shuffle.mjs';
import SALTS from './interview-deal-salts.json';
import { PHOTO_WIDTHS_BY_PHOTO } from './generated/photo-widths';

export type Source = { label: string; url?: string | null };

export type Item = {
  id: string;
  origin: 'account' | 'generic';
  prompt: string;
  /** four options for the test mode; absent on an item that can only be read */
  options?: string[];
  correct?: number;
  /** the model answer, for an item with no options: study mode only */
  answer?: string;
  why?: string;
  /** Where the source carries part of the answer and the rest is the item's own judgment, this
   *  says which part is which. Read mode shows it under the reasoning, so a reader is never left
   *  to assume the document says more than it does. */
  judgment?: string;
  source?: Source;
  /** An item with no document behind it says so here, in one line, and the page shows it where the
   *  source line would be. It is not a substitute for a source: it is what stands there when the
   *  nearest document carries part of the item and not enough of it to be cited. */
  no_source_note?: string;
};

export type Hiring = { source?: Source; lines?: string[] };

export type Report = { text: string; source?: Source };

export type PhotoRec = { src: string; caption?: string; alt?: string; credit?: string; section?: string };

/**
 * One question a candidate was asked at a hospital's interview, and the bank items that answer it.
 *
 * The text is the question as it was reported, not our paraphrase of it: a list of what a panel
 * asked is only useful to a reader if it is the thing they will hear. `items` is a pointer, not a
 * claim that the item is the whole answer, and it is absent where the bank has nothing to point at.
 */
export type ReportedQuestion = { text: string; items?: string[]; answer?: string };

/** A hospital's reported questions, grouped the way the report grouped them: by subject, or by
 *  stage where the interview had stages. */
export type ReportedGroup = { title?: string | null; questions: ReportedQuestion[] };

export type Collection = {
  id: string;
  kind: 'general' | 'hospital';
  name: string;
  short?: string;
  city?: string;
  /** the country the hospital is in: a dimension of the data, not a separate section */
  country?: string;
  /** one paragraph on what the hospital is, shown under its name on its own page */
  profile?: string | null;
  /** the order the section lists them in: the owner's order first, then the rest */
  rank?: number;
  /** taken off the site on the owner's word: no card, no page, no sitemap entry, no photographs.
   *  Set by the roster; nothing is published while it is true, and clearing it publishes again. */
  retired?: boolean;
  logo?: string | null;
  /** the page the logo was taken from, recorded next to the asset the way a question records its source */
  logo_source?: string | null;
  /** a real photograph of the hospital, self-hosted, with the page it came from */
  photo?: string | null;
  photo_source?: string | null;
  /** every photograph of the hospital the roster recorded, self-hosted, in its own order */
  photos?: PhotoRec[];
  /** a published listing the hospital appears in, shown as a link under the heading */
  listed?: { label: string; url: string } | null;
  /** the hospital's own published capacity and founding year, where the roster holds them */
  bed_count?: string | null;
  opening_year?: string | number | null;
  /** one plain line about what this hospital is, when that is not obvious from the name */
  note?: string | null;
  hiring?: Hiring | null;
  /** the date the hiring vacancies were read, ISO 8601; rendered as its own muted line */
  hiring_checked_at?: string | null;
  notes?: Report[];
  /** the questions people were actually asked here, in the order they were reported */
  reported?: ReportedGroup[];
  /** the heading over the reported questions, when the default one would be wrong */
  reported_title?: string | null;
  /** what this collection's questions are, in the bank's own words: a label the reader can act on
   *  ("General preparation.") and the sentence the roster recorded behind it. The page rendered
   *  neither, so a clinical item filed under a hospital's name read as that hospital's own
   *  question - which a multiple-choice item invites far more than a conversation question does. */
  framing?: { labelled?: string | null; parts?: string[] } | null;
  /** the roster's own summary of where the questions came from, for the page's one line */
  finding?: string | null;
  items?: Item[];
};

export type Bank = { version?: number; updated?: string; note?: string; collections: Collection[] };

export type BankState =
  | { kind: 'ok'; bank: Bank }
  | { kind: 'loading' }
  | { kind: 'missing' }
  | { kind: 'error'; detail: string };

const BASE = (import.meta as any).env?.BASE_URL || '/';

export const bankUrl = () => BASE + 'interview/bank.json';

/** A logo sits under public/interview/, so the manifest's path is resolved in one place. */
export const logoHref = (c: Collection) =>
  c.logo ? BASE + 'interview/' + String(c.logo).replace(/^\.?\//, '') : '';

/* A hospital is on the site only when its record names its own exterior cover, photos/<id>.webp.
   One without a cover is not published at all: no card on /interview/, no page of its own, no
   sitemap entry. Its collection, its questions and its interview items stay in the bank, so the day
   the roster adds the cover the hospital comes back by itself. Do not "fix" this by publishing
   everything again: a hospital with no photograph of its own building is not shown. */
export type HeroMode = 'photo' | 'mark' | 'none';

/* A card declares its hero. `hero: 'mark'` says the hospital's own mark is the picture on its page
   and on its tile; `hero: 'photo'` says the photograph is, even when a mark exists. A record that
   declares nothing is read the obvious way: a cover photograph is the hero, and a mark with no
   cover is the hero. The old rule refused such a card outright, which was right about the problem
   (a mark dropped into a picture slot reads as a broken image) and wrong about the answer: the
   mark gets a plate and the hospital's name, so the page says what it means. */
export const heroMode = (c: Collection): HeroMode => {
  const declared = (c as any).hero;
  /* A cover photograph wins unless the record says otherwise, and saying otherwise is a deliberate
     act on the record, not something the renderer infers from the presence of a logo: a photograph
     of the building is the best thing a card can carry, and the mark is the honest fallback for a
     hospital that publishes no photograph of its building. So nothing publishes on a mark until a
     record declares one. */
  if (declared === 'mark') return c.logo ? 'mark' : mainPhoto(c) !== null ? 'photo' : 'none';
  if (mainPhoto(c) !== null) return 'photo';
  return 'none';
};

/* A retired record is not published anywhere: no card on the wall, no page, no sitemap entry, and
   nothing in the artefact that points at its photographs. The flag is the one switch he pulls. */
export const isPublished = (c: Collection): boolean =>
  !c.retired && (c.kind !== 'hospital' || heroMode(c) !== 'none');

export const sortedCollections = (bank: Bank): Collection[] =>
  (bank.collections || [])
    .filter((c) => c && c.id && c.name && isPublished(c))
    .slice()
    .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99) || a.name.localeCompare(b.name));

/** The items as served. Every mode reads its options through here, so Read and Test show the
 *  same order; see interview-shuffle.mjs for how the order is drawn and why. */
export const itemsOf = (c: Collection): Item[] =>
  Array.isArray(c.items) ? shuffleCollection(c.items.filter((i) => i && i.id && i.prompt)) : [];

/** An item the test mode can ask: options to pick from, and a correct index to mark the pick
 *  against.
 *
 *  The predicate asks for what the bank carries: a question with at least two options. It used to
 *  also require a numeric `correct`, which emptied the list on every set, because the served bank
 *  carries no answer key by design - id, options, origin, prompt and source are the whole item. The
 *  key arrives per item from ng_reveal (see ensureInterviewKey) carrying `c`, `w` and `j`, so the
 *  correct index is present by the time a reader can answer; the test prefetches the key for the
 *  question it is showing. When a key does not arrive, the component does not mark the answer at
 *  all - it says so - because a verdict nobody checked is worse than no verdict. */
export const answerable = (i: Item) => Array.isArray(i.options) && i.options.length >= 2;

export const testable = (c: Collection): Item[] => itemsOf(c).filter(answerable);

export const accountItems = (c: Collection): Item[] => itemsOf(c).filter((i) => i.origin === 'account');

export const genericItems = (c: Collection): Item[] => itemsOf(c).filter((i) => i.origin !== 'account');

/* The answer line for a card: the correct option's text once the key has landed, and the item's
   own answer text when the item is not a pick-one. It must not index options by an index that has
   not arrived yet - answerable() no longer implies a correct index, and options[undefined] would
   print the word undefined under a question. */
export const answerOf = (i: Item): string =>
  (typeof (i as any).correctText === 'string') ? (i as any).correctText as string : (i.answer || '');

/* The key names the right option by its index in the bank's own order. The page shows the options
   in a dealt order, so the verdict is read from the option's text and the index is only used to
   find that text. */
export const hasInterviewKey = (i: any): boolean => typeof i?.correctText === 'string';
export const correctIndexOf = (i: any): number =>
  hasInterviewKey(i) && Array.isArray(i.options) ? i.options.indexOf(i.correctText) : -1;
export const gradesRight = (i: any, pick: number): boolean =>
  hasInterviewKey(i) && Array.isArray(i.options) && i.options[pick] === i.correctText;

export async function loadBank(): Promise<BankState> {
  try {
    const res = await fetch(bankUrl(), { cache: 'no-store' });
    if (res.status === 404) return { kind: 'missing' };
    if (!res.ok) return { kind: 'error', detail: `The bank answered ${res.status}.` };
    const json = (await res.json()) as Bank;
    if (!json || !Array.isArray(json.collections)) {
      return { kind: 'error', detail: 'The bank file carries no collections.' };
    }
    /* Every item is stamped with the collection it sits in: the answer key is fetched per item and
       the item id alone is not unique across collections. */
    json.collections.forEach((c) => (c.items || []).forEach((it: any) => { it.__coll = c.id; }));
    /* The display order of each item's options, fixed here and never again. __base keeps the
       bank's own order, which is the order the key's index was written against. */
    json.collections.forEach((c) => {
      const orders = dealOrders(c.items || [], (SALTS as Record<string, number>)[c.id] || 0);
      (c.items || []).forEach((it: any) => {
        const order = orders.get(it.id);
        if (order && Array.isArray(it.options) && !it.__base) {
          it.__base = it.options;
          it.options = order.map((j: number) => it.__base[j]);
        }
      });
    });
    return { kind: 'ok', bank: json };
  } catch {
    return { kind: 'error', detail: 'The bank did not load.' };
  }
}

/** One ratio everywhere: the tile, the in-page header and the full-screen view all crop 4:5,
    so the same photograph reads identically wherever it appears. Widths are pre-generated. */
export const PHOTO_WIDTHS = [320, 640, 960, 1280];

/* Which of those widths a given photograph can honestly offer, read from the files themselves by
   scripts/photo-widths.mjs. The srcset used to be built from PHOTO_WIDTHS alone, so every card
   advertised a 1280 candidate whether or not one existed: a phone at DPR 3 picked it, got a 404,
   and showed a broken image. A list in the source is a claim; this map is the disk. */

export const photoHref = (c: Collection, width = 0): string =>
  c.photo
    ? BASE + 'interview/' + String(c.photo).replace(/^\.?\//, '').replace(/\.webp$/, width ? `-${width}.webp` : '.webp')
    : '';

export const photoSrcSet = (c: Collection): string => {
  if (!c.photo) return '';
  const rel = String(c.photo).replace(/^\.?\//, '');
  const offers = PHOTO_WIDTHS_BY_PHOTO[rel];
  if (!offers || !offers.length) return '';
  return offers.map(([w, file]) => `${BASE}interview/${file} ${w}w`).join(', ');
};

/** The same map, addressed by a photograph's own path instead of by a collection: the card, the
    hero and the strip all hold a photograph, not a collection. */
export const photoFileHref = (src?: string | null, width = 0): string => {
  if (!src) return '';
  const rel = String(src).replace(/^\.?\//, '');
  const offers = PHOTO_WIDTHS_BY_PHOTO[rel] || [];
  const hit = width ? offers.find(([w]) => w === width) : offers[offers.length - 1];
  return BASE + 'interview/' + (hit ? hit[1] : rel);
};

export const photoFileSrcSet = (src?: string | null): string => {
  if (!src) return '';
  const rel = String(src).replace(/^\.?\//, '');
  const offers = PHOTO_WIDTHS_BY_PHOTO[rel] || [];
  return offers.length > 1 ? offers.map(([w, file]) => `${BASE}interview/${file} ${w}w`).join(', ') : '';
};

/** The wall tile's own files: 350w and 700w, AVIF with a WebP fallback, written by
    scripts/make-tile-variants.mjs and guarded by scripts/check-tile-variants.mjs.
    The fault this answers: the tile offered the photograph's full-width file as its largest
    candidate - brigham-and-womens-hospital.webp, 1200x1500, 706,416 bytes - for a slot that renders
    348x435 CSS pixels (696x870 device pixels at DPR 2). On a cold visit 12,451,074 of the page's
    14,378,653 bytes were 59 photographs asked for at sizes the slot never drew. */
export const TILE_WIDTHS = [350, 700];
export const TILE_SIZES =
  '(min-width: 1100px) calc((100vw - 100px) / 3), (min-width: 720px) calc((100vw - 50px) / 2), calc(100vw - 42px)';
/* The slot's shape, so the browser reserves the box before the file arrives: 4:5 at the width the
   grid gives a tile on a phone. */
export const TILE_SLOT = { width: 350, height: 438 };
export const photoTileHref = (src?: string | null, width = 350, ext: 'avif' | 'webp' = 'webp'): string => {
  if (!src) return '';
  const rel = String(src).replace(/^\.?\//, '').replace(/\.webp$/i, '');
  return `${BASE}interview/${rel}-t${width}.${ext}`;
};
export const photoTileSrcSet = (src: string | null | undefined, ext: 'avif' | 'webp'): string =>
  src ? TILE_WIDTHS.map((w) => `${photoTileHref(src, w, ext)} ${w}w`).join(', ') : '';

/** A photograph is used only when the widest file that exists can fill the slot. Below this floor
    the page or the tile is type only: a stretched picture reads as a broken one. */
export const PHOTO_FLOOR = 480;

/* Two floors, because the number was doing two jobs. A cover fills a hero several hundred pixels
   wide and a 4:5 tile, so it needs real pixels: 480. A gallery item is drawn in a strip at around
   a hundred and sixty CSS pixels, where a 384-wide source is already more than twice the drawn
   size. Holding gallery items to the cover's floor threw away real photographs of the hospital for
   no visible gain. Nothing below 320 is used anywhere. */
export const GALLERY_FLOOR = 320;

export const photoMaxWidth = (src?: string | null): number => {
  if (!src) return 0;
  const offers = PHOTO_WIDTHS_BY_PHOTO[String(src).replace(/^\.?\//, '')] || [];
  return offers.length ? Math.max(...offers.map(([w]) => w)) : 0;
};

/** A source that is not an image is not a photograph: Cleopatra's is the annual report PDF. */
export const isImageUrl = (url?: string | null): boolean =>
  !!url && /^https?:\/\//i.test(url) && !/\.pdf(?:[?#]|$)/i.test(url);

/** The hospital's own main photograph, and the interiors beside it. The main one is the picture the
    hospital publishes as itself; the rest keep the order the hospital presents them in. A hospital
    whose source is not an image has no photograph at all rather than a borrowed one. */
export const mainPhoto = (c: Collection): PhotoRec | null => {
  const ps = c.photos || [];
  if (!ps.length) return null;
  /* photo_source is the credit, not the image: a .pdf there is a provenance page, not a
     photograph, and gating the cover on it hid Cleopatra's own picture. */
  /* A cover is used only when the record names one, photos/<id>.webp. An absent cover means the
     card is a plate and the gallery stays in the gallery: falling back to the first entry would
     promote an interior to the cover by the side door. */
  return ps.find((p) => p.src === `photos/${c.id}.webp`) || null;
};

export const otherPhotos = (c: Collection): PhotoRec[] => {
  /* Every photograph that is not the cover. A card publishing on its mark has no cover at all, and
     returning nothing in that case silently emptied the strip of the first mark card to go live -
     six photographs in the bank and an empty gallery on the page. An absent cover means the card is
     a plate for its hero, not that its photographs do not exist. */
  const main = mainPhoto(c);
  return (c.photos || []).filter((p) => p !== main);
};

export const hostOf = (url?: string | null): string =>
  url ? url.replace(/^https?:\/\//, '').split('/')[0] : '';


/* ---------------------------------------------------------------- answer keys
 *
 * The model answers used to travel in bank.json: one request returned correct, why and judgment
 * for every question in the bank. They now live in the account database, one row per item, and
 * this asks for the answer of the question the reader is actually looking at. Read mode asks once
 * per question it prints; the test asks for the question it is showing.
 */
const ikeyEndpoint = () => {
  const cfg = (typeof window !== 'undefined' && (window as any).NURSEGULF_AUTH) || {};
  const base = cfg.supabaseUrl || 'https://nqvloooqjaxdhyasmlvr.supabase.co';
  const anon = cfg.supabaseAnonKey || 'sb_publishable_A4FwNJlfVmdBnalGgp3dFg_RgB_J8Ax';
  /* The key is served to an account, not to the public. The practice key has carried the
     signed-in token since the anon grant was revoked; this one did not, so every interview key
     fetch was a 401 for everyone, signed in or out - which is why the interview test could not
     grade and Read mode printed no explanation. The anon key stays in the apikey header because
     that names the project; on its own it no longer gets an answer back. */
  let token = '';
  try {
    const auth = (window as any).NurseGulfAuth;
    const session = auth && typeof auth.getSession === 'function' ? auth.getSession() : null;
    token = (session && session.access_token) || '';
  } catch { token = ''; }
  return { url: String(base).replace(/\/$/, '') + '/rest/v1/rpc/ng_reveal', anon, token };
};

const ikeyLoaded = new Set<string>();
/* The payload, not only the fact that one arrived: itemsOf() rebuilds every item through
   shuffleCollection on each render, so an id marked loaded can be asked for on a fresh object that
   holds nothing. Same fault as the practice key's, same fix - keep it and re-apply it. */
const ikeyCache = new Map<string, any>();
const ikeyPending = new Map<string, Promise<void>>();
const ikeyListeners = new Set<() => void>();

/* One notification per batch of arrivals, not one per key: every card listens, so fifty answers
   landing in a burst were fifty passes over fifty cards and fifty renders. Arrivals within the same
   task queue behind one timer. */
let notifyQueued = false;
function scheduleKeyNotify() {
  if (notifyQueued) return;
  notifyQueued = true;
  setTimeout(() => { notifyQueued = false; ikeyListeners.forEach((fn) => fn()); }, 30);
}

export const interviewKeyOf = (item: any): string => `${item?.__coll || ''}/${item?.id || ''}`;
export function onInterviewKeyReady(fn: () => void) {
  ikeyListeners.add(fn);
  return () => { ikeyListeners.delete(fn); };
}
export const interviewKeyLoaded = (item: any) => ikeyLoaded.has(interviewKeyOf(item));

/* One place that writes a key onto an item, so the cache and the object cannot disagree. */
function applyInterviewKey(item: any, k: any) {
  if (!item || !k || typeof k !== 'object') return;
  if (typeof k.c === 'number') {
    const base = Array.isArray(item.__base) ? item.__base : item.options;
    if (Array.isArray(base) && typeof base[k.c] === 'string') item.correctText = base[k.c];
  }
  if (typeof k.w === 'string') item.why = k.w;
  if (typeof k.j === 'string') item.judgment = k.j;
}

/* Apply a key the cache already holds to the object being rendered, synchronously, at render time.
   itemsOf() rebuilds every item through shuffleCollection on each render, so an item mutated when
   its key arrived is not the item the next render prints: re-rendering on arrival alone left every
   card empty. This is what puts the answer back on the object the reader is actually looking at. */
export function hydrateInterviewKey(item: any): boolean {
  const held = ikeyCache.get(interviewKeyOf(item));
  if (held && item) applyInterviewKey(item, held);
  return !!held;
}

/* One request for a page's keys.
 *
 * ng_reveal takes a single item, so a fifty-question collection opened with fifty POSTs, each
 * preceded by its own OPTIONS preflight: a hundred round trips fired inside one 8ms window,
 * still draining two and a half seconds later, with a two-second main-thread stall on a phone -
 * on a page whose explanations were already in the served HTML. ng_reveal_many takes the whole
 * list and answers once (supabase/migrations/0009_ng_reveal_many.sql).
 *
 * If that function is not deployed yet the first call says so, and this falls back to the
 * single-item path for the rest of the session - once, not once per card. */
let batchUnavailable = false;
/* A refusal is not a transport error. Signed out, ng_reveal answers 401, and falling back to one
   request per item on a refusal is what turned a no into a flood: fifty more calls that can only be
   refused again. The answer is remembered for the session and nothing else is asked. */
let keysDenied = false;

export function ensureInterviewKeys(items: any[]): Promise<void> {
  const want: any[] = [];
  const seen = new Set<string>();
  for (const it of items) {
    if (!it || !it.id) continue;
    const id = interviewKeyOf(it);
    if (ikeyLoaded.has(id) || seen.has(id)) { hydrateInterviewKey(it); continue; }
    if (ikeyPending.has(id)) continue;
    seen.add(id);
    want.push(it);
  }
  if (!want.length) return Promise.resolve();
  /* A card asks for its own key the moment it mounts, which is before this answer arrives. Without a
     pending entry for each id, that per-card call was a second request for a key this call was
     already fetching: a fifty-question collection fired fifty ng_reveal calls alongside the one
     ng_reveal_many, for content the served HTML already carries. Register this promise as each
     item's pending request, so a card's call returns it instead of firing. */
  let batch: Promise<void>;
  const clearPending = () => {
    for (const it of want) {
      const id = interviewKeyOf(it);
      if (ikeyPending.get(id) === batch) ikeyPending.delete(id);
    }
  };
  const eachOf = (list: any[]) => {
    clearPending();
    return Promise.all(list.map((it) => ensureInterviewKey(it))).then(() => undefined);
  };
  const each = () => eachOf(want);
  if (batchUnavailable) return each();
  const api = ikeyEndpoint();
  const url = api.url.replace(/\/ng_reveal$/, '/ng_reveal_many');
  batch = fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: api.anon, Authorization: 'Bearer ' + (api.token || api.anon) },
    body: JSON.stringify({ p_items: want.map(interviewKeyOf) }),
  })
    .then((r) => {
      /* 404 is PostgREST's "no such function": the batch is not deployed on this project yet. */
      if (r.status === 404) { batchUnavailable = true; return null; }
      /* 401 and 403 are the project saying this reader may not have the keys. Asking again per item
         cannot change that answer, so it is recorded and the rest of the session stays quiet. */
      if (r.status === 401 || r.status === 403) { keysDenied = true; return null; }
      return r.ok ? r.json() : null;
    })
    .then((rows: any) => {
      if (keysDenied) return undefined;
      if (!Array.isArray(rows)) return each();
      const byId = new Map<string, any>();
      for (const row of rows) {
        const id = row && (row.item ?? row.id);
        if (id) byId.set(String(id), row);
      }
      const missing: any[] = [];
      for (const it of want) {
        const id = interviewKeyOf(it);
        const row = byId.get(id);
        if (!row) { missing.push(it); continue; }
        const k = { c: typeof row.c === 'number' ? row.c : undefined, w: row.w, j: row.j };
        applyInterviewKey(it, k);
        ikeyCache.set(id, k);
        ikeyLoaded.add(id);
      }
      scheduleKeyNotify();
      /* A row the batch did not answer is asked for on its own, so one refusal cannot blank a card. */
      return missing.length ? eachOf(missing) : undefined;
    })
    /* A rejected fetch is not the batch being absent, but the page still has to get its answers.
       Falling back to one request per item is what a 404 does, and it is the only safe reading of a
       network failure here: fifty small requests are better than a card with nothing behind it.
       Without this the batch's error was swallowed and every card on the page stayed empty. */
    .catch(() => each())
    /* The pending entries exist only for the length of this call: a key that never arrived must be
       askable again by the next render, or one failed batch blanks the page for the session. */
    .then(() => { clearPending(); });
  for (const it of want) {
    const id = interviewKeyOf(it);
    if (!ikeyPending.has(id)) ikeyPending.set(id, batch);
  }
  return batch;
}

export function ensureInterviewKey(item: any): Promise<void> {
  if (keysDenied) return Promise.resolve();
  const id = interviewKeyOf(item);
  if (!item || !item.id || ikeyLoaded.has(id)) {
    const held = ikeyCache.get(id);
    if (held && item) applyInterviewKey(item, held);
    return Promise.resolve();
  }
  const started = ikeyPending.get(id);
  if (started) return started;
  const api = ikeyEndpoint();
  const p = fetch(api.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: api.anon, Authorization: 'Bearer ' + (api.token || api.anon) },
    body: JSON.stringify({ p_item: id }),
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((k) => {
      if (!k || typeof k !== 'object') return;
      applyInterviewKey(item, k);
      ikeyCache.set(id, k);
      ikeyLoaded.add(id);
      scheduleKeyNotify();
    })
    .catch(() => {})
    .then(() => { ikeyPending.delete(id); });
  ikeyPending.set(id, p);
  return p;
}


/* Which side of the account line the reader is on, for the interview test.
 *
 * The answers are not in the served bank: they come back per item from the account database, so a
 * signed-out reader who clicks an option gets nothing marked and, until 14 December, no explanation
 * before the click either - a control that did nothing and said nothing, live for three days. This
 * reads the account layer's own phase rather than guessing, and it answers "unknown" without a
 * browser so the prerendered page never carries a line that depends on who is looking.
 */
export function useAccountPhase(): 'unknown' | 'out' | 'in' {
  const [phase, setPhase] = useState<'unknown' | 'out' | 'in'>('unknown');
  useEffect(() => {
    let alive = true;
    let asked = false;
    const read = () => {
      const a = (window as any).NurseGulfAuth;
      if (!a || typeof a.phase !== 'function') return false;
      const p = a.phase();
      if (alive) setPhase(p === 'in' ? 'in' : p === 'out' ? 'out' : 'unknown');
      return true;
    };
    /* The account layer arms itself lazily: on a page where nothing has asked for it, the script is
       in the document and window.NurseGulfAuth is still undefined. Reading the phase once on mount
       therefore answered "unknown" for every signed-out reader, which is how the first version of
       this fix rendered nothing. So ask for the layer, and keep asking while it has not appeared. */
    const kick = () => {
      if (read() || asked) return;
      const load = (window as any).__ngLoadAuth;
      if (typeof load !== 'function') return;
      asked = true;
      try { load().then(() => { asked = false; read(); }).catch(() => { asked = false; }); } catch { asked = false; }
    };
    kick();
    const t = setInterval(kick, 700);
    return () => { alive = false; clearInterval(t); };
  }, []);
  return phase;
}
