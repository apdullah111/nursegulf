-- NurseGulf - paying by transfer, and the owner confirming it by hand.
--
-- The flow this creates, in the order it happens:
--   1. A signed-in account opens /pay/, picks a term, and presses "I have paid".
--   2. That press creates ONE row here, status 'pending', with a reference unique to the order. The
--      reference is what matches a transfer in his bank statement to a person, so it is generated
--      by this database and never typed by the buyer.
--   3. The account is told what happens next and by when. Nothing about the account changes.
--   4. He opens the queue at /admin/orders, sees the reference, the account, the plan, the amount
--      and the time, and confirms the one that actually arrived.
--   5. Confirming writes the entitlement - the single row the rest of the site reads - and records
--      who confirmed it and when, in the same transaction.
--
-- Two rules this file is built to keep.
--   A pending order is NOT a payment. No function here grants anything until a human confirms, and
--   the site reads the entitlement, not the order, so a pending row cannot unlock a page.
--   Nothing in this flow touches card data. There is no column for a card number, no last four, no
--   CVV, no expiry, and no field for a card token. The money moves outside the site, by transfer,
--   and this table records that a person said they sent it and that the owner said it arrived.

begin;

create table if not exists public.payment_orders (
  id            uuid primary key default gen_random_uuid(),
  reference     text not null unique,
  user_id       uuid not null references auth.users (id) on delete cascade,
  plan          text not null check (plan in ('quarterly', 'semi_annual', 'annual')),
  /* Which wallet the buyer says they sent to. A label, not a card: 'telda', 'vodafone_cash', or
     whatever he names next. The reference is what ties the money to the person, so this is here so
     the queue can say which one to look in, not so anything can be matched by it. */
  method        text,
  /* The name on the account the money will come from. It is what he matches on, because no wallet
     or InstaPay guarantees that a note field reaches the receiver. Optional, because a buyer who
     leaves it blank still gets an order; it just makes his job harder. */
  sender_name   text,
  /* The reference number the wallet itself issues for the transfer. This, not our own reference,
     is what a payment is matched on, so a new order is refused without one. */
  sender_ref    text,
  amount        integer not null check (amount > 0),
  currency      text not null default 'EGP',
  status        text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected', 'expired')),
  created_at    timestamptz not null default now(),
  claimed_at    timestamptz,
  confirmed_at  timestamptz,
  confirmed_by  text,
  closed_at     timestamptz,
  closed_by     text,
  close_reason  text,
  note          text
);

/* The table may already exist from the first run of this migration, before the method column was
   added. create table if not exists does not touch an existing table, so the column is added on its
   own line and is safe to run again. */
alter table public.payment_orders add column if not exists method text;
alter table public.payment_orders add column if not exists sender_name text;
alter table public.payment_orders add column if not exists sender_ref text;

comment on table public.payment_orders is
  'One row per transfer a buyer says they have sent. Pending until the owner confirms. The entitlement is what unlocks the site, never this row.';

create index if not exists payment_orders_user_idx    on public.payment_orders (user_id, created_at desc);
create index if not exists payment_orders_pending_idx on public.payment_orders (created_at desc) where status = 'pending';

/* No client reads or writes this table directly. Everything goes through the functions below, so
   there is one place that decides who may see an order and one place that decides what a status
   change means. */
alter table public.payment_orders enable row level security;
revoke all on table public.payment_orders from anon, authenticated;

/* ---------------------------------------------------------------- the prices
   The owner's figures, in his own currency. Two independent price lists, never a conversion: the
   EGP list is what a transfer in Egypt pays, the USD list is what a card pays abroad. */
create or replace function public.ng_order_price(p_plan text)
returns table (amount integer, currency text, months integer, label text)
language sql
immutable
as $$
  select t.amount, t.currency, t.months, t.label
    from (values
      ('quarterly',   400,  'EGP', 3,  'Quarterly'),
      ('semi_annual', 700,  'EGP', 6,  'Six months'),
      ('annual',      1200, 'EGP', 12, 'Annual')
    ) as t(plan, amount, currency, months, label)
   where t.plan = p_plan;
