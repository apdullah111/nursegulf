#!/usr/bin/env node
/* Row-level security: the signed-in neighbour.

   public/privacy.html promises, in these words:

     "Your account row is protected by row level security: another signed-in
      visitor cannot read your name, email or phone through the site, and
      neither can anyone who is not signed in."

   The easy half of that is testable with one anonymous request, and it is the
   half that gets tested: the table answers 401 to a stranger. The half that
   matters is the signed-in neighbour, and it needs two real accounts.

   So this script creates two, has B write its own profile row the way the app
   does, and then has A try to read it by id, by email and by phone, to list the
   whole table, to update B's row and to insert one in B's name.

   Run it deliberately, with the flag, because it writes to the live project:

     node scripts/rls-neighbour-test.mjs --live

   It cleans up after itself as far as a client can: both accounts call
   ng_delete_my_data() (0003), which removes their profile and progress rows.
   The LOGINS REMAIN, because removing an auth user needs the dashboard. The
   script prints the two addresses it left behind and the query that removes
   them, so the residue is never a surprise.

   Exit 0: the promise holds. Exit 1: it does not, and the privacy page is
   making a false claim on a live site. Exit 2: the test could not run (no
   network, signups closed), which proves nothing either way. */

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

if (!process.argv.includes('--live')) {
  console.log('rls-neighbour-test: this creates two accounts on the live project.');
  console.log('Re-run with --live when that is what you mean to do.');
  process.exit(0);
}

const cfg = read('public/auth/config.js');
const SB = (cfg.match(/supabaseUrl:\s*'([^']+)'/) || [])[1];
const KEY = (cfg.match(/supabaseAnonKey:\s*'([^']+)'/) || [])[1];
if (!SB || !KEY) { console.error('rls-neighbour-test: cannot read the project URL and key from public/auth/config.js'); process.exit(2); }

const tag = Math.random().toString(16).slice(2, 8);

/* Two ways to get the sessions this test needs, and the first is now the
   normal one. Email confirmation is on (public/auth/config.js,
   emailConfirmationEnabled), so a signup comes back with no session: the two
   canaries this script used to create could never sign in, and the test could
   not run at all - it said "could not run" and proved nothing, which is the
   worst answer a guard can give. Supplied accounts are confirmed ones somebody
   already holds:

     NG_RLS_A_EMAIL=... NG_RLS_A_PASSWORD=... \
     NG_RLS_B_EMAIL=... NG_RLS_B_PASSWORD=... \
     node scripts/rls-neighbour-test.mjs --live

   In that mode it creates nothing, writes only the rows the probes need, and
   removes them again. Without the four variables it falls back to creating
   canaries, which works only while confirmation is off. */
const supplied = (tag) => {
  const email = process.env[`NG_RLS_${tag}_EMAIL`];
  const password = process.env[`NG_RLS_${tag}_PASSWORD`];
  return email && password ? { email, password } : null;
};
const SUPPLIED = supplied('A') && supplied('B') ? { a: supplied('A'), b: supplied('B') } : null;

/* And it refuses to create canaries at all while confirmation is on. A signup
   that needs an emailed code comes back with no session, so the canaries can
   never sign in - and a guard that leaves two unconfirmable logins in the
   project every time it cannot run is a worse neighbour than no guard. Refuse
   before creating anything. */
const CONFIRM = /emailConfirmationEnabled:\s*true/.test(read('public/auth/config.js'));
if (!SUPPLIED && CONFIRM) {
  console.error('rls-neighbour-test: COULD NOT RUN - email confirmation is on (public/auth/config.js), so a canary signup returns no session.');
  console.error('Nothing was created. Supply two confirmed accounts instead:');
  console.error('  NG_RLS_A_EMAIL=... NG_RLS_A_PASSWORD=... NG_RLS_B_EMAIL=... NG_RLS_B_PASSWORD=... node scripts/rls-neighbour-test.mjs --live');
  process.exit(2);
}
const results = [];
const record = (name, ok, detail) => { results.push({ name, ok, detail }); };

