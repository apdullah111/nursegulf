/* Answer keys, fetched one item at a time.
 *
 * The key used to travel inside the app bundle, so one request for a section's module handed over
 * every correct answer and every rationale in it. It now lives in the account database, one row per
 * item, reachable only through a function that answers for the item it is asked about. A screen
 * asks for the key of the question it is showing, which is one request per question: a scraper has
 * to walk the bank item by item instead of downloading it in a single file.
 *
 * Nothing else changes: the item object is filled in place, so every screen that already read
 * correctIndices, the explanations or the matrix rows keeps working unchanged.
 */
import { useEffect, useReducer } from 'react';
import { Item, ensureKey, keyMissing, onAuthArrived, onKeyReady } from './bank';

/** Loads the keys for the items on screen and re-renders when they arrive.
 *
 *  Returns how many keys have arrived. A screen that derives a verdict from the key has to depend
 *  on that number: the re-render alone is not enough, because a memo over the items and the answers
 *  keeps the verdict it computed before the key landed - which is how a review showed a filled-in
 *  correct answer beside "This one was wrong". */
export function useItemKeys(items: (Item | null | undefined)[]): number {
  const [arrived, bump] = useReducer((n: number) => n + 1, 0);
  /* The dependency is the id AND whether that item currently holds its key. The id alone was not
     enough: the bank is replaced wholesale a few seconds after the first pass lands (App.tsx swaps in
     a freshly parsed Bank), which builds new item objects with the same ids and no keys. The effect
     did not re-run, so ensureKey was never asked again, so the payload bank.ts keeps in keyCache was
     never re-applied - and a results screen that had just read 6 of 20 flipped to "No question in
     this attempt could be marked" six seconds later, with all twenty keys still in memory.
     It has to change in both directions: a key arriving must re-run it too, or a swap that happens
     after the keys land leaves the effect stale the other way round. Do not simplify this back to
     the id list. */
  const [authEpoch, bumpAuth] = useReducer((n: number) => n + 1, 0);
  const ids = items
    .filter(Boolean)
    .map((i) => (i as Item).id + (keyMissing(i as Item) ? '·0' : '·1'))
    .join('|') + '·' + authEpoch;
  useEffect(() => onKeyReady(() => bump()), []);
  /* A session that arrives after the wait expired. It is in the dependency for the same reason the
     flags are: the objects on screen have not changed, so nothing else would make the effect run
     again and re-ask them. onAuthArrived fires at most once per page, so this is one round. */
  useEffect(() => onAuthArrived(() => bumpAuth()), []);
  useEffect(() => {
    items.forEach((it) => { if (it) ensureKey(it); });
    /* ids is the dependency: the same items re-rendered must not refetch */
  }, [ids]);
  return arrived;
}