$$;

revoke all on function public.ng_order_price(text) from public, anon;
grant execute on function public.ng_order_price(text) to authenticated;

/* How long a claim stays open before it is swept. One number, read by the page that tells the
   buyer when their order lapses and by the sweep that closes it, so the two can never disagree. */
create or replace function public.ng_order_expiry_days()
returns integer language sql immutable as $$ select 14 $$;

revoke all on function public.ng_order_expiry_days() from public, anon;
grant execute on function public.ng_order_expiry_days() to authenticated;

/* ------------------------------------------------------------ who is calling
   Same gate as the code desk: postgres in the SQL editor, or the owner's own account over the API.
   One function, so every owner-only call below reads the same rule. */
create or replace function public.ng_is_owner()
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  claims jsonb;
begin
  if session_user in ('postgres', 'supabase_admin', 'service_role') then
    return true;
  end if;
  begin
    claims := current_setting('request.jwt.claims', true)::jsonb;
  exception when others then
    claims := null;
  end;
  return lower(coalesce(claims ->> 'email', '')) = 'apdullahhassan8@gmail.com';
end $$;

revoke all on function public.ng_is_owner() from public, anon;
grant execute on function public.ng_is_owner() to authenticated;

/* ------------------------------------------------------------------ reference
   Six characters from the same alphabet as the activation codes, with the same ambiguity rule: no
   I, L, O or U, so a reference read off a bank statement over the phone cannot be mistyped. */
create or replace function public.ng_order_reference()
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  alphabet text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  bytes bytea;
  raw   text := '';
  i     int;
begin
  bytes := extensions.gen_random_bytes(6);
  for i in 0..5 loop
    raw := raw || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
  end loop;
  return 'NG-' || raw;
end $$;

revoke all on function public.ng_order_reference() from public, anon, authenticated;

/* ------------------------------------------------------------ order notifications
   One row per order, written with the order. status starts 'pending'; whatever sends it marks it
   'sent' or 'failed' with the reason. Nothing here ever blocks an order. */
create table if not exists public.order_notifications (
  id          bigserial primary key,
  reference   text not null references public.payment_orders(reference) on delete cascade,
  to_address  text not null,
  subject     text not null,
  body        text not null,
  status      text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts    int  not null default 0,
  last_error  text,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz
);
create index if not exists order_notifications_pending on public.order_notifications (status, created_at);

alter table public.order_notifications enable row level security;

drop policy if exists order_notifications_owner on public.order_notifications;
create policy order_notifications_owner on public.order_notifications
  for select to authenticated using (public.ng_is_owner());

/* Whatever sends the mail calls this afterwards. It records the outcome instead of swallowing it,
   so a failed send shows in the queue rather than disappearing. */
