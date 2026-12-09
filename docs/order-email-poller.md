# How an order reaches him

Written 9 December 2026, after he asked to be told about every order rather than to go looking.

## What happens when a buyer presses "Record my order"

1. `ng_place_order` writes the order row and, in the same transaction, one row in
   `order_notifications` with the mail already composed: transfer reference first, then the name,
   then the amount, then plan, method, account and time, then the queue link.
2. Nothing is sent from the site. The site is static and holds no mail credentials, and a
   provider account would be a second sender identity for the same business.
3. A poller reads `order_notifications` where `status = 'pending'`, sends each one from
   `nursegulf.eg@gmail.com` to `apdullahhassan8@gmail.com`, and marks it sent **after** the mail
   provider has accepted it.
4. The admin queue shows the notification state on every row: `told`, `not told yet`, or
   `not told: <reason>`. If the poller is down, orders queue up as untold and he can see that
   rather than wonder.

## Why this and not a Supabase function or pg_net

Both of those need a mail provider, which means another signup, another API key to leak, and
another thing that breaks silently when the key expires or the account lapses. The mailbox already
exists, is already verified, already sent his letter, and already sends the signup codes. Reusing
it keeps one sending identity instead of two.

The cost is honest: the sender runs outside the site, so it is only as alive as the process
watching it. That is why the queue carries the state and why the state is what he reads.

## The token

The poller has no login. It carries one long random token; the database stores only its sha256 in
`public.poller_tokens`, and `ng_outbox_pending` / `ng_outbox_mark` refuse anything else. The
plaintext token is not in this repo and must never be committed to it.

    NURSEGULF_POLLER_TOKEN=... node scripts/order-mail-poller.mjs list
    NURSEGULF_POLLER_TOKEN=... node scripts/order-mail-poller.mjs claim 42
    NURSEGULF_POLLER_TOKEN=... node scripts/order-mail-poller.mjs mark 42 ok
    NURSEGULF_POLLER_TOKEN=... node scripts/order-mail-poller.mjs mark 42 fail "mailbox unavailable"

Revoking a token is `update public.poller_tokens set revoked_at = now() where label = '...'`.

## The rules that keep it trustworthy

- The unit is the notification id, together with the token. `ng_outbox_claim` moves one row from
  `pending` to `sending` and hands back the composed mail; nothing else can claim it, so two
  pollers cannot send the same message.
- A row that is already `sent` cannot be claimed or marked again. A retry after a crash can only
  re-claim a row nobody is holding, and only after ten minutes of silence.
- Mark sent only after the provider accepted. `mark ... fail "reason"` puts the row back to
  `pending` with the reason attached, so a mailbox outage delays the message and shows in the queue
  instead of burning the notification.
- A crash between send and mark leaves the row `sending`; it is re-claimed after ten minutes. The
  reference in the subject is what lets him recognise a duplicate if one ever happens.
