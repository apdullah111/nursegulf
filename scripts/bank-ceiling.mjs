/**
 * The size ceilings on the bank's shipped payload, and the rule for what happens when one trips.
 *
 * Why a ceiling rather than a rewrite: the bank is bundled into one chunk per (track, section), so a
 * session in one section fetches that section's chunk and nothing else. That is the right design and
 * it stays. What changes with the bank is the size of one chunk: 649 items cost 88,733 bytes gzipped
 * on 8 December, which is about 137 bytes per item, so a section at ten times its size is roughly
 * 889 KB before the first question can render. A ceiling turns that from something a visitor feels
 * into something the build refuses.
 *
 * 150 KB is about 1,100 items in a section at that rate. gulf|adult is at 649 and has room; it trips
 * at roughly twice its current size, which is the point at which the section should stop being
 * bundled and start being fetched by batch through index.json. Per section, so the small ones never
 * change: the old 101-file design failed because it fetched one file per item with no index, and
 * fetching by batch through an index is the same idea with both of those mistakes removed.
 *
 * index.json has its own ceiling because it grows with the bank and it loads before anything can be
 * picked: 17,424 bytes gzipped for 3,405 items, about 5.1 bytes per item, so 150 KB is roughly 29,000
 * items. It is the one file whose growth is on the critical path for every visitor.
 */
export const GROUP_CEILING = 150 * 1024;
export const INDEX_CEILING = 150 * 1024;

/** Groups whose exam or review payload is over the ceiling. `groups` is [{ key, exam, review }]. */
export function overCeiling(groups, ceiling = GROUP_CEILING) {
  return (groups || []).filter((g) => g.exam > ceiling || g.review > ceiling);
}

/** The message a build prints when a section has outgrown bundling. */
export function ceilingMessage(bad, ceiling = GROUP_CEILING) {
  const lines = bad.map((g) => {
    const which = g.exam > ceiling && g.review > ceiling ? 'exam and review' : g.exam > ceiling ? 'exam' : 'review';
    return `    ${g.key}: ${which} ${Math.max(g.exam, g.review)} bytes gzipped (${g.exam} exam, ${g.review} review)`;
  });
  return (
    `bank-bundle: FAILED - ${bad.length} section group(s) are over the ${ceiling}-byte ceiling:\n` +
    lines.join('\n') +
    `\n  A session in one of those sections would fetch that much before the first question renders.\n` +
    `  That section stops being bundled and is fetched by batch through index.json, per section, so\n` +
    `  the small ones never change. The rule and the numbers are in scripts/bank-ceiling.mjs.\n` +
    `  Do not raise the ceiling to get a build through: raising it is how the section gets to a\n` +
    `  megabyte with nobody noticing.`
  );
}

/** The same question for index.json, which every visitor loads before anything can be picked. */
export function indexOverCeiling(bytes, ceiling = INDEX_CEILING) {
  return bytes > ceiling;
}
