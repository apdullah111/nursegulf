import { useEffect, useState } from 'react';
import { linkHealthLine, parseLinkHealth } from './linkhealth';
import type { HealthLine, LinkHealth, Noun } from './linkhealth';

/* Read once per page load, shared by every list that asks. A failed fetch leaves the line off the
   page rather than showing a zero: no report is not the same fact as no checks. */
let cache: LinkHealth | null = null;
let inflight: Promise<LinkHealth | null> | null = null;

export function loadLinkHealth(): Promise<LinkHealth | null> {
  if (cache) return Promise.resolve(cache);
  if (inflight) return inflight;
  const base = (import.meta as any).env?.BASE_URL || '/';
  const url = `${base}linkhealth/report.json`.replace(/\/{2,}/g, '/');
  inflight = fetch(url, { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => { cache = parseLinkHealth(j); return cache; })
    .catch(() => null)
    .finally(() => { inflight = null; });
  return inflight;
}

/**
 * The link-check line that sits in a feed's meta row. When the feed itself carries the counts
 * (`health`), those are used and no report is fetched: the feed's numbers are written from the
 * same field the badges read, so they cannot disagree with the cards below them.
 */
export function LinkCheck({ feed, one, many, health }: { feed: string; one: string; many: string; health?: LinkHealth | null }) {
  const [line, setLine] = useState<HealthLine | null>(() => (health ? linkHealthLine(health, feed, { one, many } as Noun) : null));
  useEffect(() => {
    if (health) { setLine(linkHealthLine(health, feed, { one, many } as Noun)); return; }
    let live = true;
    loadLinkHealth().then((h) => { if (live) setLine(linkHealthLine(h, feed, { one, many } as Noun)); });
    return () => { live = false; };
  }, [feed, one, many, health]);
  if (!line) return null;
  return (
    <>
      <span className="tag">{line.tag}</span>
      <span>{line.text}</span>
    </>
  );
}
