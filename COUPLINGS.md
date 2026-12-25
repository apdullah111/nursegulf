# Where the site and the account layer reach into each other

The site (React app in `src/`, built to `main`) and the account layer
(`public/auth/`, plain scripts loaded at runtime) are two systems that have to
work together. They talk through globals, class names, storage keys and routes
rather than through an import. Every one of those joins is listed here, with
what breaks if only one side changes.

Read this before renaming a class, changing a storage key, changing how the app
routes, or touching anything in `public/auth/`.

---

## 1. The loader list

`index.html:16-30` defines `window.__ngLoadAuth()`, which injects
`auth/vendor/supabase.js`, `auth/config.js`, `auth/ng-auth.js` and
`auth/ng-redeem.js` in that order, and is called on idle (`index.html:48-49`).

- If a file in that list is missing, the loader moves on to the next one. The
  page does not break; the feature that file provides is silently absent.
  A 404 here looks like a working site.
- Adding a file to `public/auth/` does nothing until it is added to this list.
- `public/` is copied into the build verbatim. A build that does not carry
  `public/auth/` publishes a site with no account layer at all, and the loader
  fails quietly.

## 2. The API the app calls

`public/auth/ng-auth.js:1175` publishes `window.NurseGulfAuth` with
`getSession`, `getProfile`, `isVerified`, `getEntitlement`, `hasAccess`,
`open(step)` and `signOut()`.

- `src/App.tsx:287-306` (the `SignInEntry` component) reads
  `getSession()` on a 1.5s timer and calls `open('signin')`. If `open` is
  renamed, the Sign in button does nothing at all, with no error.
- `getSession()` returns null until the account is verified, on purpose: the
  app keeps offering Sign in to someone who is still waiting for their code.
  Do not "fix" that by returning the session on signup.
- `src/App.tsx:304` calls `window.__ngLoadAuth()` on the click, because the
  bundle loads on idle. If the app stops calling it, the first click after a
  fast page load can find no `NurseGulfAuth` and do nothing.

## 3. The click gate

`ng-auth.js:1092-1118` listens for `click`, `submit` and `auxclick` on
`document` in the capture phase and stops every interactive element that is not
inside `.ng-root, .ng-user, .ng-menu, .ng-toast` (`OWN_UI`, line 1090) while the
visitor is not signed in and verified.

- Every button, link, input, select, textarea, summary, `role=button`,
  `role=tab`, `role=link`, `contenteditable`, `[onclick]` and `[tabindex]` in
  the app is covered by that selector list (line 1089). A new interactive
  control is gated automatically, which is intended, and it also means a
  control that must work signed out has to be added to `OWN_UI` explicitly.
- Crawlers do not click, so the gate does not block indexing. Nothing in the
  account layer may move this onto page load.
- `GATE_EVERY_ACTION` (line 1087) is the off switch. Flipping it to false
  disables the whole gate; the site then behaves as it did when accounts were
  optional.

## 4. Hash routing

The app routes in `location.hash`. `ng-auth.js:1159-1171` (`deepLink()`, and the `hashchange`
listener at 1168) reads the hash on `hashchange` and opens the dialog when a visitor lands on a deep link.

- If the app moves to history routing, deep links stop opening the dialog and
  the visitor sees a section that looks available and then refuses to work.
- Adding a route that is reachable only by deep link means checking that
  `deepLink()` still recognises it.

## 5. The account chip during an exam

`src/style.css:806` is `body.exam-live .ng-user{display:none!important}`.
`src/App.tsx:540-541` sets and clears `body.exam-live`.

- The app reaches into the account layer's chip by class name. Renaming
  `.ng-user` in `ng-auth.css` leaves this rule dead and the chip floats over a
  live exam.
- The account layer never reads `exam-live`; the coupling is one way, app to
  auth, through a class the app sets on `<body>`.

## 6. The shared `ng-` class namespace

The account layer uses 32 classes, all `ng-` prefixed, and all global (nothing
is scoped under a root selector). The app also defines `ng-field` (its
full-viewport background layer: `position:fixed;inset:0;z-index:0`) and
`ng-field-live`.