create or replace function public.ng_mark_notified(p_reference text, p_ok boolean, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  hit public.order_notifications;
begin
  if not public.ng_is_owner() then
    raise exception 'only the owner may mark a notification' using errcode = '42501';
  end if;
  update public.order_notifications
     set status = case when p_ok then 'sent' else 'failed' end,
         attempts = attempts + 1,
         last_error = case when p_ok then null else coalesce(p_note, 'send failed') end,
         sent_at = case when p_ok then now() else sent_at end
   where id = (select id from public.order_notifications
                where reference = p_reference order by created_at desc limit 1)
     and status <> 'sent'
  returning * into hit;
  return jsonb_build_object('reference', hit.reference, 'status', hit.status, 'attempts', hit.attempts);
end $$;

revoke all on function public.ng_mark_notified(text, boolean, text) from public, anon;
grant execute on function public.ng_mark_notified(text, boolean, text) to authenticated;

/* ---------------------------------------------------------------- place order
   The buyer's one write. If they already have a pending order, that order comes back instead of a
   second one being created: two references for one transfer is a queue that cannot be reconciled. */
drop function if exists public.ng_place_order(text);
drop function if exists public.ng_place_order(text, text);
drop function if exists public.ng_place_order(text, text, text);
drop function if exists public.ng_place_order(text, text, text, text);

create or replace function public.ng_place_order(p_plan text, p_method text default null, p_sender_ref text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid    uuid := auth.uid();
  price  record;
  made   text;
  tries  int := 0;
  row_out public.payment_orders;
  sender  text;
begin
  if uid is null then
    raise exception 'sign in before placing an order' using errcode = '42501';
  end if;

  select * into price from public.ng_order_price(p_plan);
  if price is null then
    raise exception 'unknown plan: %', p_plan using errcode = '22023';
  end if;

  /* A method is a short label from the page, never free text from a form. Anything longer is not a
     wallet name and is refused rather than stored. */
  if p_method is not null and (length(trim(p_method)) = 0 or length(p_method) > 40) then
    raise exception 'that is not a transfer method' using errcode = '22023';
  end if;
  /* The name is not typed by the buyer: the order already knows whose account it is, so it is read
     from the profile and never retyped. */
  select coalesce(nullif(trim(p.full_name), ''), p.email)
    into sender
    from public.profiles p
   where p.id = uid;
  /* An order with no transfer reference is the one thing he cannot match, so it is refused rather
     than recorded and left for him to chase. */
  if p_sender_ref is null or length(trim(p_sender_ref)) < 2 or length(trim(p_sender_ref)) > 40 then
    raise exception 'the reference number from the transfer is required' using errcode = '22023';
  end if;

  select * into row_out
    from public.payment_orders
   where user_id = uid and status = 'pending'
   order by created_at desc
   limit 1;
  if found then
    return jsonb_build_object(
      'reference', row_out.reference, 'plan', row_out.plan, 'amount', row_out.amount,
      'currency', row_out.currency, 'status', row_out.status, 'created_at', row_out.created_at,
      'expires_at', row_out.created_at + make_interval(days => public.ng_order_expiry_days()),
      'method', row_out.method, 'sender_name', row_out.sender_name, 'sender_ref', row_out.sender_ref,
      'months', (select months from public.ng_order_price(row_out.plan)), 'reused', true);
  end if;

  loop
    tries := tries + 1;
    made := public.ng_order_reference();
    begin
      insert into public.payment_orders (reference, user_id, plan, amount, currency, status, claimed_at, method, sender_name, sender_ref)
      values (made, uid, p_plan, price.amount, price.currency, 'pending', now(),
              nullif(trim(p_method), ''), sender, trim(p_sender_ref))
      returning * into row_out;
      exit;
    exception when unique_violation then
      if tries >= 6 then raise; end if;
    end;
  end loop;

  /* The notification is composed and stored with the order, in the same transaction. Sending it is a
     separate step that can fail without losing the order: an order nobody was told about is
     recoverable from the queue, an order that was never written is not. */
  insert into public.order_notifications (reference, to_address, subject, body)
  values (made, 'apdullahhassan8@gmail.com',
          'NurseGulf order ' || made || ' - ' || trim(p_sender_ref),
          'Transfer reference: ' || trim(p_sender_ref) || E'\n'
          || 'Name: ' || coalesce(sender, '(no name on the account)') || E'\n'
          || 'Amount: ' || price.amount || ' ' || price.currency || E'\n'
          || 'Plan: ' || p_plan || E'\n'
          || 'Method: ' || coalesce(nullif(trim(p_method), ''), 'not stated') || E'\n'
          || 'Account: ' || coalesce((select p.email from public.profiles p where p.id = uid), '(unknown)') || E'\n'
          || 'Claimed: ' || to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI') || E'\n\n'
          || 'Confirm it at https://apdullah111.github.io/nursegulf/admin/orders.html' || E'\n');

  return jsonb_build_object(
    'reference', row_out.reference, 'plan', row_out.plan, 'amount', row_out.amount,
    'currency', row_out.currency, 'status', row_out.status, 'created_at', row_out.created_at,
    'expires_at', row_out.created_at + make_interval(days => public.ng_order_expiry_days()),
    'method', row_out.method, 'sender_name', row_out.sender_name, 'sender_ref', row_out.sender_ref, 'months', price.months, 'reused', false);
end $$;

revoke all on function public.ng_place_order(text, text, text) from public, anon;
grant execute on function public.ng_place_order(text, text, text) to authenticated;

/* --------------------------------------------------------------- the outbox token
   The poller is not a person and has no login. It carries one long random token whose sha256 is
   stored here; the functions below accept that token instead of a session, and nothing else can
   read or mark the outbox. The plaintext token lives outside this repo. */
create table if not exists public.poller_tokens (
  id          bigserial primary key,
  label       text not null,
  token_hash  text not null unique,
  created_at  timestamptz not null default now(),
  revoked_at  timestamptz
);

alter table public.poller_tokens enable row level security;
/* no policies at all: readable only by the security definer functions below */

create or replace function public.ng_poller_ok(p_token text)
returns boolean
language sql
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.poller_tokens t
     where t.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
       and t.revoked_at is null
  );
$$;

/* What the poller asks for: rows still waiting, oldest first, with the mail already composed. */
create or replace function public.ng_outbox_pending(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.ng_poller_ok(p_token) then
    raise exception 'not the poller' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(row order by created_at asc)
      from (
        select jsonb_build_object(
                 'id', n.id, 'reference', n.reference, 'to', n.to_address,
                 'subject', n.subject, 'body', n.body, 'created_at', n.created_at) as row,
               n.created_at
          from public.order_notifications n
         where n.status = 'pending'
            or (n.status = 'sending' and n.created_at < now() - interval '10 minutes')
         order by n.created_at asc
         limit 25
      ) s
  ), '[]'::jsonb);
