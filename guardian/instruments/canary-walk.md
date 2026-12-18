# The canary walk, as it is actually done

Written 18 Dec 2026 after a run that cost ten minutes to two tooling facts, both recorded here so the
next run does not pay for them again. This is the procedure for the signed-in check of the practice
view: that a question renders four options with accessible names, that the correct one is marked, that
a wrong pick is labelled, and that the rationale is present. It is not a performance instrument.

## What has to be true before the walk means anything

0. **New tab, then read the bundle name from the page, then click.** The bundle name in the page is the
   only thing that settles which build a tab is running. A tab can hand you the PREVIOUS build even after
   a fresh navigation with a cache-busting query string; a new tab in the same lease loaded the current
   bundle immediately where the existing tab would not (deploy's finding, 18 Dec, and it applies here).
   So: open a new tab for the walk, read the entry the page itself is running
   (`execute-js` returning the `assets/index-*.js` the document references), and compare it with the
   entry the served `index.html` names. If they differ, do not run the walk on that tab at all - a canary
   pass reported from a tab on the previous build is a true statement about a page nobody is served.
   This is the storage-first rule applied to a different layer: the witness is what the page is actually
   running, not what the host would serve if asked again.

1. **Storage first, then reload, then render.** The render is a proxy for the session and this page has
   already taught us what proxies are worth: a tab loaded before a sign-in shows "Sign in" while the key
   sits in storage. So read `localStorage.getItem('nursegulf-auth')`, reload, and only then believe the
   header. On 18 Dec a signed-out-looking header was a tab that predated a sign-in 40 seconds earlier.
2. **The account is verified from the page's own label**, `Account: Canary Two`, and the chip beside it.
   Never from the config's saved-login state, and never from a load that was not signed in - no `ng_key`
   fires when signed out, so a signed-out load proves nothing about marking.
3. **Both hosts are walked, and every report says which host each result came from.** pages.dev is the
   address the site is shared as and github.io is the mirror, so a pass on github.io alone does not
   cover what a student sees.

   - github.io: signed in as "NurseGulf canary account 2" (vault entry of that name, config-b or c),
     ngcanary2288c3@euploading.com, owner id 4c3c5022. Its row held 219 answers on 18 Dec 2026 - weeks
     of testing rather than a known set - and was reset to three at 15:15Z: nclex-0196, nclex-0195 and
     nclex-0081, the three most recent on that account's own track. Three and not zero, because the
     census needs answers present on the device to exercise its "a load with answers" path.
   - pages.dev: signed in as "NurseGulf Canary" (vault entry "NurseGulf canary pages.dev 2026-12-18",
     username nursegulf.eg+canary@gmail.com), created 18 Dec 2026 through the site's own signup flow at
     14:17:40Z and confirmed at 14:20:58Z. Its password is a vault-generated 20-character value; the
     entry's copy_url is the only way to read it. Known set after the 18 Dec walks: gulf-0014 (wrong,
     pick 0), gulf-0005 (wrong, pick 3), gulf-0003 (wrong, pick 1), gulf-0002 (wrong, pick 2).
   - The two hosts are different origins. A session that persists on one and not the other is a finding
     about that host, not an inconvenience: on 18 Dec github.io and pages.dev each kept
     `nursegulf-auth` across a reload, github.io at 2,576 characters and pages.dev at 2,566.
   - Before 18 Dec the pages.dev half was blocked, and the reason is worth keeping: the vault held three
     entries listing pages.dev and every one was rejected with the sheet's own sentence "That email and
     password do not match an account." The host was never the problem.

4. **Keep the canary's progress small and known, and reset it through the app's own save path.** The
   walk skips answered questions, so an account that accumulates answers eventually has nothing
   unanswered to walk with, and it stops being a canary. Do not write the store row directly. On 18 Dec
   after the first pages.dev walk the account held exactly two answers: gulf-0014 (wrong, pick 0) and
   the DKA fluid-resuscitation item (wrong, pick 3).

   **How a reset is actually done, because the app has no reset button.** The app wraps
   `localStorage.setItem`; a write to `ng.store.v2` while signed in and verified queues `pushProgress`,
   which upserts the WHOLE store to the account's `progress` row 800 ms later. So a reset is: write the
   smaller store the way the app writes it, then reload and let `pullProgress` merge the account's copy
   back down. Three answers surviving that reload is the proof - `mergeStore` is a union that never
   removes, so if the row still held the old set, the reload would put it back. Three consequences. The
   upsert REPLACES the row, so the write must be the whole store and not a patch. A blank store is never
   sent up, by design, because nothing on the site clears progress - so a reset lands on at least one
   answer. And the old store is worth keeping first under `ng.store.held.<owner>.prereset.<epoch>`, the
   key the app itself uses for a store it has set aside.

5. **One account per lane, and one writer at a time.** The canary's state is only known if exactly one
   writer holds it. On 18 Dec the latency lane signed into this account on config-b for its census while
   a tab on config-c was still signed in, so the progress row moved at 15:06:11Z carrying an answer
   (gulf-1670) that no walk of ours had put there. The reset removed it through the app's own save path
   and left three answers - gulf-0003, gulf-0005, gulf-0014. Two consequences, and both are properties of
   the thing being measured rather than of that day:

   - **A row that has been through two writers is no longer a known state.** Read storage first and say
     what it holds before trusting a walk's result. If the row moves without a walk of yours behind it,
     that is a finding about who else is using the account, not about the site.
   - **A tab left open with a stale store can overwrite the account it was only supposed to read.** After
     a reset, reload before the next save or walk: a tab holding four answers in memory pushes the fourth
     back on its next write, and the row then looks wrong for a reason that is not a site fault. When
     four answers appear after a reset, read the tab's store before concluding anything about the account.