- This is how the login dialog's form rows became full-width fixed layers: the
  app's `.ng-field` won over the account layer's field wrapper.
- The account layer's `.ng-field` is being renamed to `.ng-form-field` as the
  immediate fix. The durable fix is the app moving its two `ng-` names out of
  the namespace, so that `ng-` means the account layer only.
- Any new class added to either side must be checked against the stylesheet the
  live site actually serves, not just against `src/**/*.css`: the deployed
  build can contain classes that are not in this tree.

## 7. Progress sync

The app keeps answers, mocks and mistakes in `localStorage` under
`ng.store.v2` (`src/App.tsx:65`, with `ng.exam.v2`, `ng.result.v2`,
`ng.seen.v1`, `ng.sata.rule.v1` nearby in `App.tsx:66-67` and
`src/bank.ts:342,450`). The account layer mirrors that one key.

- `ng-auth.js:958` hard-codes `PROGRESS_KEY = 'ng.store.v2'`. If the app
  changes that key or its shape, sync keeps running and silently stops carrying
  anything: the local store the account layer reads is then empty.
- `ng-auth.js:1057-1060` wraps `localStorage.setItem` so that a write by the
  app queues a push to the `progress` table. If the app switches to IndexedDB,
  or writes through a different API, pushes stop with no error.
- `mergeStore` (line 969) assumes the store's shape: `track`, `answers` keyed
  by item id with an `at` timestamp, `mocks` as a list, `mistakes` keyed by
  item id. A change to that shape needs a matching change here, and the merge
  is what makes a second device open with the person's history.

## 8. The redeem bridge

`window.NurseGulfRedeem` is provided by `auth/ng-redeem.js`, which the account
layer does not contain. `ng-auth.js:218,241` calls it, and stores a Key ID typed
before the module loads in `localStorage` under `ng.keyid` (lines 207-212).

- If `ng-redeem.js` is missing, the Key ID field still accepts input and the
  value is kept, but nothing is redeemed until the file ships. No code is lost.
- The contract is `redeem(keyId)` that never rejects and `mount()` that is
  idempotent. Changing either side's shape breaks the other with no visible
  error, because every failure path is a returned object, not an exception.

## 9. The database

One Supabase project, `nqvloooqjaxdhyasmlvr`, shared by both systems.
`public/auth/config.js` holds the URL and the publishable key, which is meant to
be public. The service-role key must never appear in this repo or in the client.

- Tables: `profiles`, `signup_codes`, `progress`, `entitlements`
  (`supabase/migrations/0002_manual_codes.sql`).
- `signup_codes` and `entitlements` are revoked from `anon` and `authenticated`.
  They are read and written only by the `ng_request_code()` and
  `ng_verify_code()` functions and by the dashboard. Do not "fix" a permission
  error by granting select on them.
- `progress` and `entitlements` are own-row only. The app never reads either
  table directly; everything goes through the account layer.

## 10. What the account layer deliberately does not do

- It does not store passwords. Supabase Auth does, and the browser never holds
  a password beyond the form.
- It does not block page load, does not hide content from crawlers, and does
  not require an account to read the site.
- It does not resend verification codes. Codes are sent by hand, and the copy
  says so.

---

## 11. The canary

`node scripts/check-couplings.mjs` checks the joins above in about 100ms: every
file in the loader list exists, the progress key matches on both sides, the
`localStorage.setItem` wrapper is still installed, every class in the gate's
exempt list is defined, the exam hide rule still targets a real class, every
`NurseGulfAuth` method the app calls is exported, and no account-layer class is
also styled by the app.

`node scripts/check-couplings.mjs --live` runs the same idea against the files
the site actually serves (about half a second, fetches only, no writes): the
loader's files answer 200 and the progress key in the deployed account layer
matches the key in the deployed app bundle.

Run the static one in the build and the live one on the ten-minute check. What
neither catches is whether a push actually reaches the `progress` table; that
needs a signed-in account and a row, so it is a separate, deliberate check.

One join this canary deliberately does not fail on: the app hiding the account
chip during an exam (`body.exam-live .ng-user`). That is cooperation, not a
collision, and the canary lists it as such when it passes.