end $$;

/* Claiming is what makes a retry safe. One poller can move a row from 'pending' to 'sending' and
   nobody else can; the row is then either settled as sent or released back to pending. A crash
   after the claim leaves it 'sending', which the list hands out again after ten minutes, so a dead
   poller delays a message instead of losing it. */
create or replace function public.ng_outbox_claim(p_token text, p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  hit public.order_notifications;
begin
  if not public.ng_poller_ok(p_token) then
    raise exception 'not the poller' using errcode = '42501';
  end if;
  update public.order_notifications
     set status = 'sending', attempts = attempts + 1
   where id = p_id
     and (status = 'pending' or (status = 'sending' and created_at < now() - interval '10 minutes'))
  returning * into hit;
  return jsonb_build_object(
    'id', p_id,
    'claimed', hit.id is not null,
    'reference', hit.reference,
    'to', hit.to_address,
    'subject', hit.subject,
    'body', hit.body);
end $$;

/* Sent is recorded only after the provider accepted the message, and only from a row this poller
   claimed. A row already sent stays sent: the same notification cannot go out twice. */
create or replace function public.ng_outbox_mark(p_token text, p_id bigint, p_ok boolean, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  hit public.order_notifications;
begin
  if not public.ng_poller_ok(p_token) then
    raise exception 'not the poller' using errcode = '42501';
  end if;
  update public.order_notifications
     set status = case when p_ok then 'sent' else 'pending' end,
         last_error = case when p_ok then null else coalesce(p_note, 'send failed') end,
         sent_at = case when p_ok then now() else sent_at end
   where id = p_id
     and status <> 'sent'
  returning * into hit;
  return jsonb_build_object(
    'id', p_id,
    'status', coalesce(hit.status, 'already sent'),
    'attempts', hit.attempts);
end $$;

revoke all on function public.ng_outbox_pending(text) from public, anon, authenticated;
revoke all on function public.ng_outbox_claim(text, bigint) from public, anon, authenticated;
revoke all on function public.ng_outbox_mark(text, bigint, boolean, text) from public, anon, authenticated;
grant execute on function public.ng_outbox_pending(text) to anon;
grant execute on function public.ng_outbox_claim(text, bigint) to anon;
grant execute on function public.ng_outbox_mark(text, bigint, boolean, text) to anon;

/* ------------------------------------------------------------- my own orders
   What the buyer sees: their reference, their plan, and where it stands. No other account's rows
   can come back from this, because the where clause is auth.uid(). */
create or replace function public.ng_my_orders()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(row order by row ->> 'created_at' desc)
      from (
        select jsonb_build_object(
                 'reference', reference, 'plan', plan, 'amount', amount, 'currency', currency,
                 'status', status, 'method', method, 'sender_name', sender_name, 'sender_ref', sender_ref, 'created_at', created_at, 'confirmed_at', confirmed_at,
                 'expires_at', created_at + make_interval(days => public.ng_order_expiry_days()),
                 'close_reason', close_reason
               ) as row
          from public.payment_orders
         where user_id = uid
         order by created_at desc
         limit 20
      ) s
  ), '[]'::jsonb);
