/** Recovering a tab that outlived the build it loaded.
 *
 *  The site publishes several times a day, and every publish renames every chunk. A tab left open
 *  from the previous build still holds that build's entry chunk, so the next route it opens asks the
 *  server for a file that no longer exists and the route boundary shows "This page could not load".
 *  One reload fixes it, which is why nobody could ever reproduce it when they looked: the reader had
 *  already reloaded by the time anyone asked.
 *
 *  So the failure that a reload fixes is repaired here without asking the reader, and nothing else
 *  is. Three things must not be confused:
 *
 *    a chunk this build expects and the server no longer has   -> reload once, silently
 *    a render that threw, or a data file that is missing       -> the card, no reload
 *    a chunk still missing after the one retry                 -> the card, no second reload
 *
 *  The retry is bounded by a marker in sessionStorage that carries the time and the path. It
 *  survives the reload, so the second attempt is refused and the card appears. It expires after a
 *  minute rather than being cleared on success, because clearing it on success re-arms the loop: the
 *  shell mounts long before a route's chunk is asked for, so a chunk that is still missing would
 *  reload, mount, fail, reload, and never settle. A minute bounds the retries to one per path per
 *  minute and lets a tab heal by itself once the host catches up.
 */
/** A bank group is not a route chunk. When one fails the practice screen can say which section did
 *  not arrive and retry that module; reloading the tab would re-fetch the same group over the same
 *  bad link, which is the loop this rule exists to avoid. So a bank group failure is left to the
 *  route, and only everything else takes the reload-once path. */
export const BANK_GROUP = /(?:exam|review)-group-\d+[-.]/;

const KEY = 'ng.chunk-reload-at';
const RETRY_WINDOW_MS = 60_000;

/* The shapes a failed chunk download arrives in. Vite rejects a dynamic import with the browser's
 * own message, which differs per engine; webpack-style ChunkLoadError is kept because an older tab
 * can be running one. A JSON fetch that fails never matches any of these, which is the point. */
const CHUNK_FAILURE = [
  /failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /dynamically imported module/i,
  /importing a module script failed/i,
  /failed to load module script/i,
  /loading chunk \S+ failed/i,
  /chunkloaderror/i,
  /unable to preload css/i,
];

export function isChunkFailure(error: unknown): boolean {
  const e: any = error || {};
  const parts = [e.name, e.message, e.error && e.error.message, e.reason && e.reason.message, String(e)]
    .filter((p) => typeof p === 'string' && p);
  return CHUNK_FAILURE.some((re) => re.test(parts.join(' ')));
}

/** True while this page is on its way out to a reload, so the card is not painted first. */
let reloading = false;
export const isReloading = () => reloading;

type Marker = { at: number; path: string };

function readMarker(): Marker | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const m = JSON.parse(raw);
    return m && typeof m.at === 'number' && typeof m.path === 'string' ? m : null;
  } catch {
    return null;
  }
}

/** The marker, for a proof or a bug report. Never shown to a reader. */
export const reloadMarker = (): Marker | null => readMarker();

/**
 * Reload once for a chunk this build expects and the server no longer serves.
 * Returns true when the page is reloading, false when the retry was already spent.
 */
export function reloadForMissingChunk(): boolean {
  const path = typeof location !== 'undefined' ? location.pathname : '';
  const now = Date.now();
  const last = readMarker();
  if (last && last.path === path && now - last.at < RETRY_WINDOW_MS) return false;
  reloading = true;
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ at: now, path }));
  } catch {
    /* A browser that refuses sessionStorage still gets one reload: without the marker we cannot
       prove it is not a loop, so the marker failing means we do not retry at all. */
    reloading = false;
    return false;
  }
  location.reload();
  return true;
}

/** Catch the failures that never reach a React boundary: a dynamic import started from an event
 *  handler, or a module preload the browser aborted. Installed once from the app entry. */
export function installChunkRecovery(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('unhandledrejection', (event) => {
    if (isChunkFailure((event as PromiseRejectionEvent).reason)) reloadForMissingChunk();
  });
  window.addEventListener('error', (event) => {
    if (isChunkFailure((event as ErrorEvent).error || (event as ErrorEvent).message)) reloadForMissingChunk();
  });
}
