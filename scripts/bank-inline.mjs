/**
 * The bank summary that travels inside the page.
 *
 * scripts/prerender.mjs copies the bank manifest into every served page as JSON, so the landing
 * paints its counts on the first frame instead of waiting for a fetch. It copied the whole manifest,
 * which is 78,817 bytes, and 57,424 of those bytes are `topics`: the per-section topic lists.
 *
 * Nothing reads them at that moment. The tag is parsed by readInlineSummary() (src/bank.ts:185),
 * which keeps the keys below, and no component reads `bank.topics` - the picker, the counts and the
 * section lists all come from `counts`, `types`, `totals`, `summary`, `standalone` and
 * `casesByTrack`. A screen that does need topics gets them from the full manifest it fetches when a
 * session starts, which is the same file this is a copy of.
 *
 * So the tag carries the keys something reads, and nothing else. The list is explicit rather than a
 * delete-list, because a field added to the manifest later should not silently arrive in 49 pages.
 *
 * scripts/bank-inline-test.mjs holds this to the manifest on disk, so the saving and the key set are
 * measured rather than asserted in prose.
 */
export const INLINE_KEYS = ['counts', 'types', 'totals', 'standalone', 'casesByTrack', 'summary'];

export function inlineSummary(manifest) {
  const out = {};
  for (const k of INLINE_KEYS) if (manifest && manifest[k] !== undefined) out[k] = manifest[k];
  return out;
}

export function inlineSummaryTag(manifest) {
  const json = JSON.stringify(inlineSummary(manifest)).replace(/</g, '\\u003c');
  return `<script type="application/json" id="ng-bank-summary">${json}</script>`;
}
