/**
 * Deploy drift sampler: records, at one instant, the three values that tell a lagging host from a
 * broken build. Run it on a schedule and read the series - one reading cannot tell the two apart,
 * which is the trap this exists to avoid.
 *
 * Recorded per sample:
 *   cfRootTip      the sha on origin/cf-root, and when that commit was made
 *   marker         what pages.dev's served marker names (the cf-root commit the live build came from),
 *                  or "no marker" before the marker exists, or the raw HTTP status if it is missing
 *   documents      the "last sweep" date /documents/ prints on pages.dev and on github.io
 *
 * Usage: node scripts/watch-deploy-drift.mjs [--note "..."]
 * Appends one JSON line to state/deploy-drift.jsonl and prints it.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';

const OUT = 'state/deploy-drift.jsonl';
const noteIdx = process.argv.indexOf('--note');
const note = noteIdx > 0 ? process.argv[noteIdx + 1] : '';

const now = new Date().toISOString();

let cfRootTip = 'unknown', cfRootWhen = 'unknown';
try {
  /* Read cf-root from the remote that actually has it. This clone's origin is https with no
     credentials, so a plain `git fetch origin cf-root` either fails or leaves a stale ref - the first
     sample of this series recorded a 10 December tip for that reason. The ssh url is the one every
     working push in this lane uses. */
  const ssh = process.env.NG_GIT_SSH || 'git@github.com:apdullah111/nursegulf.git';
  execFileSync('git', ['fetch', '-q', ssh, 'cf-root'], { stdio: 'pipe' });
  cfRootTip = execFileSync('git', ['rev-parse', '--short', 'FETCH_HEAD'], { encoding: 'utf8' }).trim();
  cfRootWhen = execFileSync('git', ['log', '-1', '--format=%cI', 'FETCH_HEAD'], { encoding: 'utf8' }).trim();
} catch (e) {
  cfRootTip = 'fetch failed: ' + String(e.message || e).split('\n')[0];
}

const get = async (url) => {
  try {
    const r = await fetch(url + (url.includes('?') ? '&' : '?') + 'v=' + Date.now());
    return { status: r.status, text: await r.text() };
  } catch (e) {
    return { status: 0, text: 'fetch error: ' + String(e.message || e) };
  }
};

/* The marker is a small JSON file the publish writes into the cf-root tree, so it is served at the
   site root and names the commit the deploy was built from. */
const marker = await get('https://nursegulf.pages.dev/deploy-source.json');
let markerValue = `HTTP ${marker.status}`;
if (marker.status === 200) {
  try { markerValue = JSON.parse(marker.text); } catch { markerValue = 'unparseable: ' + marker.text.slice(0, 80); }
}

const sweep = async (base) => {
  const r = await get(base + '/documents/');
  const m = r.text.match(/last sweep ([0-9]{1,2} [A-Za-z]{3,} [0-9]{4})/);
  return m ? m[1] : `no sweep line (HTTP ${r.status})`;
};
const pagesSweep = await sweep('https://nursegulf.pages.dev');
const githubSweep = await sweep('https://apdullah111.github.io/nursegulf');

const row = {
  at: now,
  cfRootTip,
  cfRootWhen,
  pagesMarker: markerValue,
  documentsPagesDev: pagesSweep,
  documentsGithubIo: githubSweep,
  documentsAgree: pagesSweep === githubSweep,
  note,
};
mkdirSync('state', { recursive: true });
appendFileSync(OUT, JSON.stringify(row) + '\n');
console.log(JSON.stringify(row));
