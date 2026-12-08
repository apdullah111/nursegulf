/**
 * What the link checker has actually checked.
 *
 * linkhealth/report.json is written by the sweep that probes each posting's apply link. Until now
 * the site published that file and showed none of it, so a visitor had no way to know that a card's
 * link had ever been tested - and on this feed most of them have not: 155 of 5,510 at the time of
 * writing.
 *
 * The rule for the words below: say what was checked, say plainly what was not, and never let a
 * missing check read as a passing one. "Not yet checked" is a fact about the site, and a site that
 * admits it is worth more than one that looks complete.
 *
 * The sentences are pure functions so they can be tested without a browser or a build; the fetch
 * lives in LinkCheck.tsx and is allowed to fail quietly, because a missing report must never stop a
 * page from rendering.
 */

export type LinkHealth = {
  checked: number;
  unchecked: number;
  records: number;
  alive: number;
  dead: number;
  finishedAt: string;
  feeds: string[];
};

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function parseLinkHealth(raw: unknown): LinkHealth | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const records = num(r.records_in_feeds);
  if (!records) return null; // a report that knows nothing about the feed is not a report
  return {
    checked: num(r.checked),
    unchecked: num(r.unchecked),
    records,
    alive: num(r.alive),
    dead: num(r.dead),
    finishedAt: typeof r.finished_at === 'string' ? r.finished_at : '',
    feeds: Array.isArray(r.feeds) ? r.feeds.filter((f): f is string => typeof f === 'string') : [],
  };
}

/**
 * The feed writes its own checked/unchecked counts into jobs/manifest.json (and index.json), from
 * the same field the card badge reads. That is the number the page should show: the sweep's own
 * report lags the feed, and a line that understates a well-read feed is a wrong number.
 */
export function parseFeedCheck(raw: unknown): LinkHealth | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const total = num(r.total);
  if (!total) return null;
  return {
    checked: num(r.checked),
    unchecked: num(r.unchecked),
    records: total,
    alive: 0,
    dead: 0,
    finishedAt: typeof r.checked_through === 'string' ? r.checked_through : '',
    feeds: ['jobs'],
  };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "8 December 2026", or '' if the date is not a date. */
export function whenChecked(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(+d)) return '';
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export type Noun = { one: string; many: string };

export type HealthLine = { tag: string; text: string };

/**
 * The line that goes above the list.
 *
 *   null                     nothing to say (no report, or it failed to load)
 *   tag "Links checked 8 December 2026" + text "155 of 5,510 postings have had their link checked;
 *                                             5,354 not yet checked."
 *
 * A feed the sweep does not cover says so instead of borrowing another feed's numbers.
 */
export function linkHealthLine(h: LinkHealth | null, feed: string, noun: Noun): HealthLine | null {
  if (!h) return null;
  const plural = (n: number) => (n === 1 ? noun.one : noun.many);
  if (!h.feeds.includes(feed)) {
    return {
      tag: 'Links not checked yet',
      text: `The link checker does not cover ${feed} yet, so none of these ${noun.many} has had its apply link tested.`,
    };
  }
  const when = whenChecked(h.finishedAt);
  const tag = when ? `Links checked ${when}` : 'Links checked';
  const total = h.records.toLocaleString('en-GB');
  if (h.checked === 0) {
    return { tag, text: `None of the ${total} ${noun.many} has had its link checked yet.` };
  }
  if (h.unchecked === 0) {
    return { tag, text: `All ${total} ${noun.many} have had their link checked.` };
  }
  return {
    tag,
    text: `${h.checked.toLocaleString('en-GB')} of ${total} ${noun.many} have had their link checked; the other ${h.unchecked.toLocaleString('en-GB')} ${h.unchecked === 1 ? 'has' : 'have'} not been checked yet.`,
  };
}

/** What a card says about its own link. Never blank: an unchecked link is a fact, not a gap. */
export function cardCheckLabel(lastChecked: string, checkedAgo: (iso: string) => string): string {
  if (!lastChecked) return 'Not yet checked';
  const ago = checkedAgo(lastChecked);
  return ago ? `Checked ${ago}` : 'Not yet checked';
}
