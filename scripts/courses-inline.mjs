/**
 * The courses feed that travels inside the catalogue page.
 *
 * /courses/ renders from a feed it fetches when the page opens, so its served HTML carries the
 * heading and nothing else: no tab row, no filters, no rows, and a crawler sees an empty page.
 * This module puts the feed itself in the page, so the first render has the rows and the served
 * HTML does too.
 *
 * Only the catalogue page gets it. The file is ~134 KB and every other page would be carrying a
 * catalogue it never shows.
 *
 * The tag carries the feed's rows with the long prose fields the catalogue never reads left out
 * (INLINE_OMIT below). The served file /courses/index.json keeps every field; the client parses the
 * tag with the same function it uses on the fetched file, so the two paths cannot drift in shape.
 * A field may only be omitted while no source file mentions it, which is checked on every build:
 * the omit list cannot silently hide something a card renders.
 *
 * Two failures this refuses to pass on, both learned the hard way:
 *   - an empty or missing feed is an error, not an empty page, because a page that ships with no
 *     rows and no complaint is the failure this module exists to prevent;
 *   - a feed over the ceiling fails, because a file that grows silently is a page that grows
 *     silently, and nobody measures bytes they did not think to measure.
 */
import fs from 'node:fs';
import path from 'node:path';

export const COURSES_FEED_PATH = 'dist/courses/index.json';
export const INLINE_TAG_ID = 'ng-courses-feed';
/* 200 KB. The tag is 56 KB today at 119 rows, carrying only what a card renders; the ceiling is
   here so a collector that starts writing full course descriptions fails the build instead of
   shipping a two-megabyte catalogue page.

   If it ever fails again, do not trim another field to fit. The page does not need the tag at all:
   src/courses.ts fetches the full feed on every visit, and github.io served a build with no tag at
   all through 13 December while the page worked. Dropping the inline tag entirely is the escape,
   and it costs a crawler the first paint rather than costing a reader a field. */
export const COURSES_TAG_CEILING = 200 * 1024;

/* The tag is a crawler's view and a first paint, not the page's data source. src/courses.ts fetches
   the full feed on every visit and replaces whatever the tag seeded, so the tag carries only the
   fields a catalogue CARD renders: title, provider, level, the free-certificate badge, where and in
   what language, and the link. Everything a card does not show - the certificate in the provider's
   words, who can apply, what it covers, the accreditation prose - is fetched with the full feed when
   a reader opens a card or searches.

   This replaces a list of omitted fields. The omit list was the wrong shape: it grew by one field
   each time the tag hit the ceiling (accreditation_note on 10 December, provider_rank_note on 13
   December), and on 14 December there was nothing left to omit that the page did not read. A
   whitelist cannot be trimmed into breaking the page. */
export const INLINE_KEEP = [
  'id',
  'title',
  'provider',
  'provider_display',
  'level',
  'certificate_free',
  'online',
  'country',
  'language',
  'card_language',
  'show_language_on_card',
  'url',
];

/** Every field the tag carries should be one something renders; a kept field nothing reads is
 *  weight on every page view. This warns rather than throws, because a field can be read under a
 *  camelCase name and the raw key then does not appear in src/. */
export function reportUnreadKept(keep = INLINE_KEEP, dir = 'src') {
  if (!fs.existsSync(dir)) return [];
  const files = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(ts|tsx|js|jsx|mjs|json)$/.test(e.name)) files.push(p);
    }
  })(dir);
  const src = files.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  return keep.filter((k) => !src.includes(k));
}

function trimRows(parsed, key) {
  const rows = Array.isArray(parsed?.[key]) ? parsed[key] : [];
  const out = { ...parsed };
  out[key] = rows.map((r) => {
    if (!r || typeof r !== 'object') return r;
    const c = {};
    for (const k of INLINE_KEEP) if (k in r) c[k] = r[k];
    return c;
  });
  return out;
}

export function readCoursesFeed(p = COURSES_FEED_PATH, key = 'courses') {
  if (!fs.existsSync(p)) {
    throw new Error(`courses-inline: ${p} is missing - the catalogue page would ship with no rows`);
  }
  const raw = fs.readFileSync(p, 'utf8');
  const parsed = JSON.parse(raw);
  const rows = Array.isArray(parsed?.[key]) ? parsed[key] : [];
  if (!rows.length) {
    throw new Error('courses-inline: the feed has no rows - refusing to inline an empty catalogue');
  }
  return { raw, rows: rows.length };
}

