/**
 * Record the time this build ran, in a field of its own.
 *
 * This file used to write the build clock into courses/index.json's generated_at, on the copy that
 * ships. The reasoning was that a stamp copied forward from the collector looked like evidence of a
 * build that had already been replaced. The reasoning was right about the symptom and wrong about
 * the field, and on 13 December the cost showed up: generated_at stopped meaning "when the sweep
 * ran" and started meaning "when a build ran", so
 *
 *   * pages.dev served a courses stamp that was always later than the committed one - 16:08:27+02:00
 *     against cf-root's own 16:02:49+02:00 - which read as a host ahead of its own branch;
 *   * the served check on that host could not detect a stale feed, because the build restamped it on
 *     the way out. A check whose pass condition is "a build ran" is not the check its name says;
 *   * the one line a reader uses to judge freshness described the build, not the sweep.
 *
 * So the build keeps its own clock in build_at, which nothing reads as freshness, and generated_at
 * is left exactly as the collector wrote it. The property to hold: no field called generated_at is
 * ever written by a build. If the build needs to say when it ran, it says so in build_at.
 *
 * Feeds the deploy does not own (jobs, scholarships, events) are not touched here at all and keep
 * the collector's own stamp.
 */
import fs from 'node:fs';
import path from 'node:path';

const DIST = 'dist';
const STAMPED = ['courses/index.json'];

function localIso(d) {
  const p = (n) => String(Math.abs(n)).padStart(2, '0');
  const off = -d.getTimezoneOffset();
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${off >= 0 ? '+' : '-'}${p(off / 60 | 0)}:${p(off % 60)}`;
}

const now = localIso(new Date());
for (const rel of STAMPED) {
  const full = path.join(DIST, rel);
  if (!fs.existsSync(full)) { console.log(`stamp-feeds: ${rel} not in the build, nothing to stamp`); continue; }
  const feed = JSON.parse(fs.readFileSync(full, 'utf8'));
  const was = feed.generated_at || '(none)';
  // The collector's stamp is the only claim about when the facts were read, and a build did not read
  // any of them. build_at is the build's own clock and nothing treats it as freshness.
  feed.build_at = now;
  // Write it the way the collector writes it - Python's json.dump(indent=1) - so the only
  // difference between the copy this build ships and the copy on main is the field added here.
  // Minified here and pretty there made the two hosts' byte counts incomparable for this feed
  // while they matched for the other four, which is how a size check gets an exception nobody
  // reads and then gets skipped.
  fs.writeFileSync(full, JSON.stringify(feed, null, 1) + '\n');
  console.log(`stamp-feeds: ${rel} build_at ${now}; generated_at left at ${was}`);
}