async function call(method, path, body, token, headers) {
  const h = { apikey: KEY, 'Content-Type': 'application/json', ...(headers || {}) };
  if (token) h.Authorization = 'Bearer ' + token;
  const res = await fetch(SB + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
  return { status: res.status, body: parsed };
}

const rows = (r) => (Array.isArray(r.body) ? r.body.length : null);

async function signUp(role) {
  const email = `canary-rls-${role}-${tag}@nursegulf.test`;
  const password = Math.random().toString(36).slice(2) + 'Aa9!' + Math.random().toString(36).slice(2);
  const r = await call('POST', '/auth/v1/signup', { email, password, data: { full_name: `RLS canary ${role.toUpperCase()}`, signup_source: 'rls-neighbour-test' } });
  const token = (r.body && r.body.access_token) || (r.body && r.body.session && r.body.session.access_token);
  const id = (r.body && r.body.user && r.body.user.id) || (r.body && r.body.session && r.body.session.user && r.body.session.user.id);
  return { email, token, id, status: r.status, body: r.body };
}

async function signIn(acc) {
  const r = await call('POST', '/auth/v1/token?grant_type=password', { email: acc.email, password: acc.password });
  const token = (r.body && r.body.access_token) || null;
  const id = (r.body && r.body.user && r.body.user.id) || null;
  return { email: acc.email, token, id, status: r.status, body: r.body };
}

const created = !SUPPLIED;
const A = SUPPLIED ? await signIn(SUPPLIED.a) : await signUp('a');
const B = SUPPLIED ? await signIn(SUPPLIED.b) : await signUp('b');
if (!A.token || !B.token) {
  console.error('rls-neighbour-test: COULD NOT RUN - no session for two accounts (status ' + A.status + '/' + B.status + ').');
  console.error(SUPPLIED
    ? 'The supplied accounts did not sign in. Check the addresses and passwords, and that both are confirmed: with email confirmation on, an unconfirmed account has no session.'
    : 'The canaries could not sign in. With email confirmation on (public/auth/config.js) a signup returns no session, so this route cannot work: supply two confirmed accounts in NG_RLS_A_EMAIL/NG_RLS_A_PASSWORD and NG_RLS_B_EMAIL/NG_RLS_B_PASSWORD.');
  console.error(JSON.stringify(A.body) + '\n' + JSON.stringify(B.body));
  process.exit(2);
}

/* B needs a row for the probes to mean anything. A supplied account that signed
   up through the site already has one, and the test must not overwrite somebody's
   real name and number to make its own point: read that row and probe it. Only
   when there is no row does B write one, exactly as the app repairs a missing
   one (public/auth/ng-auth.js), and that row is removed again at the end. */
const bSelf = await call('GET', '/rest/v1/profiles?select=id,full_name,phone', undefined, B.token);
let bWroteRow = false;
let bPhone = Array.isArray(bSelf.body) && bSelf.body[0] ? (bSelf.body[0].phone || '') : '';
if (rows(bSelf) >= 1) {
  record('B reads its own row (the row the probes are about)', true, `status ${bSelf.status}, ${rows(bSelf)} row(s)`);
} else {
  const bOwn = await call('POST', '/rest/v1/profiles',
    { id: B.id, full_name: 'RLS probe B', phone: '+201000000002', email: B.email }, B.token,
    { Prefer: 'resolution=merge-duplicates,return=representation' });
  bWroteRow = bOwn.status < 300;
  bPhone = '+201000000002';
  record('B can create its own profile row', bOwn.status < 300 && rows(bOwn) >= 1, `status ${bOwn.status}`);
}

const aOwn = await call('GET', `/rest/v1/profiles?select=id,full_name&id=eq.${A.id}`, undefined, A.token);
record('A reads its own row (the control)', rows(aOwn) === 1, `status ${aOwn.status}, ${rows(aOwn)} row(s)`);

const byId = await call('GET', `/rest/v1/profiles?select=id,full_name,email,phone&id=eq.${B.id}`, undefined, A.token);
record('A cannot read B by id', rows(byId) === 0, `${rows(byId)} row(s)`);

const byEmail = await call('GET', `/rest/v1/profiles?select=id,email&email=eq.${encodeURIComponent(B.email)}`, undefined, A.token);
record('A cannot read B by email', rows(byEmail) === 0, `${rows(byEmail)} row(s)`);

if (bPhone) {
  const byPhone = await call('GET', '/rest/v1/profiles?select=id,phone&phone=eq.' + encodeURIComponent(bPhone), undefined, A.token);
  record('A cannot read B by phone', rows(byPhone) === 0, `${rows(byPhone)} row(s)`);
} else {
  record('A cannot read B by phone', true, 'B holds no phone number, so there is nothing to look up');
}

const list = await call('GET', '/rest/v1/profiles?select=id,full_name', undefined, A.token);
record('A listing the table gets only itself', rows(list) === 1, `${rows(list)} row(s)`);

const patch = await call('PATCH', `/rest/v1/profiles?id=eq.${B.id}`, { full_name: 'pwned' }, A.token, { Prefer: 'return=representation' });
record('A cannot update B', rows(patch) === 0, `status ${patch.status}, ${rows(patch)} row(s)`);

const insert = await call('POST', '/rest/v1/profiles', { id: B.id, full_name: 'pwned' }, A.token, { Prefer: 'return=representation' });
record('A cannot insert a row in B\'s name', insert.status === 403 || rows(insert) === 0, `status ${insert.status}`);

const anon = await call('GET', `/rest/v1/profiles?select=id&id=eq.${B.id}`);
record('a signed-out caller is refused', anon.status === 401 || anon.status === 403 || rows(anon) === 0, `status ${anon.status}`);

/* Reported, not asserted: an unverified account is refused INSERT on progress
   with a policy error (42501), while the repository's 0002 grants
   "with check (auth.uid() = user_id)". Either the live policy is stricter than
   the repository records, or it is missing and no account can save progress.
   One dashboard query settles it: supabase/migrations/0001_profiles.sql footer. */
let progressNote = 'not run: a supplied account is not written to';
if (created) {
  const prog = await call('POST', '/rest/v1/progress', { user_id: B.id, data: { canary: tag }, updated_at: new Date().toISOString() }, B.token, { Prefer: 'resolution=merge-duplicates,return=representation' });
  progressNote = prog.status < 300
    ? 'B saved progress (matches 0002)'
    : `B was refused progress INSERT: status ${prog.status}, ${(prog.body && prog.body.message) || ''} - see the note in 0001_profiles.sql`;
}

/* Cleanup, as far as a client can, and no further. Canaries this run created
   lose their rows and keep their logins (removing a login is a dashboard
   action). A supplied account keeps everything it had: only the row this run
   wrote, if it wrote one, is removed. */
if (created) {
  for (const who of [A, B]) {
    await call('POST', '/rest/v1/rpc/ng_delete_my_data', {}, who.token);
  }
} else if (bWroteRow) {
  await call('DELETE', `/rest/v1/profiles?id=eq.${B.id}`, undefined, B.token);
}

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'}  ${r.name}  (${r.detail})`);
console.log(`\nprogress write, unverified account: ${progressNote}`);
if (created) {
  console.log(`\nLeft behind: two logins, ${A.email} and ${B.email}. Their profile and progress rows are deleted.`);
  console.log('Remove the logins in the dashboard with:');
  console.log(`  delete from auth.users where email like 'canary-rls%@nursegulf.test';`);
} else {
  console.log(`\nNothing left behind: ${A.email} and ${B.email} were supplied already confirmed, and no login was created.`);
}

if (failed.length) {
  console.error(`\nrls-neighbour-test: FAILED - ${failed.length} of ${results.length} probes. The privacy page is making a claim the database does not keep.`);
  process.exit(1);
}
console.log(`\nrls-neighbour-test: ok - ${results.length} probes, a signed-in visitor reads only their own row.`);
