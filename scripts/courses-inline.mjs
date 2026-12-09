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
 * The tag is the feed exactly as the collector wrote it, not a re-shape of it: the client parses it
 * with the same function it uses on the fetched file, so the two paths cannot drift.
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
  const json = JSON.stringify({ [rel]: JSON.parse(raw) }).replace(/</g, '\\u003c');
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
