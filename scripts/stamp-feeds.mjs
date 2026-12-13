/**
 * Stamp the feeds this build ships with the time the build ran.
 *
 * The fault this exists for: courses/index.json arrived from the collector carrying
 * generated_at 2026-12-10T09:43:41+02:00, the stamp of the 100-row build, and the 106-row
 * publish at noon served that stamp and printed "Updated 10 Dec 2026, 09:43" on the page.
 * A stamp copied forward is worse than no stamp, because it looks like evidence: the one line
 * a reader uses to judge freshness described a build that had already been replaced.
 *
 * So the stamp is set here, from the clock, on the copy that actually ships. The collector's
 * file in public/ is left exactly as it was written; only the built tree is stamped. Feeds the
 * deploy does not own (jobs, scholarships, events) are excluded from the rsync and keep the
 * collector's own stamp, which is the correct one for them because nobody rewrites them here.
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
  feed.generated_at = now;
  // Write it the way the collector writes it - Python's json.dump(indent=1) - so the only
  // difference between the copy this build ships and the copy on main is the stamp itself.
  // Minified here and pretty there made the two hosts' byte counts incomparable for this feed
  // while they matched for the other four, which is how a size check gets an exception nobody
  // reads and then gets skipped.
  fs.writeFileSync(full, JSON.stringify(feed, null, 1) + '\n');
  console.log(`stamp-feeds: ${rel} generated_at ${was} -> ${now}`);
}
