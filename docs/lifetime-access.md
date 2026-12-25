# Lifetime activation codes

Written 9 December 2026, to the owner's specification given that evening:

> sixteen characters, letters and digits, PlayStation style. Single use. No expiry at all, so a code
> issued today still works in a hundred years. The code binds to the account that redeems it and
> cannot move: entering the same code on a second device returns an error, it does not transfer.
> Lifetime is not sold to anyone, it is only issued by him.

This file is the operator's side: what the system is, how to mint one, how a doctor redeems it, and
what has to be true before the letter goes to anyone.

## What exists

| Piece | Where | What it does |
| --- | --- | --- |
| `public.lifetime_codes` | `supabase/migrations/0005_lifetime_codes.sql` | The codes. No expiry column, by design. `redeemed_by` is set once and never moved. |
| `ng_mint_lifetime_code(note)` | same migration | Mints one. Owner only. Returns the code once. |
| `redeem_lifetime_code(code)` | same migration | What the site calls. Grants lifetime, burns the code, marks the account verified. |
| `ng_lifetime_ledger()` | same migration | The ledger, for `/admin/`. Codes come back masked. |
| `/admin/` | `public/admin/index.html` | The owner's desk: mint, see the code once, see the ledger. Noindex, not linked, refused to anyone else by the database. |
| `/redeem/` | `public/redeem/index.html` | The address the letter names. Opens the redeem box, takes the code from the link. |
| The dialog | `public/auth/ng-redeem.js` | Loaded by `index.html`; also places "Add an activation code" in the account menu. |

## Minting one

Two ways, the same function underneath.

- **On the site:** sign in as the owner, open `/admin/`, type who it is for, press Mint. The code
  appears once, in large type, with a copy button. Closing the box loses it; mint another.
- **In the dashboard:** `select public.ng_mint_lifetime_code('Dr. example - ECU');`

Nothing else can mint. The function refuses any caller whose signed-in address is not the owner's,
and it refuses the API entirely for anyone else; the table itself is revoked from every client, so
even a signed-in visitor cannot read a code out of the database.

## What a code is

- **Sixteen characters**, letters and digits, in four groups of four: `XXXX-XXXX-XXXX-XXXX`.
- **The alphabet leaves out I, L, O and U**, the four characters people mistype, so a code read off
  a phone and typed by hand does not become a different code. A typed I or L is read as 1, a typed O
  as 0, a typed U as V. Dashes, spaces and case do not matter.
- **80 bits of randomness**, from the database's cryptographic generator. Not derived from a name,
  a date or a counter: there is nothing to guess and nothing to work backwards from.
- **Single use.** The first account to redeem it owns it.
- **No expiry.** There is no expiry column. A code minted today works in a hundred years.
- **Bound, not transferred.** The same code on a second device of the same account returns "already
  active" and grants nothing new. The same code on a different account returns an error: the code
  belongs to the first account and cannot be moved.

## What redeeming does

1. Sets `public.entitlements` for that account to `plan = 'lifetime'`, with no expiry date.
2. Burns the code: `redeemed_by` and `redeemed_at` are written once.
3. Marks the account verified, so nothing else asks it for a code.
4. The grant is written before the code is burned, in one transaction: if the grant fails the call
   rolls back and the code is still unspent. A burned code with no access behind it is the one
   outcome the order exists to prevent.

## Before the letter goes to a doctor

Two things, both outside this build:

1. **The address in the letter has to resolve.** The letter names `nursegulf.app/redeem`. As of
   9 December 2026 `nursegulf.app` has no DNS record at all: the site is served from
   `apdullah111.github.io/nursegulf/`, where the page is `/nursegulf/redeem/`. Either the domain
   lands, or the letter names the address that actually answers.
2. **The redeem box has to be live on that address.** That means this patch applied and built, and
   the migration run, in that order.

Until both are true, a letter to a real doctor sends them to a dead page with a code they cannot
spend.

## Running order

1. Run `supabase/migrations/0005_lifetime_codes.sql` in the Supabase SQL editor. It is idempotent.
2. Apply the site patch and build. `/admin/`, `/redeem/` and the account-menu item go live with it.
3. Mint the first code at `/admin/` and check it on a test account of your own before sending one to
   anyone else.
