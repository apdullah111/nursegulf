-- 0004: an account is usable the moment it is signed up
--
-- Run once in the Supabase dashboard -> SQL Editor -> New query. Safe to run
-- again: both statements are idempotent.
--
-- Why this exists: 0002 tied "verified" to a hand-sent code, and its trigger
-- forces verified_at to null on every client insert, so only the code function
-- could set it. The owner removed the code step on 8 Dec 2026, so an account
-- that is signed up has nothing left to wait for. Without this change every
-- new signup reads as "waiting" in supabase/admin-queries.sql for ever.
--
-- What changes:
--   1. public.ng_guard_verified() now stamps verified_at at creation (coalesce
--      of whatever the inserting code set, otherwise now()) and keeps the old
--      value on update, so a client can neither forge nor clear it later. It
--      becomes security definer because it no longer makes a decision from the
--      caller's role, and it must fire the same way for the profile row created
--      by the auth trigger and for the row the browser upserts.
--   2. One backfill: every existing profile with a null verified_at gets the
--      single timestamp below. That backfill hit 13 rows, not the one row this
--      header first claimed: two of them were the rows the admin query counts as
--      waiting, and the other 11 were profile rows whose email is null, which
--      that query cannot see because a null never satisfies `not in (...)`.
--      The header said one because it counted what the query reported rather
--      than what the statement matched. The statement is the record.
--
-- What does not change:
--   - the signup_codes table, ng_request_code() and ng_verify_code() stay
--     exactly as they are, unused, for the day a real sender exists;
--   - profiles, progress, entitlements and every policy are untouched;
--   - no row is deleted and no column is added or dropped.
--
-- How it reverts (both statements, in this order):
--   begin;
--   update public.profiles set verified_at = null
--    where verified_at = '2026-12-08 16:00:00+00';
--   create or replace function public.ng_guard_verified() returns trigger
--   language plpgsql security invoker set search_path = public, pg_temp as $$
--   begin
--     if current_user in ('anon', 'authenticated') then
--       if tg_op = 'INSERT' then new.verified_at := null;
--       else new.verified_at := old.verified_at; end if;
--     end if;
--     return new;
--   end $$;
--   commit;
-- The backfill is reversible exactly because it writes one recorded timestamp
-- rather than now(): nothing else in the table carries that value.

begin;

create or replace function public.ng_guard_verified() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    /* An account is usable as soon as it exists: no code verifies it now. */
    new.verified_at := coalesce(new.verified_at, now());
  else
    /* A signed-in visitor cannot mark themselves verified later, and cannot
       clear the mark either. Only the dashboard changes this column. */
    new.verified_at := coalesce(old.verified_at, new.verified_at);
  end if;
  return new;
end $$;

comment on function public.ng_guard_verified() is
  'Stamps verified_at when a profile row is created and keeps it immutable afterwards. Codes no longer verify accounts (0004, 8 Dec 2026).';

drop trigger if exists profiles_guard_verified on public.profiles;
create trigger profiles_guard_verified
  before insert or update on public.profiles
  for each row execute function public.ng_guard_verified();

update public.profiles
   set verified_at = '2026-12-08 16:00:00+00'
 where verified_at is null;

commit;
