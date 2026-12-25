/**
 * The courses a person has finished, kept on this device only.
 *
 * Deliberately not a field on the practice bank's store (src/progress.ts). That store is rebuilt
 * to a fixed shape by the account layer on sign-in - mergeStore in public/auth/ng-auth.js keeps
 * track, answers, mocks, mistakes and last, and drops every other key - so a field added there
 * would be silently thrown away the first time somebody signed in. A record that disappears when
 * a person signs in is worse than no record.
 *
 * Nothing here is sent anywhere. A course is finished at the provider, not here: this keeps the
 * date and the words needed for a CV line, and says on the page that it is the person's own note
 * rather than a certificate the site holds.
 */

export type CourseDone = {
  /** when the reader marked it finished */
  at: number;
  title: string;
  provider: string;
  /** the body named by the feed at the moment it was marked, empty when the feed named none */
  issuer: string;
};

const KEY = 'ng.courses.v1';
export const COURSES_EVENT = 'ng:courses';

export function readDone(): Record<string, CourseDone> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function write(all: Record<string, CourseDone>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(COURSES_EVENT));
  } catch {
    /* storage blocked: the page still works, it just forgets */
  }
}

export function markDone(id: string, row: { title: string; provider: string; issuer: string }): Record<string, CourseDone> {
  const all = readDone();
  all[id] = { at: Date.now(), title: row.title, provider: row.provider, issuer: row.issuer };
  write(all);
  return all;
}

export function unmarkDone(id: string): Record<string, CourseDone> {
  const all = readDone();
  delete all[id];
  write(all);
  return all;
}

/** "1 Dec 2026" - the date a reader would write on a CV, not a timestamp */
export function doneDay(at: number): string {
  try {
    return new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return '';
  }
}

/**
 * The line a person can paste into a CV. It says what the provider said and nothing more: no
 * contact hours unless the feed's certificate text carries them, and no accreditation word the
 * feed did not earn.
 */
const head = (v: string) => v.toLowerCase().split(/[\s,(]+/).filter(Boolean).slice(0, 2).join(' ');

export function cvLine(entry: CourseDone): string {
  const tail = [entry.provider];
  /* "Medscape Education (Nursing)" and "Medscape Education (jointly accredited ...)" are one
     organisation written twice; a CV line that names it twice reads as padding. */
  if (entry.issuer && head(entry.issuer) !== head(entry.provider)) tail.push(entry.issuer);
  const day = doneDay(entry.at);
  return `${entry.title} — ${tail.join(', ')}${day ? ` · completed ${day}` : ''}`;
}
