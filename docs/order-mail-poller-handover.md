# Handover: the order mail poller

Written 9 December 2026 so a replacement can take this over by reading one page instead of
reverse-engineering it. Read with `docs/order-email-poller.md` (the design and why) open.

## What it does

Every order writes a row in `public.order_notifications` with the mail already composed. The
poller's only job is to get those rows out of the database and into
`apdullahhassan8@gmail.com`, from `nursegulf.eg@gmail.com`, and to record honestly what happened.

## Where the token lives

    /downloads/nursegulf-commercial/poller/token.txt

- One line, the plaintext token. It is not in the repo and must never be committed to it.
- The database stores only its sha256, in `public.poller_tokens` (label `order-mail-poller`).
- It is passed as `NURSEGULF_POLLER_TOKEN_FILE`. It is never printed, pasted into a message, or
  copied to another agent.
- To revoke: `update public.poller_tokens set revoked_at = now() where label = 'order-mail-poller';`
  then generate a new token, insert its sha256, and replace the file.

## The five steps

Run from the repo root in the box that holds the files (`/tmp/ngsrc` in the build worktree; the
script itself is `scripts/order-mail-poller.mjs` and ships in the patch).

    export NURSEGULF_POLLER_TOKEN_FILE=/downloads/nursegulf-commercial/poller/token.txt

1. **List.** `node scripts/order-mail-poller.mjs list` - pending rows, oldest first, each with
   `id`, `reference`, `to`, `subject`, `body`. An empty list means there is nothing to do: stop,
   say nothing.
2. **Claim, one row at a time.** `node scripts/order-mail-poller.mjs claim <id>` - returns
   `claimed: true` with the composed mail, or `claimed: false`. Only a true claim may be sent.
3. **Send.** From `nursegulf.eg@gmail.com` to the row's `to`, subject and body exactly as the row
   carries them, plain text.
4. **Settle.** `node scripts/order-mail-poller.mjs mark <id> ok` after the provider has accepted
   the send. On failure: `mark <id> fail "<short reason>"` and stop the run.
5. **Report.** One line per order to main: transfer reference, name, amount. A failure is reported
   plainly with its reason.

## The order matters: claim, then send, then settle

- **Claim first** so two runs cannot send the same message. Claiming moves the row from `pending`
  to `sending`, and only one caller can do that.
- **Send second**, with the message the claim handed back. Do not re-read or re-compose it.
- **Settle last**, and only on acceptance. A crash between send and settle leaves the row
  `sending`; it becomes claimable again after ten minutes of silence, so a dead run delays a
  message instead of losing it.
- A row already `sent` can never be claimed or marked again. The transfer reference is in the
  subject, so a duplicate would be obvious if one ever happened.

## The trigger

Wake schedule `wakeschedule-01M9E82JDQTZ85HPNYX6V6XDW4`: every 10 minutes, firing only when
"a NurseGulf order notification is waiting to be sent to apdullahhassan8@gmail.com". A quiet ten
minutes costs nothing and says nothing.

## The one thing not to do

**Never mark a notification sent on anything other than the mail provider accepting the message.**
Not after composing it, not after the send call returns without an obvious error, not to tidy the
queue. If it is uncertain, mark it failed with the reason: the row goes back to `pending`, the
admin queue shows `not told: <reason>`, and the next run tries again. An order marked told that was
never sent is the failure this whole design exists to prevent, because he would stop checking.

## If the mailbox is unavailable

Mark the failure and stop the run. Do not loop, do not retry inside the same run, and do not touch
other rows. The queue is what keeps this honest: an order sitting untold is visible to him.
