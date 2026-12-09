-- NurseGulf - lifetime access codes: sixteen characters, single use, no expiry, bound on redemption.
--
-- Run once in the Supabase dashboard -> SQL Editor -> New query. Safe to run again: every
-- statement is idempotent, and re-running never touches a code that already exists.
--
-- WHY A NEW TABLE. An earlier eight-character table (public.redeem_codes) and its function
-- (public.redeem_code) are already in this project. This migration does not change them: it adds
-- the sixteen-character system beside them and then takes the old function's execute grant away,
-- so no client can spend an old code by accident. Nothing ever sent an old code to anyone.
--
-- THE SPECIFICATION, in the schema itself:
--   * sixteen characters, letters and digits, in four groups of four (XXXX-XXXX-XXXX-XXXX);
--   * single use - a code is spent by exactly one account;
--   * NO EXPIRY - there is no expiry column, on purpose. A code minted today works in a hundred
--     years. Do not add one;
--   * bound on redemption - the account that spends it owns it for good. The same code on a
--     second device, or on a second account, is refused, not transferred;
--   * issued only by the owner, through ng_mint_lifetime_code(), which returns the code once.
--
-- The alphabet leaves out I, L, O and U (Crockford base32), so a code read off a phone screen and
-- typed by hand does not become a different code. Typed I, L and O are read back as 1, 1 and 0.

begin;

/* gen_random_bytes lives here on Supabase. Harmless if it is already installed. */
create extension if not exists pgcrypto with schema extensions;

/* The entitlement row this function writes carries an end date. Lifetime leaves it null, which is
   exactly what lifetime means; the subscription work later puts a date in it. Added here rather
   than assumed, because the column did not exist in this project and a function that names a
   missing column only fails the day somebody redeems a code. */
alter table public.entitlements add column if not exists expires_at timestamptz;
alter table public.entitlements add column if not exists term text;

/* --------------------------------------------------------------- the table */

create table if not exists public.lifetime_codes (
  id          uuid primary key default gen_random_uuid(),
  code        text not null,
  minted_at   timestamptz not null default now(),
  minted_note text,
  redeemed_by uuid references auth.users (id) on delete set null,
  redeemed_at timestamptz,
  revoked_at  timestamptz,
  constraint lifetime_codes_shape check (code ~ '^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$')
);

comment on table public.lifetime_codes is
  'Lifetime access codes. Sixteen characters, single use, no expiry by design, bound to the account that redeems them. Minted only by ng_mint_lifetime_code().';
comment on column public.lifetime_codes.redeemed_by is
  'The account that spent the code. Set once and never changed: a code cannot be moved to another account.';
comment on column public.lifetime_codes.revoked_at is
  'Set by hand if a code has to be withdrawn before it is used. A revoked code redeems as revoked, not as not-found.';

create unique index if not exists lifetime_codes_code_key on public.lifetime_codes (code);
create index if not exists lifetime_codes_redeemed_idx on public.lifetime_codes (redeemed_by)
  where redeemed_by is not null;

/* No policy and no grant: no visitor can read this table, not even their own row. The only way in
   is through the two functions below, which run as the table owner. */
alter table public.lifetime_codes enable row level security;
revoke all on table public.lifetime_codes from anon, authenticated;

/* ----------------------------------------------------------- normalising */

/* One place that decides what a typed code means. Uppercases, drops everything that is not a letter
   or a digit, folds the three letters that are not in the alphabet onto the digit they look like,
   and puts the dashes back. Returns null unless it is exactly sixteen characters. */
