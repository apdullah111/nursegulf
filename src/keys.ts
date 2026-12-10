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
import { Item, ensureKey, onKeyReady } from './bank';

/** Loads the keys for the items on screen and re-renders when they arrive.
 *
 *  Returns how many keys have arrived. A screen that derives a verdict from the key has to depend
 *  on that number: the re-render alone is not enough, because a memo over the items and the answers
 *  keeps the verdict it computed before the key landed - which is how a review showed a filled-in
 *  correct answer beside "This one was wrong". */
export function useItemKeys(items: (Item | null | undefined)[]): number {
  const [arrived, bump] = useReducer((n: number) => n + 1, 0);
  const ids = items.filter(Boolean).map((i) => (i as Item).id).join('|');
  useEffect(() => onKeyReady(() => bump()), []);
  useEffect(() => {
    items.forEach((it) => { if (it) ensureKey(it); });
    /* ids is the dependency: the same items re-rendered must not refetch */
  }, [ids]);
  return arrived;
}
