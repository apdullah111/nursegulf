-- NurseGulf - the seven-day trial, with no card anywhere in it.
--
-- What this creates:
--   1. ng_start_trial()  - a signed-in account starts seven days once, for itself.
--   2. ng_my_access()    - what the site reads to decide what is open, and for how long.
--
-- What it deliberately does not create:
--   - any card field, card token, provider reference or form that posts card data. There is no
--     column here for a card and no plan to add one.
--   - a scheduled charge. The trial ends by expiry and the account drops back to visitor; nothing
--     is taken, nothing is renewed, and there is nothing to cancel.
--
-- One trial per account, enforced by the row itself: entitlements has one row per user, so a
-- second call finds a row and refuses. A paid or lifetime row is never overwritten by a trial.

begin;

/* ------------------------------------------------------------------ start trial */
create or replace function public.ng_start_trial()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid    uuid := auth.uid();
  hit    public.entitlements;
  ending timestamptz;
begin
  if uid is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;

  select * into hit from public.entitlements where user_id = uid;
  if found then
    /* Anything already granted wins. A trial never downgrades a paying account, and a second
       trial is not a thing. */
    return jsonb_build_object(
      'ok', false,
      'reason', case
                  when hit.plan = 'trial' then 'already_trial'
                  when hit.expires_at is null then 'lifetime'
                  else 'already_entitled'
                end,
      'plan', hit.plan,
      'expires_at', hit.expires_at);
  end if;

  ending := now() + interval '7 days';

  insert into public.entitlements (user_id, plan, granted_at, source, expires_at)
  values (uid, 'trial', now(), 'trial', ending);

  return jsonb_build_object('ok', true, 'reason', 'started', 'plan', 'trial', 'expires_at', ending);
end $$;

revoke all on function public.ng_start_trial() from public, anon;
grant execute on function public.ng_start_trial() to authenticated;

/* --------------------------------------------------------------- what is open */
/* The single read the site makes. An expired trial reads as visitor without deleting the row, so
   the record of the trial stays and nobody can start a second one by waiting. */
create or replace function public.ng_my_access()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  hit public.entitlements;
begin
  if uid is null then
    return jsonb_build_object('state', 'visitor', 'plan', null, 'expires_at', null, 'days_left', null);
  end if;

  select * into hit from public.entitlements where user_id = uid;
  if not found then
    return jsonb_build_object('state', 'visitor', 'plan', null, 'expires_at', null, 'days_left', null);
  end if;

  if hit.expires_at is not null and hit.expires_at <= now() then
    return jsonb_build_object('state', 'visitor', 'plan', hit.plan, 'expires_at', hit.expires_at,
                              'days_left', 0, 'expired', true);
  end if;

  return jsonb_build_object(
    'state', 'entitled',
    'plan', hit.plan,
    'expires_at', hit.expires_at,
    'days_left', case when hit.expires_at is null then null
                      else greatest(0, ceil(extract(epoch from (hit.expires_at - now())) / 86400.0))::int end,
    'expired', false);
end $$;

revoke all on function public.ng_my_access() from public, anon;
grant execute on function public.ng_my_access() to authenticated;

commit;
