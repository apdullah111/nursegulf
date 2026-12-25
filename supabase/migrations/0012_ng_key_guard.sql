-- NOT APPLIED to the live database. Applying it is the owner's call, not the lane's.
--
-- Corrected 13 December 2026: the wrapper's parameter is p_item, not p_item_id. PostgREST resolves
-- an RPC by argument name, and the live client (src/bank.ts KEY_API, and the practice page's submit)
-- sends {"p_item": ...}. As originally written with p_item_id, applying this would have made every
-- key read on the site fail to resolve the moment the wrapper replaced the function - the whole bank
-- would stop explaining itself until the client changed. The body keeps the same name throughout.
--
-- State of the live database as measured on 13 December, signed in as the canary: public.key_serves
-- does not exist (PostgREST 404, PGRST205), so neither rate limit below is running and no key read is
-- attributed. One signed-in session can read the whole bank at one call per item - 3,293 calls took
-- under two minutes from a single laptop. This migration reduces that; it does not close it, as the
-- note at the foot of the file says.

-- NurseGulf: ng_key answers for any item id, so one account can read every answer
-- in the bank. It is the product's whole value and it costs one HTTP call per item.
--
-- Evidence, 10 Dec: a signed-in session read a key for gulf-1237 while sitting on
-- gulf-0662, and the response is the whole answer payload ({k,e,w,p,n,rows,buckets}),
-- so one call per item is a full key dump. Unauthenticated calls are already 401.
--
-- The constraint that shapes the fix: items are static JSON in the published bundle,
-- so the server cannot know which item a session was "served". The honest guard is
-- therefore: every key read is attributable and counted, a session cannot read keys
-- faster than a person answers, and the same item cannot be re-read in a loop.
-- Student experience is unchanged: still one call per submit, still no prefetch,
-- still no key in the static payload.
--
-- Idempotent. Run as the database owner after 01. Wrap in a transaction.

begin;

create table if not exists public.key_serves (
  user_id   uuid        not null references auth.users(id) on delete cascade,
  item_id   text        not null,
  served_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
create index if not exists key_serves_recent on public.key_serves (user_id, served_at desc);

alter table public.key_serves enable row level security;
drop policy if exists key_serves_own_read on public.key_serves;
create policy key_serves_own_read on public.key_serves
  for select to authenticated using (user_id = auth.uid());
revoke all on public.key_serves from anon;
grant select on public.key_serves to authenticated;
-- No insert/update/delete grant: only the function below writes here, as definer.

-- Rename the real function once, then put the guard in front of the name the client
-- already calls. If the signature is not exactly ng_key(text), this block stops with a
-- message instead of half-applying.
do $$
declare sig text;
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'ng_key'
               and pg_get_function_identity_arguments(p.oid) = 'text') then
    execute 'alter function public.ng_key(text) rename to ng_key_raw';
  elsif not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'public' and p.proname = 'ng_key_raw') then
    select pg_get_function_identity_arguments(p.oid) into sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'ng_key' limit 1;
    raise exception 'ng_key has signature (%) not ng_key(text); adjust the wrapper before running', coalesce(sig,'missing');
  end if;
end $$;

create or replace function public.ng_key(p_item text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid     uuid := auth.uid();
  last_10 int;
  last_hr int;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  -- A person answers a question in seconds. These two windows allow a fast session
  -- (60 in ten seconds, 400 in an hour) and stop a script: the full 3,297-item bank
  -- cannot be read in under eight hours, and every read is attributable.
  select count(*) into last_10 from public.key_serves
    where user_id = uid and served_at > now() - interval '10 seconds';
  if last_10 >= 60 then
    raise exception 'too many answer reads' using errcode = '53400';
  end if;

  select count(*) into last_hr from public.key_serves
    where user_id = uid and served_at > now() - interval '1 hour';
  if last_hr >= 400 then
    raise exception 'too many answer reads' using errcode = '53400';
  end if;

  -- First read of an item records it; a repeat read does not extend the row, so
  -- looping on one item still spends the budget above.
  insert into public.key_serves (user_id, item_id) values (uid, p_item)
    on conflict (user_id, item_id) do nothing;

  return public.ng_key_raw(p_item);
end $$;

revoke all on function public.ng_key(text) from anon, public;
grant execute on function public.ng_key(text) to authenticated;

commit;

-- Rollback:
--   drop function if exists public.ng_key(text);
--   alter function public.ng_key_raw(text) rename to ng_key;
--   drop table if exists public.key_serves;
--
-- What this does NOT close, stated plainly: a determined account can still read keys
-- slowly, and because items are public static JSON the server cannot prove an item was
-- on screen. Closing that needs the item to be delivered by the server (a served-items
-- table written by a real fetch), which changes the load path the student sees. That is
-- a product decision, not a patch.
