import { useEffect, useState } from 'react';

/* What a person may open, decided in one place.

   The account layer reads ng_my_access once per session and exposes the answer as
   window.NurseGulfAuth.getAccess(). This module turns that answer into the one question the
   screens ask: can this person open this surface?

   Two rules, both deliberate:

   1. The free-forever list is written out here, once. The risk in a gate is not that it is too
      closed; it is that a gate written later quietly locks something promised to stay free. So
      anything named in FREE_FOREVER is open to everybody, always, and scripts/explore-test.mjs
      walks that list so the day somebody gates one of them the build fails instead of the promise.

   2. A surface not on the list needs an account. A new page that forgets to say what it is fails
      closed, which is the safe direction: it asks for a sign-in rather than opening to nobody.

   Explore mode is not a wall. The content is visible and the action is what closes: a visitor sees
   the report exists, what it holds and what it costs, and the way to open it is the trial or a
   term. Nothing is blurred, hidden or counted down. */

export type AccessState = 'out' | 'visitor' | 'entitled' | 'unknown';

/** Everything a signed-out visitor may use, in full, forever. */
export const FREE_FOREVER = [
  'bank',
  'practice',
  'books',
  'documents',
  'jobs',
  'scholarships',
  'courses',
  'events',
  'hospitals',
  'interview',
  'pathways'
] as const;

export type Surface = (typeof FREE_FOREVER)[number] | 'gulf-ready' | 'gulf-ready-report' | 'explore';

/** The route each surface is, so the test can check a free name still points at a real page and a
    gate added later cannot quietly catch one of them. Several routes can share one surface: the
    practice loop is the bank, the mock exam and the case screens together. */
export const SURFACE_ROUTES: Record<string, string[]> = {
  bank: ['practice', 'learn', 'drugs'],
  practice: ['practice', 'mock', 'sim', 'cases'],
  books: ['books'],
  documents: ['documents', 'forms', 'cv'],
  jobs: ['jobs'],
  scholarships: ['scholarships'],
  courses: ['courses'],
  events: ['events'],
  hospitals: ['egypt', 'india', 'snle', 'nclex'],
  interview: ['interview'],
  pathways: ['pathways']
};

function api(): any {
  return typeof window === 'undefined' ? null : (window as any).NurseGulfAuth;
}

/** The account's access state, read through the account layer. Never throws. */
export function accessState(): AccessState {
  const a = api();
  if (!a || typeof a.getAccess !== 'function') return 'out';
  const v = a.getAccess() || {};
  if (v.state === 'entitled') return 'entitled';
  if (v.state === 'visitor') return 'visitor';
  if (v.state === 'unknown') return 'unknown';
  return 'out';
}

/** True when this surface is open to this state. The only decision the screens make.

    Nothing on this site is sold any more (owner's decision, 10 December 2026): there is no price,
    no term, no trial and no subscription. The one thing that opens the surfaces that used to sit
    behind a payment is an account. So a signed-in person opens everything, and a signed-out
    visitor gets the free-forever pages and is asked for an account on the rest. */
export function can(surface: Surface | string, state: AccessState = accessState()): boolean {
  if ((FREE_FOREVER as readonly string[]).includes(surface)) return true;
  return state === 'entitled' || state === 'visitor';
}

/** The state, kept current: the account layer announces it, and a slow bundle is caught by the tick. */
export function useAccessState(): AccessState {
  const [state, setState] = useState<AccessState>(accessState);
  useEffect(() => {
    const read = () => setState((prev) => {
      const next = accessState();
      return next === prev ? prev : next;
    });
    read();
    const onAccess = () => read();
    window.addEventListener('nursegulf:access', onAccess);
    const t = setInterval(read, 1000);
    return () => { window.removeEventListener('nursegulf:access', onAccess); clearInterval(t); };
  }, []);
  return state;
}

/** True when the person may open this surface right now. */
export function useCan(surface: Surface | string): boolean {
  return can(surface, useAccessState());
}
