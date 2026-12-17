/**
 * The bank summary that travels inside the page.
 *
 * scripts/prerender.mjs copies the bank manifest into every served page as JSON, so the landing
 * paints its counts on the first frame instead of waiting for a fetch. It copied the whole manifest,
 * which is 78,817 bytes, and 57,424 of those bytes are `topics`: the per-section topic lists.
 *
 * Nothing reads them at that moment. The tag is parsed by readInlineSummary() (src/bank.ts:185),
 * which keeps the keys below. The picker, the counts and the section lists all come from `counts`,
 * `types`, `totals`, `summary`, `standalone`, `casesByTrack` and `collections`.
 *
 * `topics` is the one key a screen does read - the section facts line in App.tsx reads
 * bank.topics[track][section] - and it stays out of the tag for size: 57 KB against a 4 KB ceiling,
 * which is the whole saving this module exists for. The consequence is that the Recap route, which
 * never loads a batch file, has no topic list; a route that needs it should ask for the manifest
 * with { fresh: true } rather than this tag growing.
 *
 * `collections` was missing until 17 December and that was not a size decision: the five focused
 * practice sets on Study read "0 items" for every visitor, because this tag is the only manifest the
 * screen has and the field was not on the list. It costs 99 bytes.
 *
 * So the tag carries the keys something reads, and nothing else. The list is explicit rather than a
 * delete-list, because a field added to the manifest later should not silently arrive in 49 pages.
 *
 * scripts/bank-inline-test.mjs holds this to the manifest on disk, so the saving and the key set are
 * measured rather than asserted in prose.
 */
export const INLINE_KEYS = ['counts', 'types', 'totals', 'standalone', 'casesByTrack', 'collections', 'summary'];

export function inlineSummary(manifest) {
  const out = {};
  for (const k of INLINE_KEYS) if (manifest && manifest[k] !== undefined) out[k] = manifest[k];
  return out;
}

/* A ceiling, because the saving this module made is invisible and one field can undo it. The tag is
   896 bytes today. It was 78,817 before the key list, and the difference is the whole point of the
   module: every one of the 49 pages carried that JSON. A field that grows with the bank - a per
   section list, a per group index - would put it back without anyone noticing, because the page still
   works and no check counts bytes. 4,096 leaves room for the counts to grow tenfold and still fails
   long before the old size.
   scripts/bank-inline-test.mjs measures the real manifest against this ceiling and inflates the
   keys to prove the ceiling fires. */
export const INLINE_TAG_CEILING = 4096;

export function inlineSummaryTag(manifest) {
  const json = JSON.stringify(inlineSummary(manifest)).replace(/</g, '\\u003c');
  const tag = `<script type="application/json" id="ng-bank-summary">${json}</script>`;
  if (tag.length > INLINE_TAG_CEILING) {
    const sizes = INLINE_KEYS.map((k) => [k, JSON.stringify((manifest || {})[k] ?? null).length])
      .filter(([, n]) => n > 40)
      .sort((a, b) => b[1] - a[1]);
    throw new Error(
      'bank-inline: the inline summary is ' + tag.length + ' bytes, over the ' + INLINE_TAG_CEILING +
        '-byte ceiling, and it is copied into every served page.\n' +
        '  keys by size: ' + sizes.map(([k, n]) => k + ' ' + n + 'B').join(', ') + '\n' +
        '  Either the key that grew does not belong in every page (drop it from INLINE_KEYS, and the\n' +
        '  screens that need it fetch the full manifest), or it does and the ceiling moves with a\n' +
        '  measurement in this file saying why.'
    );
  }
  return tag;
}
