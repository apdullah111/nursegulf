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