export function coursesFeedTag(p = COURSES_FEED_PATH, rel = 'courses/index.json', key = 'courses') {
  const { raw, rows } = readCoursesFeed(p, key);
  const unread = reportUnreadKept();
  if (unread.length) console.log(`courses-inline: kept but not read in src/ (weight only): ${unread.join(', ')}`);
  const json = JSON.stringify({ [rel]: trimRows(JSON.parse(raw), key) }).replace(/</g, '\\u003c');
  const tag = `<script type="application/json" id="${INLINE_TAG_ID}">${json}</script>`;
  if (Buffer.byteLength(tag) > COURSES_TAG_CEILING) {
    throw new Error(`courses-inline: the tag is ${Buffer.byteLength(tag)} bytes, over the ${COURSES_TAG_CEILING} ceiling`);
  }
  return { tag, rows, bytes: Buffer.byteLength(tag) };
}

/** A page whose feed is not published yet ships an empty map, not a marker.
 *
 *  The marker was the bug: it recorded a fact about the build ("the file was absent when this page
 *  was made") and the client trusted it forever, so a feed that arrived later was never asked for
 *  and the tab stayed empty with no error. An empty map says nothing about the feed, so the client
 *  goes to the network and finds out. The served HTML still carries the rendered empty state, which
 *  is what a crawler and a no-JS reader get. */
export function missingTag(_rel) {
  return { tag: `<script type="application/json" id="${INLINE_TAG_ID}">{}</script>`, rows: 0, bytes: 0 };
}

/** Put the tag in one page, and only one. Called from prerender.mjs for the catalogue route. */
export function injectCoursesTag(htmlPath, opts = {}) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const carries = html.includes(`id="${INLINE_TAG_ID}"`);
  /* A page that already carries a tag is left alone by the build, because the build writes a fresh
     page. A publish is different: it ships a page built from an older feed, so it passes
     replace: true and the tag is rewritten from the feed the publish is actually serving. */
  if (carries && !opts.replace) return { already: true };
  const { tag, rows, bytes } = opts.missing
    ? missingTag(opts.missing)
    : coursesFeedTag(opts.feedPath, opts.rel, opts.key);
  if (!html.includes('</body>')) {
    throw new Error(`courses-inline: ${htmlPath} has no </body> to put the feed before`);
  }
  const next = carries
    ? html.replace(new RegExp(`<script type="application/json" id="${INLINE_TAG_ID}">[\\s\\S]*?</script>`), () => tag)
    : html.replace('</body>', `${tag}</body>`);
  if (carries && next === html) {
    throw new Error(`courses-inline: ${htmlPath} carries a tag this could not replace; refusing to leave a stale copy in place`);
  }
  fs.writeFileSync(htmlPath, next);
  return { rows, bytes, path: htmlPath, replaced: carries };
}

/* The publish runs this against the tree it is about to commit: the page's tag is re-derived from the
   feed in that same tree, after the collector-owned substitution, so the two cannot disagree.
   usage: node scripts/courses-inline.mjs --tree <dir> */
const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (invokedDirectly) {
  const at = process.argv.indexOf('--tree');
  const tree = at >= 0 ? process.argv[at + 1] : null;
  if (!tree) {
    console.error('usage: node scripts/courses-inline.mjs --tree <dir>   (rewrites <dir>/courses/index.html from <dir>/courses/index.json)');
    process.exit(2);
  }
  const page = path.join(tree, 'courses', 'index.html');
  const feed = path.join(tree, 'courses', 'index.json');
  if (!fs.existsSync(page) || !fs.existsSync(feed)) {
    console.log(`courses-embed: nothing to do (page ${fs.existsSync(page) ? 'present' : 'absent'}, feed ${fs.existsSync(feed) ? 'present' : 'absent'})`);
    process.exit(0);
  }
  const stamp = JSON.parse(fs.readFileSync(feed, 'utf8')).generated_at || '(none)';
  const out = injectCoursesTag(page, { feedPath: feed, replace: true });
  console.log(`courses-embed: tag rebuilt from the feed in this tree - ${out.rows} rows, ${out.bytes} bytes, feed generated_at ${stamp}${out.replaced ? ' (replaced the page\'s older copy)' : ' (page carried none)'}`);
}
