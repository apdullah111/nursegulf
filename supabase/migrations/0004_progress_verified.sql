-- 0004: progress is written only by a verified account
--
-- 0002 grants progress writes with one condition, auth.uid() = user_id, and says
-- "Every account gets progress storage either way". The live project does not do
-- that, and this file records what it actually does.
--
-- How that was established, on the live site, 2026-12-08, from the browser:
--
--   an unverified account INSERTing its own row  -> 42501, "new row violates
--                                                   row-level security policy"
--   a verified account doing the same            -> 200, row written
--   the same verified account, row deleted first -> 200, row created from nothing
--   the same account in a second browser profile -> the row pulled down and
--                                                   merged into that profile
--
-- So the gate is a verified profile, not a bare session. That is also what the
-- client has always assumed: pushProgress() and pullProgress() both return early
-- unless state.verified, and getSession() returns null for an unverified account
-- (public/auth/ng-auth.js:1074, :1101, :1420).
--
-- WHAT THIS FILE IS NOT: the live predicate, read from the database. Nobody can
-- read pg_policies from a browser, and the publishable key is refused on every
-- table. This is the smallest policy that produces the four observations above.
-- If the live rule is shaped differently, the query in the footer shows it, and
-- what would change is the wording here, not the behaviour anyone sees.
--
-- Why a new file rather than an edit to 0002: 0002 records what was intended and
-- this records what is. Rewriting history to hide the gap would lose the fact
-- that a fresh database built from this repository would, until now, have been
-- more permissive than the live one.
--
-- Safe to run more than once.

begin;

/* One predicate, one place, so the four policies below cannot drift apart. */
create or replace function public.ng_is_verified() returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles p
     where p.id = auth.uid() and p.verified_at is not null
  );
$$;

revoke all on function public.ng_is_verified() from public, anon;
grant execute on function public.ng_is_verified() to authenticated;

comment on function public.ng_is_verified() is
  'True when the signed-in account has a profile row with verified_at set. Used by the progress policies; a security definer function so the check does not depend on the caller being able to read profiles.';

/* ------------------------------------------------------------------ progress */

drop policy if exists "create own progress" on public.progress;
create policy "create own progress" on public.progress
  for insert to authenticated
  with check (auth.uid() = user_id and public.ng_is_verified());

drop policy if exists "update own progress" on public.progress;
create policy "update own progress" on public.progress
  for update to authenticated
  using (auth.uid() = user_id and public.ng_is_verified())
  with check (auth.uid() = user_id and public.ng_is_verified());

/* Read and delete are left as 0002 and 0003 define them. An unverified account
   reading its own row sees nothing either way, because it has no row to read, so
   the two readings of the live rule are indistinguishable from outside and this
   file does not guess between them. */

commit;

/* ---------------------------------------------------------------- verifying
   Paste the output of this in the dashboard and keep it with the file, the same
   way 0001_profiles.sql asks.

   select tablename, policyname, cmd, roles::text, qual, with_check
     from pg_policies
    where schemaname = 'public' and tablename in ('progress', 'profiles')
    order by tablename, policyname;

   The four observations in the header are reproducible without the dashboard:
   node scripts/rls-neighbour-test.mjs --live reports the unverified refusal, and
   the canary procedure in scripts/canary-progress.md covers the verified write
   and the second-device pull. */