create or replace function public.ng_lc_normalize(p_raw text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v text;
begin
  v := upper(coalesce(p_raw, ''));
  v := regexp_replace(v, '[^0-9A-Z]', '', 'g');
  v := translate(v, 'ILO', '110');
  if length(v) <> 16 then
    return null;
  end if;
  return substr(v, 1, 4) || '-' || substr(v, 5, 4) || '-' || substr(v, 9, 4) || '-' || substr(v, 13, 4);
end $$;

comment on function public.ng_lc_normalize(text) is
  'The one reading of a typed activation code: uppercase, letters and digits only, I/L/O read as 1/1/0, regrouped in fours. Null unless it is sixteen characters.';

/* ---------------------------------------------------------------- minting */

/* The owner's mint. Refuses everybody else, whichever way it is called:
   - from the SQL editor, where session_user is postgres and there is no JWT;
   - from the site, where the JWT carries the signed-in address.
   It returns the plain code ONCE. The table keeps it, but no client can read the table, so this is
   the only moment the code is on screen. */
create or replace function public.ng_mint_lifetime_code(p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  alphabet text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  claims   jsonb;
  who      text;
  bytes    bytea;
  raw      text;
  made     text;
  i        int;
  tries    int := 0;
  new_id   uuid;
begin
  /* current_user inside a security definer function is the function's owner, so it cannot tell us
     who called. session_user does: postgres in the SQL editor, authenticator over the API. */
  if session_user not in ('postgres', 'supabase_admin', 'service_role') then
    begin
      claims := current_setting('request.jwt.claims', true)::jsonb;
    exception when others then
      claims := null;
    end;
    who := lower(coalesce(claims ->> 'email', ''));
    if who <> 'apdullahhassan8@gmail.com' then
      raise exception 'only the owner may mint activation codes' using errcode = '42501';
    end if;
  end if;

  loop
    tries := tries + 1;
    bytes := extensions.gen_random_bytes(16);
    raw := '';
    for i in 0..15 loop
      raw := raw || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
    end loop;
    made := substr(raw, 1, 4) || '-' || substr(raw, 5, 4) || '-' || substr(raw, 9, 4) || '-' || substr(raw, 13, 4);
    exit when not exists (select 1 from public.lifetime_codes c where c.code = made);
    if tries >= 8 then
      raise exception 'could not mint a unique code in 8 tries';
    end if;
  end loop;

  insert into public.lifetime_codes (code, minted_note)
  values (made, nullif(btrim(coalesce(p_note, '')), ''))
  returning id into new_id;

  return jsonb_build_object('ok', true, 'id', new_id, 'code', made, 'minted_at', now());
end $$;

revoke all on function public.ng_mint_lifetime_code(text) from public, anon;
grant execute on function public.ng_mint_lifetime_code(text) to authenticated;

/* --------------------------------------------------------------- redeeming */

/* What the site calls. The grant happens here and nowhere else.
   Returns { ok:true, reason:'activated' | 'already', plan:'lifetime' } or
           { ok:false, reason:'signed_out' | 'not_found' | 'used' | 'revoked' }.
   'used' is the answer when the code belongs to somebody else: it is the same answer on a second
   device and on a second account, because the code is bound to the account, not the device. */
create or replace function public.redeem_lifetime_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid   uuid := auth.uid();
  want  text := public.ng_lc_normalize(p_code);
  hit   public.lifetime_codes;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'reason', 'signed_out');
  end if;
  if want is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  select * into hit from public.lifetime_codes c where c.code = want for update;
  if hit.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if hit.revoked_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'revoked');
  end if;

  if hit.redeemed_by is not null then
    if hit.redeemed_by = uid then
      return jsonb_build_object('ok', true, 'reason', 'already', 'plan', 'lifetime');
    end if;
    return jsonb_build_object('ok', false, 'reason', 'used');
  end if;

  /* The grant goes in FIRST and the code is marked second, in the same transaction. If the grant
     fails, the whole call rolls back and the code is still unspent: a burned code with no access
     behind it is the one outcome this order exists to prevent. */
  insert into public.entitlements (user_id, plan, granted_at, source, code_id, expires_at)
  values (uid, 'lifetime', now(), 'code', hit.id, null)
  on conflict (user_id) do update
     set plan       = 'lifetime',
         granted_at = least(public.entitlements.granted_at, now()),
         expires_at = null,
         source     = 'code',
         code_id    = excluded.code_id;

  update public.lifetime_codes
     set redeemed_by = uid, redeemed_at = now()
   where id = hit.id and redeemed_by is null;

  /* A code from the owner is a person he has vouched for, so it also settles the account's
     verification. Never lowered, only set. */
  update public.profiles set verified_at = coalesce(verified_at, now()) where id = uid;

  return jsonb_build_object('ok', true, 'reason', 'activated', 'plan', 'lifetime');
end $$;

revoke all on function public.redeem_lifetime_code(text) from public, anon;
grant execute on function public.redeem_lifetime_code(text) to authenticated;

/* ----------------------------------------------------------------- ledger */

/* What the owner's page lists. Codes come back MASKED: the full code exists in the mint response
   and nowhere else, which is what "shown once" means. For a break-glass look at a full code, the
   dashboard query in supabase/admin-queries.sql reads the table directly. */
create or replace function public.ng_lifetime_ledger()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  claims jsonb;
  who    text;
begin
  if session_user not in ('postgres', 'supabase_admin', 'service_role') then
    begin
      claims := current_setting('request.jwt.claims', true)::jsonb;
    exception when others then
      claims := null;
    end;
    who := lower(coalesce(claims ->> 'email', ''));
    if who <> 'apdullahhassan8@gmail.com' then
      raise exception 'only the owner may read the code ledger' using errcode = '42501';
    end if;
  end if;

  return coalesce((
    select jsonb_agg(row order by row ->> 'minted_at' desc)
      from (
        select jsonb_build_object(
                 'id',         c.id,
                 'code',       substr(c.code, 1, 4) || '-****-****-' || right(c.code, 4),
                 'note',       c.minted_note,
                 'minted_at',  c.minted_at,
                 'redeemed_at', c.redeemed_at,
                 'revoked_at', c.revoked_at,
                 'email',      p.email
               ) as row
          from public.lifetime_codes c
          left join public.profiles p on p.id = c.redeemed_by
      ) s
  ), '[]'::jsonb);
end $$;

revoke all on function public.ng_lifetime_ledger() from public, anon;
grant execute on function public.ng_lifetime_ledger() to authenticated;

/* ------------------------------------------------ retire the old 8-character path */

/* Nothing ever sent an old code, and the site no longer calls this function. Taking the grant away
   means an old code cannot be spent even by a client that still asks for it. The table and the
   function stay, untouched, so the record is intact. */
do $$
begin
  execute 'revoke execute on function public.redeem_code(text) from authenticated, anon, public';
exception when others then
  raise notice 'no old redeem_code(text) to revoke: %', sqlerrm;
end $$;

commit;

-- After this, the codes the email carries can be seeded. The one minted on 9 December 2026 for the
-- owner's test send is in the delivery bundle: 06-ledger/seed-this-code.sql.