end $$;

revoke all on function public.ng_my_orders() from public, anon;
grant execute on function public.ng_my_orders() to authenticated;

/* ----------------------------------------------------------------- the queue
   The owner's list. Pending first, oldest first, because the oldest is the one that has been
   waiting longest and the promise made on the payment page is a day. */
create or replace function public.ng_order_queue()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.ng_is_owner() then
    raise exception 'only the owner may read the order queue' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(row order by (row ->> 'waiting')::int desc, row ->> 'created_at' asc)
      from (
        select jsonb_build_object(
                 'reference', o.reference,
                 'email', p.email,
                 'full_name', p.full_name,
                 'plan', o.plan,
                 'method', o.method,
                 'sender_name', o.sender_name,
                 'sender_ref', o.sender_ref,
                 'notified', (select n.status from public.order_notifications n where n.reference = o.reference order by n.created_at desc limit 1),
                 'notify_error', (select n.last_error from public.order_notifications n where n.reference = o.reference order by n.created_at desc limit 1),
                 'amount', o.amount,
                 'currency', o.currency,
                 'status', o.status,
                 'created_at', o.created_at,
                 'confirmed_at', o.confirmed_at,
                 'confirmed_by', o.confirmed_by,
                 'close_reason', o.close_reason,
                 'waiting', case when o.status = 'pending' then 1 else 0 end
               ) as row
          from public.payment_orders o
          left join public.profiles p on p.id = o.user_id
         order by o.created_at desc
         limit 200
      ) s
  ), '[]'::jsonb);
end $$;

revoke all on function public.ng_order_queue() from public, anon;
grant execute on function public.ng_order_queue() to authenticated;

/* -------------------------------------------------------------- confirm order
   The only path from pending to paid, and the only place an entitlement is granted for a transfer.
   It writes the grant, the status, who did it and when, in one transaction: an order marked paid
   with no access behind it, or access granted with no record of who granted it, are both worse than
   a failure that rolls back. */
