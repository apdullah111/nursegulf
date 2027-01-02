# The progress-sync canary

This is the one join in COUPLINGS.md that fails silently and matters most: the
app writes to `localStorage` under `ng.store.v2`, the account layer wraps
`localStorage.setItem` to notice those writes and push them to the `progress`
table, and a second device pulls the row back. Rename the key, change the
store's shape, drop the wrapper or break the push, and every one of those
failures looks exactly like a quiet day: no error, no log, no complaint, just a
nurse's history not following her to a new phone.

Run once a day. It takes about a minute of browser time and leaves nothing
behind.

## The account

`ngcanary2288c3@euploading.com`, excluded from every signup count in
`admin-queries.sql` the same way the owner's own account is.

**The exclusion is a pattern, not this address (2 January 2027, main).** Every count in
`admin-queries.sql` leaves out any address whose local part contains `canary`, because the
procedure below says that when this canary is lost the answer is to make a new one - and a new
one with an ordinary-looking address would have landed inside the number he reads as students
without anyone noticing. So **a new canary must use an address whose local part contains
`canary`**; that is what keeps it out of the counts, and `scripts/check-canary-exclusions.mjs`
fails the build if the queries drift back to an address list. Its password is in
the vault as "NurseGulf canary account 2". It is a test account: it holds no
questions, no answers and no personal data, and its `progress` row is created
and deleted inside the same run.

Made on 10 December 2026 through the live signup form and confirmed with the
code that actually arrived, because the earlier canary, `canary@nursegulf.test`,
was created straight in the database and could no longer sign in. The address is
a throwaway mailbox, so if this account ever needs a password reset the answer is
to make a new canary, not to recover this one: signing in never needs the mailbox.

## Steps

Run in a cloud browser against the live site, signed in as the canary.

**1. Sign in.** Load `https://apdullah111.github.io/nursegulf/`, open the dialog
(`window.__ngLoadAuth().then(() => window.NurseGulfAuth.open('signin'))` if the
bundle is not armed yet), fill the email and the vault password, submit. If this
fails, stop: the canary cannot test sync through a broken login, and the message
is `step 1 failed: sign-in as the canary did not complete - <the error the page
showed>`.

**2. Write a throwaway value and watch for the push.** With the page signed in
and verified, run:

```js
const api = window.NurseGulfAuth;
const marker = 'canary-' + Date.now();
const seen = [];
const realFetch = window.fetch;
window.fetch = function (u, o) { seen.push(String(u && u.url ? u.url : u)); return realFetch.apply(this, arguments); };
localStorage.setItem('ng.store.v2', JSON.stringify({ track: 'gulf', answers: { [marker]: { at: Date.now(), pick: 1 } }, mocks: [], mistakes: {}, last: null }));
await new Promise((r) => setTimeout(r, 4000));
const uid = api.getSession().user.id;
const row = await api.client.from('progress').select('data').eq('user_id', uid).maybeSingle();
return { marker, pushed: seen.filter((u) => u.includes('/progress')).length, data: row.data ? row.data.data : null, err: row.error ? row.error.message : null };
```

**3. Judge, then delete the row.**

- `pushed` is 0 and there is no marker in `data`: the wrapper never fired. The
  message is `step 2 failed: the write to ng.store.v2 did not queue a push -
  the setItem wrapper is gone or no longer watches that key`.
- `pushed` is greater than 0 and the marker is missing from `data`: the push
  left the page and no row arrived. The message is `step 3 failed: the wrapper
  fired and the request left the page, but no row reached the progress table`.
- The marker is present: pass, then clear it and confirm it is gone:

```js
await api.client.from('progress').upsert({ user_id: uid, data: { track: 'gulf', answers: {}, mocks: [], mistakes: {}, last: null } });
```

Then read the row back and confirm the marker is gone. If it is not, say so: a
canary that leaves its marker behind is worse than no canary.

A client can delete the row: `0003_own_row_deletes.sql` adds a
`for delete using (auth.uid() = user_id)` policy, and a delete as the canary
removed the row on 2026-12-08. This paragraph used to say the opposite, from the
state of the table before 0003. Resetting the row to an empty store is still the
gentler cleanup, because it leaves the account as it was rather than as a
first-time user.

## What it does not cover

It proves the write path from the browser to the row. It does not prove the
merge back down to a second device, which is the other half of the same feature
and is covered by nothing in this repository. This paragraph used to name a
harness test `t3.mjs`, which exists on no branch: it was never committed, so the
half of the feature a nurse would notice first has had no automated check at all.

The merge was done by hand on 2026-12-08 and works: a marker written as the
verified canary in one browser profile arrived in a second, clean profile after
signing in there, and the app reloaded once to show it. Doing that by hand once
is why this file now says plainly that nothing repeats it.

It also does not run in the build; it needs a signed-in browser, so it runs here,
not on every commit.
