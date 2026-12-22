#!/usr/bin/env node
/* Dispatch `build and smoke` for the commit an automated push just landed.
 *
 * A push made with the default Actions token starts NO workflow. GitHub suppresses runs for
 * commits pushed by GITHUB_TOKEN so that a workflow cannot trigger itself in a loop, which is
 * right for the loop and wrong for every other consequence: a collector carry and an a11y sweep
 * both push to source with that token, so the head they leave behind has no run at all.
 *
 * The publisher's CI gate keys on the head sha (deploy/publishers/deploy-publish.sh, the
 * `build and smoke` run whose head_sha starts with the source sha). A head with no run is neither
 * red nor green: the gate waits and then stops, and a publish that had nothing wrong with it
 * never happens. On 22 December that cost two publishes - an a11y commit (f1843cf34) and a
 * courses carry (7fcc99402), both total_count 0.
 *
 * So: any automated push to source dispatches the build for the sha it pushed, and fails loudly
 * when no run appears. The rule lives here once rather than inline in each workflow, so the next
 * lane that pushes with a token calls this and gets the same behaviour and the same words.
 *
 * usage: node scripts/dispatch-smoke.mjs <sha>
 * env:   GH_TOKEN (the job's token), GITHUB_REPOSITORY, GITHUB_API_URL
 *
 * exit 0  a `build and smoke` run covers the pushed commit (or the head that replaced it)
 * exit 1  the dispatch was refused, or no run appeared: the commit is on source uncovered and
 *         the next publish will stop at the CI gate
 * exit 2  the arguments or the environment cannot be read, so nothing could be dispatched
 */
const API = (process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/+$/, '');
const REPO = process.env.GITHUB_REPOSITORY || '';
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '';
const WORKFLOW = 'smoke.yml';
const NAME = 'build and smoke';
const sha = (process.argv[2] || '').trim();

if (!sha || !/^[0-9a-f]{7,40}$/i.test(sha)) {
  console.error('dispatch-smoke: give the commit to cover: node scripts/dispatch-smoke.mjs <sha>');
  process.exit(2);
}
if (!REPO || !TOKEN) {
  console.error('dispatch-smoke: GITHUB_REPOSITORY and GH_TOKEN are both required');
  process.exit(2);
}

const headers = {
  Authorization: `Bearer ${TOKEN}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'nursegulf-dispatch-smoke',
};

async function runFor(ref) {
  const res = await fetch(`${API}/repos/${REPO}/actions/runs?head_sha=${ref}&per_page=20`, { headers });
  if (!res.ok) return { ok: false, status: res.status };
  const body = await res.json();
  const run = (body.workflow_runs || []).find((r) => r.name === NAME);
  return { ok: true, run: run || null };
}

async function headSha() {
  const res = await fetch(`${API}/repos/${REPO}/commits/source`, { headers });
  if (!res.ok) return null;
  const body = await res.json();
  return body.sha || null;
}

const post = await fetch(`${API}/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
  method: 'POST',
  headers: { ...headers, 'Content-Type': 'application/json' },
  body: JSON.stringify({ ref: 'source' }),
});
if (post.status !== 204) {
  const text = (await post.text()).slice(0, 400);
  console.error(`dispatch-smoke: the dispatch of ${NAME} was refused (http ${post.status}): ${text}`);
  console.error(`dispatch-smoke: ${sha} is on source with no run of its own, so the next publish will stop at the CI gate.`);
  process.exit(1);
}
console.log(`dispatch-smoke: dispatched ${NAME} for source after pushing ${sha}`);

// A dispatch answers 204 before the run exists, so wait for it and name it. The dispatch runs
// whatever is at source when it starts, which may be a newer commit if two pushes landed close
// together - so when nothing appears for the pushed sha, look for the head that replaced it
// rather than failing on a race that is already covered by that head's own run.
let covered = null;
let sawHead = null;
for (let i = 0; i < 24 && !covered; i += 1) {
  await new Promise((r) => setTimeout(r, 5000));
  const pushed = await runFor(sha);
  if (pushed.ok && pushed.run) { covered = { ref: sha, run: pushed.run }; break; }
  if (i === 11 && !sawHead) sawHead = await headSha();
  if (sawHead && !sawHead.startsWith(sha) && i >= 11) {
    const head = await runFor(sawHead);
    if (head.ok && head.run) { covered = { ref: sawHead, run: head.run }; break; }
  }
}

if (!covered) {
  const head = await headSha();
  console.error(`dispatch-smoke: no ${NAME} run appeared for ${sha}${head && head !== sha ? ` or for the head that replaced it (${head})` : ''} within two minutes.`);
  console.error(`dispatch-smoke: ${sha} may be on source uncovered; the next publish will stop at the CI gate.`);
  process.exit(1);
}

console.log(`dispatch-smoke: ${NAME} run ${covered.run.id} covers ${covered.ref} (${covered.run.status})`);
if (!covered.ref.startsWith(sha)) {
  console.log(`dispatch-smoke: note - source moved to ${covered.ref} before the dispatch, so that run covers ${covered.ref}, which carries ${sha}; the newer head started its own run as well.`);
}
process.exit(0);
