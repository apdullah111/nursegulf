# Saved progress and the account

Written 9 December 2026, with the fix that made the account the source of truth for a signed-in
person. Read this before touching `src/progress.ts`, `src/Analytics.tsx`, or the progress half of
`public/auth/ng-auth.js`.

## Who owns the copy on screen

- **Signed in.** The account owns it. `ng-auth.js` reads the account's `progress` row at boot and at
  sign-in, merges it with whatever this browser holds, writes the result to `ng.store.v2` and
  announces it (`ng:store-external`). `App.tsx` re-reads the store on that event. Every answer is
  pushed back 800 ms later, with one retry, and flushed when the tab is hidden.
- **Signed out.** This device owns it, and it is the only copy. Nothing is sent anywhere.

The analytics screen must never draw one and label it the other. It says "On your account" only
when the account's copy has actually been read (`progressState() === 'ready'`); otherwise, including
when the read failed, it says "On this device".

## The three account states

`window.NurseGulfAuth.phase()` is `'unknown'`, `'out'` or `'in'`. `'unknown'` means the stored
session has not been probed yet, and no screen may read it as signed out: that mistake put the
sign-up note and a dead answer button in front of signed-in readers for the first seconds of every
load. While it is unknown nothing claims either state; a click that arrives then is held and
replayed at the control once the answer is in.

## What a saved answer holds

`{ ok, at, pick }`. `pick` is the option(s) the person chose, and it is what lets an item open on
its graded state instead of a blank card. Records written before picks were saved have no `pick`:
they still count in the analytics, and their item opens ungraded rather than guessing.

## A blank store is never written up

The device copy can go blank for reasons that have nothing to do with the person: a wiped
`ng.store.v2`, a cleared browser, a store that will not parse. Nothing on the site clears progress,
so a blank store is a device that lost its copy, not a person deleting their work. Two rules follow,
and both are load-bearing:

- `ng-auth.js` never pushes a blank store. When it knows the account has a copy it writes that copy
  back to the device and announces it; when it has not read the account yet it leaves the blank
  store alone and lets the read fill it in.
- `App.tsx` does not write the store on mount, and never writes a store that knows fewer answers
  than the copy already on disk: it adopts the disk copy instead.

Without the first rule a wiped device emptied the account: the page wrote its blank store, the
800 ms push sent it up, and the account's answers were gone for good. That is the defect the second
patch fixed, and it is why a write to `ng.store.v2` is never a small thing.

## Two known limits, deliberately not fixed yet

1. **Simultaneous writes are last-write-wins.** A push sends the whole store to the account, so if
   two devices answer at the same moment the later push replaces the earlier one and the older
   device's newest answer can be lost. The merge on read is forward-only, so nothing is lost at
   boot; the race is only between two writes in flight at once. Fixing it means either merging
   before each push (a read on every save) or a per-answer row instead of one JSON blob.
2. **The item card is not held while the account is being read.** The analytics screen holds and
   says so; the practice card does not. On a device that has never seen an answer, the card can show
   it ungraded for a moment and then settle into its graded state. Holding was rejected because a
   hold that depends on the account bundle would leave the practice page dead if that bundle failed
   to load.

## How it was proved

Headless Chrome at 390x844 against the served build and the live Supabase project: a fresh account
answering one item (the account row then carries `pick`), the same item reopened (graded at ~0.5 s,
no signed-out frame in between), a second browser signing in (analytics "On your account", one
answer), and a signed-in reload sampled every 100 ms (no frame with the gate or a header "Sign in"
link).

Against the local build of this patch, with a real account and the account row read back over REST
after each step: `ng.store.v2` and `ng.store.owner` deleted and the item reloaded (graded again at
~1.9 s, account row unchanged), a second browser signing in to the same account (graded from the
account on a device that never saw the answer), and a blank store written on purpose while signed in
(repaired from the account 800 ms later, account row unchanged).
