/**
 * The one module that owns saved progress.
 *
 * Everything the app knows about a candidate - answers, mock results, the mistakes collection -
 * is read and written here and nowhere else. Today that store is this browser's localStorage, so
 * a number on the analytics screen is true for this device and no other.
 *
 * When per-user sync lands, this file gains a second implementation of ProgressSource and
 * `progressSource` points at it. No screen changes: they read through the interface.
 */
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

export type AnswerRecord = { ok: boolean; at: number };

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
