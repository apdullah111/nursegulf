-- NurseGulf accounts - manual verification codes, progress, verified flag
--
-- Run once in the Supabase dashboard -> SQL Editor -> New query. Safe to run
-- again: every statement is idempotent.
--
-- Why this exists: the site is static, so it cannot send email itself. A code
-- is generated here, stored here, and read by the administrator, who sends it
-- by hand from the NurseGulf mailbox. The browser can ask for a code and can
-- submit one, but it can never read the table: no policy grants it, and the
-- table is revoked from anon and authenticated.

begin;

/* ------------------------------------------------------------ verified flag */

alter table public.profiles add column if not exists verified_at timestamptz;

comment on column public.profiles.verified_at is
  'Set when the emailed code was entered correctly, or by the administrator. Null means the account is still waiting.';

/* Nobody but the code functions (which run as the table owner) may set it, so
   a signed-in visitor cannot mark themselves verified through the API. */
create or replace function public.ng_guard_verified() returns trigger
language plpgsql security invoker set search_path = public, pg_temp as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.verified_at := null;
    else
      new.verified_at := old.verified_at;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard_verified on public.profiles;
create trigger profiles_guard_verified
  before insert or update on public.profiles
  for each row execute function public.ng_guard_verified();

/* ------------------------------------------------------------------- codes */

create table if not exists public.signup_codes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  email       text not null,
  code        text not null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  consumed_at timestamptz,
  attempts    int not null default 0,
  constraint signup_codes_code_format check (code ~ '^[0-9]{6}$')
);

create index if not exists signup_codes_user_idx
  on public.signup_codes (user_id, created_at desc);

comment on table public.signup_codes is
  'One row per verification code. The administrator reads the newest unconsumed row and sends it by hand.';

alter table public.signup_codes enable row level security;
revoke all on table public.signup_codes from anon, authenticated;

/* Ask for a code. The caller must be signed in; the code is tied to their own
   account, so one visitor cannot generate a code for another. */
create or replace function public.ng_request_code()
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid     uuid := auth.uid();
  em      text;
  recent  timestamptz;
  fresh   timestamptz;
  digits  text;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'reason', 'not_signed_in');
  end if;

  if exists (select 1 from public.profiles p where p.id = uid and p.verified_at is not null) then
    return jsonb_build_object('ok', true, 'already', true);
  end if;

  select u.email into em from auth.users u where u.id = uid;

  /* One new code per minute at most, so a reload loop cannot fill the table
     with codes the administrator has to read. */
  select max(c.created_at) into recent
    from public.signup_codes c
   where c.user_id = uid and c.consumed_at is null;
  if recent is not null and recent > now() - interval '60 seconds' then
    return jsonb_build_object('ok', true, 'throttled', true);
  end if;

  /* A new code replaces any earlier one, so only one is ever live. */
  update public.signup_codes set consumed_at = now()
   where user_id = uid and consumed_at is null;

  digits := lpad(((floor(random() * 900000) + 100000)::int)::text, 6, '0');
  fresh := now() + interval '24 hours';

  insert into public.signup_codes (user_id, email, code, expires_at)
  values (uid, coalesce(em, ''), digits, fresh);

  return jsonb_build_object('ok', true, 'expires_at', fresh);
end $$;

revoke all on function public.ng_request_code() from public, anon;
grant execute on function public.ng_request_code() to authenticated;

/* Submit a code. Single use, 24 hours, eight wrong tries then a fresh code is
   needed. */
create or replace function public.ng_verify_code(p_code text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid  uuid := auth.uid();
  live public.signup_codes;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'reason', 'not_signed_in');
  end if;

  if exists (select 1 from public.profiles p where p.id = uid and p.verified_at is not null) then
    return jsonb_build_object('ok', true, 'already', true);
  end if;

  select * into live
    from public.signup_codes
   where user_id = uid and consumed_at is null
   order by created_at desc
   limit 1;

  if live.id is null then
    return jsonb_build_object('ok', false, 'reason', 'no_code');
  end if;
  if live.expires_at <= now() then
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;
  if live.attempts >= 8 then
    return jsonb_build_object('ok', false, 'reason', 'too_many');
  end if;

  update public.signup_codes set attempts = attempts + 1 where id = live.id;

  if regexp_replace(coalesce(p_code, ''), '\s', '', 'g') = live.code then
    update public.signup_codes set consumed_at = now() where id = live.id;
    update public.profiles set verified_at = now() where id = uid;
    return jsonb_build_object('ok', true);
  end if;

  return jsonb_build_object('ok', false, 'reason', 'wrong',
                            'left', greatest(0, 7 - live.attempts));
end $$;

revoke all on function public.ng_verify_code(text) from public, anon;
grant execute on function public.ng_verify_code(text) to authenticated;

/* ---------------------------------------------------------------- progress */

create table if not exists public.progress (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint progress_size check (pg_column_size(data) < 1048576)
);

comment on table public.progress is
  'Per-account copy of the practice store (answers, mocks, mistakes), so progress follows the person to a new device.';

alter table public.progress enable row level security;
revoke all on table public.progress from anon;
grant select, insert, update on table public.progress to authenticated;

drop policy if exists "read own progress" on public.progress;
create policy "read own progress" on public.progress
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "create own progress" on public.progress;
create policy "create own progress" on public.progress
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "update own progress" on public.progress;
create policy "update own progress" on public.progress
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

/* ------------------------------------------------------------ entitlements */

/* The redeem side owns the function that writes here. This is only the table
   and its read policy: an account can read its own row, and no client can
   write to it at all. */

create table if not exists public.entitlements (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  plan       text not null,
  granted_at timestamptz not null default now(),
  source     text,
  code_id    uuid,
  note       text
);

comment on table public.entitlements is
  'What an account is entitled to. Written only by the redeem function; readable by its owner.';

alter table public.entitlements enable row level security;
revoke all on table public.entitlements from anon, authenticated;
grant select on table public.entitlements to authenticated;

drop policy if exists "read own entitlement" on public.entitlements;
create policy "read own entitlement" on public.entitlements
  for select to authenticated using (auth.uid() = user_id);

commit;
