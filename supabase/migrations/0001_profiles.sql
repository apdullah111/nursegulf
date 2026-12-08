-- 0001: the profile row, and the policies the privacy page promises
--
-- Read at origin/source @ dd88df2e9103eb211aec592ede87f09dea94be88.
--
-- Why this file exists: the migrations started at 0002, so the table that holds a
-- person's name, email and phone was never in the repository, and neither was the
-- rule that decides who may read it. public/privacy.html:61 makes a promise about
-- exactly that row:
--
--   "Your account row is protected by row level security: another signed-in
--    visitor cannot read your name, email or phone through the site, and neither
--    can anyone who is not signed in."
--
-- Until now nothing in the repository could check that sentence, and the only
-- evidence for it was a 401 when an anonymous request touches the table, which
-- shows that a stranger is refused, not that the person next door is. This file
-- is what the sentence describes, written from the calls the site actually makes.
--
-- WHAT THIS FILE IS NOT: a record of what the live database currently has. The
-- browser is given only the publishable key, and that key is refused on every
-- table (401 permission denied), so the live policies cannot be read from here.
-- The query in the footer prints them. Until its output is pasted below, read
-- this file as what the site requires, not as what the site has.
--
-- Safe to run more than once: every statement is idempotent.

begin;

/* ----------------------------------------------------------------- the table */

create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  full_name    text,
  email        text,
  phone        text,
  created_at   timestamptz not null default now(),
  verified_at  timestamptz,
  last_seen_at timestamptz
);

/* If the table was created in the dashboard rather than from this file, converge
   it instead of failing. Every column here is read or written by the site or by
   supabase/admin-queries.sql; none is decoration. */
alter table public.profiles add column if not exists full_name    text;
alter table public.profiles add column if not exists email        text;
alter table public.profiles add column if not exists phone        text;
alter table public.profiles add column if not exists created_at   timestamptz not null default now();
alter table public.profiles add column if not exists verified_at  timestamptz;
alter table public.profiles add column if not exists last_seen_at timestamptz;

comment on table public.profiles is
  'One row per account: the name, email and phone the person gave at signup. Readable only by its owner; the administrator reads it through the dashboard, which bypasses row level security as the table owner.';

comment on column public.profiles.email is
  'Copied from auth.users when the row is created. The site never writes it.';

comment on column public.profiles.verified_at is
  'Set when the emailed code was entered correctly, or by the administrator. Pinned by ng_guard_verified() in 0002 so a client update cannot set it.';

/* ------------------------------------------------------- who may touch it at all */

alter table public.profiles enable row level security;

/* Nothing is reachable by default, and an anonymous request is refused outright
   rather than being refused row by row. */
revoke all on table public.profiles from anon, authenticated;
grant select, insert, update on table public.profiles to authenticated;
-- delete is granted by 0003, together with the policy that lets a person remove
-- their own row.

/* --------------------------------------------------------------- the policies
   One policy per call the site makes. There is no fourth call. */

/* The only read the site performs: its own row, by id.
   public/auth/ng-auth.js:177-182, loadProfile()
     .from('profiles').select('full_name, phone, email, created_at, verified_at')
     .eq('id', user.id).maybeSingle() */
drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles
  for select to authenticated using (auth.uid() = id);

/* The repair path, used when the signup trigger did not run: the app writes its
   own row from the auth record. public/auth/ng-auth.js:189-194, upsert on id. */
drop policy if exists "create own profile" on public.profiles;
create policy "create own profile" on public.profiles
  for insert to authenticated with check (auth.uid() = id);

/* Two writes, both on the person's own row: the repair above, and the last-seen
   stamp. public/auth/ng-auth.js:315-318, touchLastSeen()
     .from('profiles').update({ last_seen_at: ... }).eq('id', user.id)
   This is also why 0002 installs ng_guard_verified(): an update policy that
   lets a visitor write their own row would otherwise let them write
   verified_at too. */
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

/* --------------------------------------------------------------- what is absent
   Absence is the promise, so it is written down:

   - No policy applies to anon. Row level security with no matching policy denies,
     so nobody signed out reads a single row, which is the second half of
     privacy.html:61.
   - No policy matches a row other than the caller's own. auth.uid() = id is the
     only predicate in the file, so a signed-in visitor's `select * from profiles`
     returns exactly their own row. That is the first half of the sentence, and it
     is testable with two accounts.
   - No policy lets a client write someone else's row, and none lets a client
     insert a row for an id that is not its own.
   - entitlements, progress and signup_codes carry their own policies in 0002 and
     0003. Nothing here widens them. */

/* ------------------------------------------------------------- the signup row
   The app repairs a missing profile row by hand, and says why in a comment at
   public/auth/ng-auth.js:183-186: "The trigger did not run (rare, e.g. an account
   created before the schema was installed)." So a trigger on auth.users that
   copies the signup metadata into a profile row is part of this schema, and it
   was not in the repository either. This is that trigger.

   on conflict do nothing, so if the live project already has one under another
   name this adds a second that cannot fire twice and cannot overwrite a row the
   other one wrote. The name here is this file's own, so re-running replaces only
   this file's trigger. */
create or replace function public.ng_profile_on_signup() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profiles (id, full_name, phone, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'phone', ''),
    coalesce(new.email, '')
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists ng_profile_on_signup on auth.users;
create trigger ng_profile_on_signup
  after insert on auth.users
  for each row execute function public.ng_profile_on_signup();

commit;

/* ------------------------------------------------------------------- the gap
   The consent line the signup form shows is stored in the login's metadata, not
   in a table this repository defines: public/auth/ng-auth.js:572-576 puts
   accepted_privacy_at and signup_source into the signUp() metadata. So the
   question "when did this person accept the privacy terms, and which version did
   they accept" can be answered today only by reading auth.users, and no version
   of the terms is recorded at all. That is a schema decision, not a bug, so it is
   reported rather than invented here. */

/* ---------------------------------------------------------------- verifying
   Run these two in the dashboard (SQL Editor, New query) and paste the output
   under this comment. Until that is done this file is unverified against the
   live project, which is the whole reason it exists.

   select tablename, policyname, cmd, roles::text, qual, with_check
     from pg_policies
    where schemaname = 'public'
    order by tablename, policyname;

   select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) as privileges
     from information_schema.role_table_grants
    where table_schema = 'public' and grantee in ('anon', 'authenticated')
    group by 1, 2
    order by 1, 2;

   The falsification test for privacy.html:61 needs two real accounts and a
   browser console, not the dashboard: signed in as A, `select * from profiles`
   must return exactly one row, A's. If it returns two, the sentence on the
   privacy page is false and this file is not what the database has. */
