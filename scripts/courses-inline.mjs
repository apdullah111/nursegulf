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
/* 200 KB. The feed is ~134 KB today; the ceiling is here so a collector that starts writing full
   course descriptions fails the build instead of shipping a two-megabyte catalogue page. */
export const COURSES_TAG_CEILING = 200 * 1024;

/* Fields kept in the served feed but left out of the in-page copy. On 2026-12-10 the feed reached
   233 KB minified against a 200 KB ceiling and failed the build; the bulk is prose the catalogue
   does not render (accreditation_note alone is 66 KB over 100 rows). The ceiling stays where it is
   and the tag gets smaller by carrying only what a page can show. */
export const INLINE_OMIT = [
  'accreditation_note',
  'prestige_basis',
  'credit_expires',
  'credit_expires_note',
  'snle_note',
  /* snle_domain stays in the tag: the courses page reads it to say which SNLE blueprint domain a
     row maps to, and a route built on a field the page cannot see would only work on the fallback
     path. 23 rows carry it, a few words each. */
  'direct_link_status',
  'direct_link_content_type',
  'link_status',
  'link_content_type',
  'free_statement',
  'free_evidence',
  /* The 119-row feed with the Indian Nursing Council rows took the tag to 216,133 bytes against
     the 200 KB ceiling. provider_rank_note is 16 KB of prose about why a provider sits where it
     sits; the catalogue renders the rank, not the note, and nothing in src reads it. It stays in
     the served feed. The ceiling is unchanged. */
  'provider_rank_note',
];

/** Refuse an omit list that names something src/ reads: the tag would then be missing a field a
 *  card renders, and only the fallback path would show it. */
export function assertOmitIsUnread(omit = INLINE_OMIT, dir = 'src') {
  if (!fs.existsSync(dir)) return;
  const files = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(ts|tsx|js|jsx|mjs|json)$/.test(e.name)) files.push(p);
    }
  })(dir);
  const src = files.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  for (const k of omit) {
    if (src.includes(k)) throw new Error(`courses-inline: ${k} is on the omit list but src/ reads it - keep it in the tag`);
  }
}

function trimRows(parsed, key) {
  const rows = Array.isArray(parsed?.[key]) ? parsed[key] : [];
  const out = { ...parsed };
  out[key] = rows.map((r) => {
    if (!r || typeof r !== 'object') return r;
    const c = { ...r };
    for (const k of INLINE_OMIT) delete c[k];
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
  assertOmitIsUnread();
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
  if (html.includes(`id="${INLINE_TAG_ID}"`)) return { already: true };
  const { tag, rows, bytes } = opts.missing
    ? missingTag(opts.missing)
    : coursesFeedTag(opts.feedPath, opts.rel, opts.key);
  if (!html.includes('</body>')) {
    throw new Error(`courses-inline: ${htmlPath} has no </body> to put the feed before`);
  }
  fs.writeFileSync(htmlPath, html.replace('</body>', `${tag}</body>`));
  return { rows, bytes, path: htmlPath };
}