6. **The screenshot is the witness for how a page looks, and no DOM measurement substitutes for it.**
   On 18 Dec 2026 at 15:48Z the pages.dev build rendered its header with the nav items run together -
   "HomeStudyPracticeMock examICU simulatorDocumentsBooks" - and every item underlined, where the same
   header had normal spacing and no underlines before that publish. Every check this project owns
   passed that build: the links were present, they routed, nothing was painted over, the sitemap was
   clean and both hosts agreed. The only thing that caught it was the walk's own screenshot, taken for
   another reason. So take one on every walk even when nothing is in question, read it rather than
   filing it, and treat a visual difference from the previous walk as a finding with the same standing
   as a wrong label: name the route, the build, the minute and what changed on screen.

   Two limits of that witness, both measured on 18 Dec 2026 and both worth having in front of you before
   you write a screenshot up as a defect.

   - **A screenshot cannot tell a focused control from a styled one.** The account chip was photographed
     at 16:52:04Z as "CTCanary" inside a rounded bordered box, and the measurement five minutes later
     found border 0px, radius 99px, flex gap 8px and the initials element 26x26 with no border on BOTH
     hosts - identical geometry, different strings. The box was the focus ring: focused, the chip draws
     outline 3px solid plus a box-shadow ring of 3px. So when a shot suggests a styling difference,
     measure the box model before writing it up, and say which element was focused at capture.
   - **The thing that looks like spacing may not be spacing.** The nav has display flex, gap 0px between
     its item boxes, and takes all its visual separation from each item's own padding - the same on both
     hosts. What made it read as one run of jammed words at 15:47Z and 15:48Z was the UNDERLINE, not the
     gap. The property to assert is text-decoration-line: none on the nav items, not a spacing check,
     because the spacing has never been the difference.

   And when you assert on the header, wait for the element: the chip took about 20 seconds to hydrate on
   pages.dev after navigation on 18 Dec, and two reads found no chip at all before it appeared.

## Signing in from the vault

- Acquire a lease on a config that saves cookies, so the session survives the lease:
  `tools cloud_browser_scheduler acquire --config <cfg> --save-cookies ...`
- The sign-in sheet is a **portal**: `role=dialog`, and its inputs are **not in the page accessibility
  tree**. `read-page --format ax` will not show them. Use `find`:
  `tools cloud_browser find --lease-id $L --query "textbox Email"` returns the two textbox refs.
- The header's "Sign in" and the sheet's submit button **share the accessible name "Sign in"**. A
  ref-based click on a "Sign in" ref hits the header, silently, and the sheet stays open underneath. Do
  not click a "Sign in" ref to submit the sheet.
- Fill by ref with the vault, both fields, then submit by coordinates:
  `tools vault fill --kind login --name "<entry>" --key username --field-ref <emailRef>` and the same for
  `--key password`, then `tools cloud_browser click-at` on the sheet's submit button, reading x/y off a
  `screenshot --save`. Confirm the fill landed before submitting by reading the form's own values:
  `execute-js` returning `Array.from(document.querySelector('form').querySelectorAll('input')).map(i=>i.type+':'+i.value.length)`
  - a React-controlled input that was typed into while hidden reads 0.
- After submit, confirm `nursegulf-auth` exists and parses to `access_token`, `expires_at`,
  `refresh_token`, `user`. Then reload and confirm the same key and the `Account: Canary Two` label.

## The signup flow, as it behaved on 18 Dec 2026 (worth knowing, students use it daily)

Full name, Email, Password and a privacy consent checkbox. Submitting sends a six-digit code to the
email address; the code sheet has a "Send a new code" link and enforces one email a minute. Each resend
retires the previous code, so a code handed over from the mailbox can be dead on arrival if anything
re-sent in between - confirm which mail is newest before typing. The account is created by the first
submit, not by the confirmation: the later mails were resends of one signup, not new accounts.

## The walk itself

1. `set-viewport --preset mobile` (390x844) before reading anything, because the layout and the header
   differ between viewports and a desktop read has different refs.
2. If the current question is already answered, its options are disabled and the buttons read
   "Previous" / "Next question". Click "Next question" until the option labels carry no "your answer" -
   that is the test for an unanswered item.
3. Pick a **deliberately wrong** option. The bank's key sits at the longest option two thirds of the
   time, so picking the shortest is a reliable way to be wrong.
4. Click "Check answer" (it appears as "Choose an answer" until an option is selected).
5. Pass criteria, all four: every option row has an accessible name that includes its number and text;
   the correct option's name ends "correct answer"; the wrong pick's name ends "your answer, incorrect";
   and the rationale headings are present - WHY THIS IS RIGHT, WHY THE OTHER OPTIONS ARE WRONG with a
   paragraph per option, KEY POINT.
6. `screenshot --save` **after** the answer is checked, not mid-render, and **attach it** when reporting:
   a path in a message is not an attachment and the parent cannot read this agent's downloads.
7. Report the served entry the walk was taken on, and say "github.io only".

## When a pages.dev credential exists

Same procedure, same four pass criteria, second host. Confirm the session survives a reload there too,
because the two hosts are different origins and a persistence bug could exist on one and not the other.

## What this walk does not cover

The failed-key path on the answer-key flash (unestablished, and both injection attempts were artefacts),
any timing claim (that is the perf instruments' ground), and pages.dev at all.