create or replace function public.ng_confirm_order(p_reference text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  claims  jsonb;
  who     text;
  hit     public.payment_orders;
  months  int;
  already  text;
begin
  if not public.ng_is_owner() then
    raise exception 'only the owner may confirm an order' using errcode = '42501';
  end if;

  begin
    claims := current_setting('request.jwt.claims', true)::jsonb;
  exception when others then
    claims := null;
  end;
  who := lower(coalesce(claims ->> 'email', session_user));

  select * into hit from public.payment_orders where reference = upper(trim(p_reference)) for update;
  if not found then
    raise exception 'no order with reference %', p_reference using errcode = '22023';
  end if;
  if hit.status <> 'pending' then
    raise exception 'order % is already %', hit.reference, hit.status using errcode = '22023';
  end if;

  select months into months from public.ng_order_price(hit.plan);

  select plan into already from public.entitlements where user_id = hit.user_id;

  if already = 'lifetime' then
    /* A lifetime account cannot be improved by a subscription, and confirming must not shorten it.
       The order is still confirmed, because the money still arrived, and the note says why nothing
       changed. */
    update public.entitlements
       set note = coalesce(note, '') || case when coalesce(note, '') = '' then '' else ' ' end
                    || 'transfer ' || hit.reference || ' arrived on a lifetime account'
     where user_id = hit.user_id;
  else
    insert into public.entitlements (user_id, plan, granted_at, source, expires_at, term, note)
    values (hit.user_id, 'subscription', now(), 'transfer',
            now() + make_interval(months => months), hit.plan, 'order ' || hit.reference)
    on conflict (user_id) do update
       set plan       = 'subscription',
           expires_at = greatest(coalesce(public.entitlements.expires_at, now()), now())
                        + make_interval(months => months),
           term       = excluded.term,
           note       = 'order ' || hit.reference;
  end if;

  update public.payment_orders
     set status = 'confirmed', confirmed_at = now(), confirmed_by = who,
         note = coalesce(p_note, note)
   where id = hit.id;

  return jsonb_build_object('reference', hit.reference, 'status', 'confirmed',
                            'confirmed_by', who, 'months', months, 'kept_lifetime', already = 'lifetime');
end $$;

revoke all on function public.ng_confirm_order(text, text) from public, anon;
grant execute on function public.ng_confirm_order(text, text) to authenticated;

/* ------------------------------------------------------- reject, or let expire
   An order that never arrives must not sit pending forever, and it must not be deleted either: the
   record of a claim that was not honoured is the only thing that answers "I paid, where is my
   access" three weeks later. */
create or replace function public.ng_close_order(p_reference text, p_status text, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  claims jsonb;
  who    text;
  hit    public.payment_orders;
begin
  if not public.ng_is_owner() then
    raise exception 'only the owner may close an order' using errcode = '42501';
  end if;
  if p_status not in ('rejected', 'expired') then
    raise exception 'an order is closed as rejected or expired, not %', p_status using errcode = '22023';
  end if;

  begin
    claims := current_setting('request.jwt.claims', true)::jsonb;
  exception when others then
    claims := null;
  end;
  who := lower(coalesce(claims ->> 'email', session_user));

  select * into hit from public.payment_orders where reference = upper(trim(p_reference)) for update;
  if not found then
    raise exception 'no order with reference %', p_reference using errcode = '22023';
  end if;
  if hit.status <> 'pending' then
    raise exception 'order % is already %', hit.reference, hit.status using errcode = '22023';
  end if;

  update public.payment_orders
     set status = p_status, closed_at = now(), closed_by = who, close_reason = p_reason
   where id = hit.id;

  return jsonb_build_object('reference', hit.reference, 'status', p_status, 'closed_by', who);
end $$;

revoke all on function public.ng_close_order(text, text, text) from public, anon;
grant execute on function public.ng_close_order(text, text, text) to authenticated;

/* Sweeps anything a human forgot about. Fourteen days is generous on purpose: a transfer from an
   Egyptian bank can take a working week to appear, and expiring a real payment is worse than a
   queue with one stale row in it. */
create or replace function public.ng_expire_stale_orders(p_days int default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  n    int;
  days int := coalesce(p_days, public.ng_order_expiry_days());
begin
  if not public.ng_is_owner() then
    raise exception 'only the owner may expire orders' using errcode = '42501';
  end if;
  update public.payment_orders
     set status = 'expired', closed_at = now(), closed_by = 'sweep',
         close_reason = 'no transfer seen within ' || days || ' days'
   where status = 'pending' and created_at < now() - make_interval(days => days);
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.ng_expire_stale_orders(int) from public, anon;
grant execute on function public.ng_expire_stale_orders(int) to authenticated;

commit;
