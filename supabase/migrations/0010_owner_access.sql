/* ==========================================================================
   0010  ·  the owner is entitled by being the owner
   ==========================================================================

   ng_my_access decided access from public.entitlements alone. That made the owner's own account
   an ordinary customer: his access depended on a row somebody had written by hand, and a manual
   row with no code behind it and no note is exactly the kind of thing that becomes a mystery
   later. Removing that row would have locked him out of his own product, which is a worse bug
   than the one it fixed.

   So ownership is checked first, before the table is read. The owner is entitled with no row at
   all: state 'entitled', plan 'owner', nothing to expire. Everything that reads access treats it
   like any other entitlement, and the pay page shows him the buyer's view rather than a refusal,
   because a page that tells him he already has access is correct and useless when what he asked
   for was to look at the flow.
   ========================================================================== */

begin;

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

  /* the owner, before any row is read: he cannot lose access to his own site because a table is
     empty or a hand-written row was tidied away */
  if public.ng_is_owner() then
    return jsonb_build_object('state', 'entitled', 'plan', 'owner', 'expires_at', null,
                              'days_left', null, 'expired', false, 'owner', true);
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
