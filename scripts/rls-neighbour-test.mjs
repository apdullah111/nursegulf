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

const A = await signUp('a');
const B = await signUp('b');
if (!A.token || !B.token) {
  console.error('rls-neighbour-test: could not sign in two test accounts (status ' + A.status + '/' + B.status + ').');
  console.error('If signups are closed, this test cannot run and proves nothing.');
  console.error(JSON.stringify(A.body) + '\n' + JSON.stringify(B.body));
  process.exit(2);
}

/* B writes its own row, exactly as the app repairs a missing one
   (public/auth/ng-auth.js:189-194). Without this the test would pass against an
   empty table and prove nothing. */
const bOwn = await call('POST', '/rest/v1/profiles',
  { id: B.id, full_name: 'RLS canary B', phone: '+201000000002', email: B.email }, B.token,
  { Prefer: 'resolution=merge-duplicates,return=representation' });
record('B can create its own profile row', bOwn.status < 300 && rows(bOwn) >= 1, `status ${bOwn.status}`);

const aOwn = await call('GET', `/rest/v1/profiles?select=id,full_name&id=eq.${A.id}`, undefined, A.token);
record('A reads its own row (the control)', rows(aOwn) === 1, `status ${aOwn.status}, ${rows(aOwn)} row(s)`);

const byId = await call('GET', `/rest/v1/profiles?select=id,full_name,email,phone&id=eq.${B.id}`, undefined, A.token);
record('A cannot read B by id', rows(byId) === 0, `${rows(byId)} row(s)`);

const byEmail = await call('GET', `/rest/v1/profiles?select=id,email&email=eq.${encodeURIComponent(B.email)}`, undefined, A.token);
record('A cannot read B by email', rows(byEmail) === 0, `${rows(byEmail)} row(s)`);

const byPhone = await call('GET', '/rest/v1/profiles?select=id,phone&phone=eq.' + encodeURIComponent('+201000000002'), undefined, A.token);
record('A cannot read B by phone', rows(byPhone) === 0, `${rows(byPhone)} row(s)`);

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
const prog = await call('POST', '/rest/v1/progress', { user_id: B.id, data: { canary: tag }, updated_at: new Date().toISOString() }, B.token, { Prefer: 'resolution=merge-duplicates,return=representation' });
const progressNote = prog.status < 300
  ? 'B saved progress (matches 0002)'
  : `B was refused progress INSERT: status ${prog.status}, ${(prog.body && prog.body.message) || ''} - see the note in 0001_profiles.sql`;

/* Cleanup, as far as a client can: rows go, logins stay. */
for (const who of [A, B]) {
  await call('POST', '/rest/v1/rpc/ng_delete_my_data', {}, who.token);
}

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'}  ${r.name}  (${r.detail})`);
console.log(`\nprogress write, unverified account: ${progressNote}`);
console.log(`\nLeft behind: two logins, ${A.email} and ${B.email}. Their profile and progress rows are deleted.`);
console.log('Remove the logins in the dashboard with:');
console.log(`  delete from auth.users where email like 'canary-rls-%@nursegulf.test';`);

if (failed.length) {
  console.error(`\nrls-neighbour-test: FAILED - ${failed.length} of ${results.length} probes. The privacy page is making a claim the database does not keep.`);
  process.exit(1);
}
console.log(`\nrls-neighbour-test: ok - ${results.length} probes, a signed-in visitor reads only their own row.`);
