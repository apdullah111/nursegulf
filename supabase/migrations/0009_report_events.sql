-- NurseGulf - who took a copy of a report, and when.
--
-- The report page is behind a session, so a print can be attributed to an account. That is the
-- difference between a real alert and a local event that only the person printing ever sees: this
-- writes the account and the time to the database, and the owner reads it from the queue.
--
-- It records the fact, not the content: which account, what they did (opened or printed), and when.
-- No page text, no marks, nothing about the patient or the item.

begin;

create table if not exists public.report_events (
  id       bigserial primary key,
  user_id  uuid not null references auth.users (id) on delete cascade,
  kind     text not null check (kind in ('open', 'print')),
  plan     text,
  at       timestamptz not null default now()
);

create index if not exists report_events_recent on public.report_events (at desc);

alter table public.report_events enable row level security;
/* no client policies at all: written only by the function below, read only by the owner through it */

/* The page calls this. A signed-out caller has nothing to record, so it is refused rather than
   quietly dropped: an event with no account is not an alert. */
create or replace function public.ng_report_event(p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid  uuid := auth.uid();
  what text := lower(coalesce(p_kind, ''));
  plan text;
begin
  if uid is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if what not in ('open', 'print') then
    raise exception 'unknown report event' using errcode = '22023';
  end if;

  select e.plan into plan from public.entitlements e where e.user_id = uid;

  insert into public.report_events (user_id, kind, plan) values (uid, what, plan);

  return jsonb_build_object('ok', true, 'kind', what);
end $$;

revoke all on function public.ng_report_event(text) from public, anon;
grant execute on function public.ng_report_event(text) to authenticated;

/* What the owner reads. Last fifty, newest first, with the account attached. */
create or replace function public.ng_report_events()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.ng_is_owner() then
    raise exception 'only the owner may read the report events' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(row order by at desc)
      from (
        select jsonb_build_object(
                 'email', p.email,
                 'full_name', p.full_name,
                 'kind', e.kind,
                 'plan', e.plan,
                 'at', e.at) as row,
               e.at
          from public.report_events e
          left join public.profiles p on p.id = e.user_id
         order by e.at desc
         limit 50
      ) s
  ), '[]'::jsonb);
end $$;

revoke all on function public.ng_report_events() from public, anon;
grant execute on function public.ng_report_events() to authenticated;

commit;
