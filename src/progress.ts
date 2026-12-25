/**
 * The one module that owns saved progress.
 *
 * Everything the app knows about a candidate - answers, mock results, the mistakes collection -
 * is read and written here and nowhere else.
 *
 * Who owns the copy on screen:
 *
 * - signed in, the account owns it. The account layer (public/auth/ng-auth.js) reads the account's
 *   row at boot and at sign-in, merges it with what this browser already holds, writes the result
 *   to localStorage and announces it (`ng:store-external`), and the screens re-read. From then on
 *   every answer is pushed back to the account. The store here is the account's copy on this
 *   device, not a separate record that happens to sit next to it.
 * - signed out, this device owns it, and it is the only copy: nothing is sent anywhere.
 *
 * A screen must never draw one of those and label it as the other. `progressSource.label` is the
 * device wording; the analytics screen takes the signed-in wording from the account layer.
 */
import type { Answer } from './bank';
import type { TrackId } from './taxonomy';

export type Mistake = {
  track: TrackId;
  /** how many times it has been answered wrong or left blank */
  wrong: number;
  /** distinct calendar days it has been answered correctly since the last miss */
  days: string[];
  lastCorrectAt: number;
  lastWrongAt: number;
  firstAt: number;
};

export type AnswerRecord = {
  ok: boolean;
  at: number;
  /* The option(s) the person actually chose. Saved so an item they have already answered opens on
     its graded state - their choice marked, right or wrong, with the explanation - instead of a
     blank card that reads as the answer never having been kept. Older records have no pick: they
     still count in the analytics, and the item opens ungraded rather than pretending. */
  pick?: Answer;
};

export type MockRecord = {
  at: number;
  score: number;
  total: number;
  secs: number;
  label: string;
  track: TrackId;
};

export type Store = {
  track: TrackId;
  answers: Record<string, AnswerRecord>;
  mocks: MockRecord[];
  last?: { track: TrackId; section: string };
  /** the mistakes collection, keyed by item id, across every attempt */
  mistakes: Record<string, Mistake>;
};

/** What a screen gets to look at: the store flattened into the lists analytics needs. */
export type ProgressSnapshot = {
  track: TrackId;
  answers: { itemId: string; ok: boolean; at: number }[];
  mocks: MockRecord[];
  mistakes: Record<string, Mistake>;
};

export const STORE_KEY = 'ng.store.v2';
export const PROGRESS_EVENT = 'ng:progress';

export const emptyStore: Store = { track: 'gulf', answers: {}, mocks: [], mistakes: {} };

export function readStore(): Store {
  try {
    return { ...emptyStore, ...JSON.parse(localStorage.getItem(STORE_KEY) || '{}') };
  } catch {
    return emptyStore;
  }
}

export function writeStore(s: Store) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(s));
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(PROGRESS_EVENT));
  } catch {
    /* storage blocked: the session still works, it just forgets */
  }
}

export function snapshotOf(s: Store): ProgressSnapshot {
  return {
    track: s.track,
    answers: Object.entries(s.answers || {}).map(([itemId, a]) => ({ itemId, ok: !!a.ok, at: a.at || 0 })),
    mocks: s.mocks || [],
    mistakes: s.mistakes || {},
  };
}

/**
 * The seam. `read` returns one track's snapshot; `subscribe` fires when the store changes under
 * the screen. A future account source implements the same two methods, plus `label`, which is
 * what the analytics screen prints next to its numbers ("On this device").
 */
export interface ProgressSource {
  readonly id: 'device' | 'account';
  readonly label: string;
  read(track: TrackId): ProgressSnapshot;
  subscribe(fn: (snap: ProgressSnapshot) => void): () => void;
}

export const deviceProgressSource: ProgressSource = {
  id: 'device',
  label: 'On this device',
  read(track) {
    return { ...snapshotOf(readStore()), track };
  },
  subscribe(fn) {
    if (typeof window === 'undefined') return () => {};
    const fire = () => fn(deviceProgressSource.read(readStore().track));
    const onStorage = (e: StorageEvent) => { if (e.key === STORE_KEY) fire(); };
    window.addEventListener(PROGRESS_EVENT, fire);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(PROGRESS_EVENT, fire);
      window.removeEventListener('storage', onStorage);
    };
  },
};

/** Swap this line for the account source when per-user sync ships. Nothing else moves. */
export const progressSource: ProgressSource = deviceProgressSource;
