-- 0003: a person can delete their own rows
--
-- Before this, the account layer could read and write a person's rows but not
-- remove them, so the honest answer to "delete my data" was that someone had
-- to do it by hand in the dashboard. That is not an answer once there is a
-- real user.
--
-- What this adds: a person may delete their own progress and their own profile
-- row. What it does not add: the login itself lives in auth.users, which a
-- browser cannot touch by design; removing the account is an admin action, and
-- the query for it is in supabase/admin-queries.sql.
--
-- Safe to run more than once.

begin;

-- ------------------------------------------------------------------ progress
drop policy if exists "delete own progress" on public.progress;
create policy "delete own progress" on public.progress
  for delete using (auth.uid() = user_id);

grant delete on table public.progress to authenticated;

-- ------------------------------------------------------------------ profiles
-- Deleting the profile does not delete the login, and the account layer
-- recreates the profile from the login's stored metadata on the next sign-in.
-- So this lets a person clear the row the site shows and counts, while the
-- login itself still needs the dashboard to remove. Both facts are true and
-- the copy that offers deletion should say so.
drop policy if exists "delete own profile" on public.profiles;
create policy "delete own profile" on public.profiles
  for delete using (auth.uid() = id);

grant delete on table public.profiles to authenticated;

-- ---------------------------------------------------------------- entitlements
-- No delete policy on purpose. A plan is issued by the site, not owned by the
-- person: letting a client delete it would let someone erase a paid plan and
-- then ask for it again. If a person asks to have their plan data removed, the
-- account deletion below is the path, and it removes the row with the account.

-- --------------------------------------------------------------- signup_codes
-- Nothing to do: the table is revoked from anon and authenticated entirely.
-- Codes are created and consumed only by ng_request_code() and
-- ng_verify_code(), and the verified account keeps no code rows.

-- -------------------------------------------------------- one call for a button
-- A future "delete my data" control calls this and gets both rows removed in
-- one round trip, as the signed-in user, with no service role involved.
create or replace function public.ng_delete_my_data()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  removed_progress int := 0;
  removed_profile int := 0;
begin
  if uid is null then
    raise exception 'not signed in';
  end if;

  delete from public.progress where user_id = uid;
  get diagnostics removed_progress = row_count;

  delete from public.profiles where id = uid;
  get diagnostics removed_profile = row_count;

  return json_build_object(
    'progress', removed_progress,
    'profile', removed_profile,
    'note', 'the login itself remains; removing it needs the dashboard'
  );
end;
$$;

revoke all on function public.ng_delete_my_data() from public, anon;
grant execute on function public.ng_delete_my_data() to authenticated;

commit;
