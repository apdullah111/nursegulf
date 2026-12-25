/**
 * Which value the /documents/ page may print as "last sweep".
 *
 * One rule, in one place, because the page has two readers: scripts/documents-bundle.mjs bakes the
 * served HTML and src/documents.ts re-reads the manifest after hydration. When those two disagreed
 * on 15 December the page printed one stamp in its HTML and another once JavaScript ran, and the
 * reason was that each had its own copy of this rule.
 *
 * The page's own sentence promises "the newest completed sweep to the minute", so the only value it
 * may print is the one the collector recorded as the finish of a run, and only when the manifest
 * names the producer of that value in the shared vocabulary (src/probe-sources.json). A manifest
 * that says nothing about where its date came from gets nothing printed: the page then carries no
 * sweep sentence at all, which is true, rather than a date nobody can account for.
 *
 * There is deliberately no fallback here. Until 15 December this script fell back to the newest
 * `last_probe` in documents/state.json, a field written by the mirror stage that records when a file
 * was last FETCHED, not probed. With 65 of 67 rows last mirrored on 8 December, the only reason the
 * page did not print a six-day-old mirror date was that one unmirrored row was retried that morning;
 * it printed that retry's timestamp, 12:06:26, under a sentence promising the newest completed sweep.
 * A fallback that can invent a sweep is worse than no stamp.
 */

/** @param manifest parsed documents/manifest.json
 *  @param accepted  the names from src/probe-sources.json
 *  @returns {{probeAt: string, note: string}} probeAt is '' when the page must print no sweep. */
export function stampFrom(manifest, accepted) {
  const raw = manifest && typeof manifest === 'object' ? manifest : {};
  const at = typeof raw.probe_at === 'string' ? raw.probe_at : '';
  const source = typeof raw.probe_source === 'string' ? raw.probe_source : '';
  if (!at) return { probeAt: '', note: 'the manifest carries no probe_at, so the page prints no sweep' };
  if (!Array.isArray(accepted) || !accepted.includes(source)) {
    return {
      probeAt: '',
      note: `manifest probe_at ${at} carries no producer this page accepts `
        + `(probe_source ${source || 'absent'}), so the page prints no sweep`,
    };
  }
  return { probeAt: at, note: `manifest probe_at, probe_source ${source}` };
}
