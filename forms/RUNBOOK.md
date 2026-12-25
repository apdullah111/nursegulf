# Official forms mirror - five-hour run

Everything on `/forms/` is a real file fetched from the body that publishes it and served from this
site. No file is invented and none is rewritten. Each row shows the day it was last verified and
links to the original, so a reader holding an older copy can see a newer one exists.

The catalogue is `catalog.json`: documents (mirrored), pages and portals (linked only), and notices
(quoted, with the date the body published them). Adding a document means adding one line to it.

## What the run does

    cd forms
    python3 build.py probe      # network only: conditional re-check of every document and notice
    python3 build.py emit       # writes files/, manifest.json, index.html and log.jsonl

`python3 build.py all` does both. A probe of 47 documents takes about 30s because almost every
response is a 304; the first mirror took four `fetch1..fetch4` stages of about 10s each.

Stages are separate for the same reason as the jobs feed: a stage that dies is simply re-run, and the
only stage that writes anything a reader sees is `emit`.

## The policy, as set on 7 December 2026

| What the publisher does | What happens |
| --- | --- |
| 304 or same sha256 | row stays up, last-verified date moves |
| different sha256 | double-probed, then quarantined at once: the download is removed and a warning takes its place. The new version is adopted, and the download restored, once the same hash survives a whole sweep |
| 404 / 410 | double-probed, then quarantined at once with a warning |
| 404 on a row marked `superseded` | retired, logged, no warning. NCSBN replaces editions by filename, so this is expected |
| 403 / 429 / 406 / 451 / 503, or a challenge page | never a death. The row keeps serving and keeps its last-verified date |
| timeout / 5xx | unverified after three consecutive sweeps. The row keeps serving its last good copy |

Every transition is appended to `log.jsonl` and the last 24 appear on the page under "What has changed".

## Known traps, learned the hard way

- **op.nysed.gov serves an incomplete TLS chain.** A strict client refuses all seven New York forms.
  `TLS_RELAXED_HOSTS` fetches those with verification relaxed and records it in the manifest. Do not
  remove that entry without re-checking that New York fixed its chain; the seven forms vanish if you do.
- **Prometric, USCIS, travel.state.gov, ceac, nursys, ncbon, michigan.gov, sos.ga.gov, hrsa and the
  Egyptian MFA answer 403 to anything that is not a browser.** Those rows are links, not files, so
  nothing breaks. Their notices cannot be text-verified without the browser.
- **The bulletin is replaced by filename.** A new edition is a new URL, so a 404 on the old one is
  normal. A new filename will not appear in the catalogue on its own: check the NCSBN bulletin page
  when the current edition looks old, and add the line.
- **Two URLs can serve one file.** The manifest keeps one row per sha256 and lists the other address
  under `also_at`.
- **A page hash measures the publisher's housekeeping unless you take it out.** SCFHS bumps a
  `Last updated: dd/mm/yyyy` footer whenever it touches a page, and the same text carries a vote
  counter. Hashing the page as served reported three "notice changed" events in one night and every
  one of them was those two fields: reverting the footer, and the counter on the one page that took a
  vote, reproduced the previous sweep's hash exactly. A detector that does not exclude what the
  publisher changes for its own reasons reports housekeeping as a regulatory change, and a report like
  that is muted within a week. Name the fields you can name, keep them as their own values, hash the
  rest.
- **A table parsed by position needs its column order asserted, not assumed.** On the SPLE dates page
  the status word follows the dates, so a splitter reading "Open Second 31 January - 18 February" is
  one column out and describes the row above it. It reads exactly as confidently as a correct one.
  Match the row as a row, with a pattern that names each column, and when the number of parsed rows
  does not equal the number of rows on the page, stop rather than publish.
- **`/forms/` must keep an `index.html`.** A directory holding only a JSON file gets served as JSON,
  which is what happened to `/jobs/`, `/scholarships/`, `/courses/` and `/events/`. The manifest is
  `manifest.json`, a filename, so it can never be mistaken for the directory index.
- **A stale bootstrap copy lies about what it will restore.** On 16 December the guardian box was
  wiped, and the local `bootstrap.sh` was an older copy whose MANIFEST did not name `sections.py`,
  so a manifest patch that was already on the branch looked unapplied and cost time to re-derive.
  Re-fetch bootstrap from the branch before trusting what it claims to restore; a stale copy reports
  a restore set it no longer performs, and reports it confidently.
- **A guard that ages what it ages.** The guardian's host-parity check ages each host's stamp
  against the clock, and its deliberate-age test therefore reports two failures rather than one:
  ageing a host ages both of the stamps that host serves. That is the instrument being consistent,
  not a second fault, and the next reader should not "fix" it into one.
- **A check that compares two things to each other goes green when both are equally wrong.**
  `check-feeds-agree` compared the two hosts, so two hosts serving an eight-hour-old feed agreed
  perfectly and passed; it only caught staleness once it measured each host against the clock. The
  guardian's parity check had the same blind spot in another shape - a stamp present on one host and
  missing on the other was swallowed until the rule changed. Parity is not freshness: a comparison
  between two things needs a third, independent reference, and for a served stamp that reference is
  the clock.

- **An exclude pathspec arms itself the day the file becomes ignored.** The commit step used to
  stage with `git add forms/ ':(exclude)forms/state.json' ':(exclude)forms/log.jsonl'
  ':(exclude)forms/manifest.json'`. git refuses that whole add - "The following paths are ignored by
  one of your .gitignore files" - for any excluded path that is ignored, and a tracked path is never
  ignored. All three were tracked until 428b17fe9 on 22 December 08:44Z stopped publishing the
  collector's state; the identical command exits 0 at 07:47Z's head f8fd073 and exits 1 at
  71af46bb, which is why every sweep after 08:44 died at the commit step and the last success is
  07:47. The add now stages with `git add -A` and refuses afterwards if any of the three is staged,
  which also catches the ignore rule itself going missing. Proved both ways in a clone, not reasoned
  about: same command, same pathspecs, one tracked set and one ignored set.

- **A history that nothing carries restarts from empty.** `forms/log.jsonl` and `documents/log.jsonl`
  are collector state: not published, and from 22 December not tracked either. Nothing carried them
  between runners, so every sweep appended to an empty file, and the window /forms/ renders under
  "What has changed" fell from a real history to a single entry. Both workflows now cache their log,
  and one seed step in each restored the bytes the file held at the commit before it stopped being
  tracked - `00fc6b50b` for forms, `b7fff7afd` for documents - verbatim, leaving a gap where the
  failed sweeps were rather than inventing entries for them. The seed is one-time by construction: it
  writes `state/log-seed/<collector>.json`, the sweep's own commit publishes that file, and the step
  refuses to run again while it exists. Running it twice would either duplicate entries or overwrite
  newer ones with older ones, so do not "helpfully" re-enable it when a cache misses; the sentinel is
  the record that the restore already happened.

- **A precedence rule whose premise was true on the other tree.** `sweep_stamp` takes the sweep date
  from the manifest already in the tree before it looks at `sweep.json`, and its comment says why: "the
  carry puts main's copy here before a build". That is true of source and was false of cf-root, where
  the carry excluded the manifest, so the Cloudflare build's own `forms/build.py emit` re-rendered
  `/forms/` at the date of the last publish while a fresh `sweep.json` sat beside it - pages.dev read
  "last sweep 07:48 UTC" for five hours after the carry wrote 19:29, with the deploy current the whole
  time. The carry now writes cf-root's root `manifest.json` and nothing else: the root copy is build
  input, `prerender.mjs` copies only `index.html`, `files/` and `forms.css` into `dist/forms/`, and
  `public/forms/manifest.json` is left as it was. Before adding a file to a carry's exclusion list, ask
  which tree the rule was written in and whether this one is the tree that reads it.

- **A node_modules symlink that points at itself.** On 23 December the build refused with EXIT=216 and
  `PRECONDITION: /downloads/pub/node_modules is not a directory` - and `ls -ld node_modules` showed
  `node_modules -> /downloads/pub/node_modules`, a link resolving to its own path, which reads as a
  directory at a glance and is not one. `npm ci` in the tree restores it. The build was right to refuse:
  every guard in build:site would have run against nothing.
- **A stale origin/main in the lane's own fetch makes a freshness gate refuse, and the gate is right.**
  Same night: `check-jobs-freshness` refused because the tree held source's newer `jobs/index.json`
  against main's older country files. Nothing was wrong with either feed - `origin/main` was stale in
  the fetch that fed `carry-before-build`, so it carried main's older copies over source's newer ones.
  Fetch BOTH refs with explicit refspecs before the carry, and read a refusal as a statement about the
  tree rather than about the gate. This is the third time this week that state, not content, defeated a
  gate: a stale ref, a cached tab, a frozen manifest.

- **What to check first when a gate refuses.** Before reading the gate as wrong, check three things in
  this order: is the tree the gate read the tree you meant (a stale ref, a carry fed by a stale fetch)?
  is the file a file (a symlink pointing at itself reads as a directory to `ls -l`)? is the value one
  this run wrote or one a previous run left behind (a frozen manifest, a cached copy)? Both blockers on
  the night of 22-23 December were state rather than content, and the gate was right both times. The
  cost of learning it again is a publish window, which is what this list is for.

## Publishing

    git pull --rebase origin main
    git add forms
    git commit -m "forms: mirror sweep $(date +%F-%H%M)"
    git push

`forms/cache/` is ignored: it holds a second copy of every body and is rebuilt by the fetch stages.
`forms/state.json`, `manifest.json`, `index.html`, `log.jsonl` and `files/` are committed; they are
what the site serves and what the next sweep reads.

## What the run reports

Silence unless something happened. Report when a file is quarantined, adopted, or retired, when a
host starts refusing everything (a sign of a new WAF rule rather than a dead document), or when the
sweep cannot finish.

## Storage

One file per document per version that actually changed, named by its sha256. A file whose hash is
already stored is never written again, and a superseded copy stays downloadable: a regulator that
reissues a form is a real event, and the old copy being available is the point of the page.

When the repository passes about 200 MB the PDFs move out of git and into release assets, and
`files/` becomes a manifest of links. That is a decision for the day it happens, not before; nothing
in build.py assumes the files are in the tree.

## TruMerit Connect

The two login-only forms (transcript validation, academic records request) point at
`https://applicants.trumerit.org/portal/view/login`. That address is TruMerit's own "TruMerit Connect
Portal" link, in the header of every trumerit.org page fetched on 7 December 2026, and it serves the
applicant sign-in form. It is recorded in `catalog.json` as `address_status: verified` with the
evidence in `address_note`. If a future sweep finds that address dead, do not guess a replacement:
set `address_status: none` and the page will say "No public address" instead of offering a link.

## Placing the page inside the app shell

The page is generated as plain HTML and styled by the site's own stylesheet, so it inherits the theme
and the type. What it does not get is the app shell, because it is outside the app's router: no mobile
top bar, no bottom tab bar. On a phone that reads as a broken page, not as a different shell. Whoever
owns the app source needs to place it:

1. **Route.** Add a route with the key `forms`. Nothing else is needed for the URL: the router builds
   every path as `/nursegulf/<key>/` from the key itself (the helper returns the bare home path for
   `home` and `<key>/<arg>/` when there is an argument), so the key alone lands on
   `/nursegulf/forms/`, which is where the generated page already sits.
2. **Render inside the shell.** The route renders the app's standard frame (header, mobile top bar,
   bottom tab bar) and puts the generated markup in the main content slot. Do not wrap the tables in
   new components; they are already styled and already correct. This is the item that decides whether
   the page reads as a feature: at 390px the shell's tab bar is five items and a "More" button, and
   without the route there is no tab bar on `/forms/` at all.
3. **Hydrate, do not replace.** The generated HTML must survive hydration. Measured on `e6f419d`:
   the app replaces `#root` for its routes (the prerendered `pw-snav` is in the HTML and gone from the
   DOM once the bundle runs), so a `/forms/` route written like the other routes would discard the
   generated page. It carries 111 document
   and page rows that crawlers read and that a reader with no JavaScript still sees. If the route
   re-renders the page from the manifest in the browser, the SEO and the no-JS fallback both go, and
   so does the no-layout-shift guarantee.
4. **Nav item.** "Official forms" belongs with the header's secondary items, the group that folds into
   the More sheet below 1120px, not in the primary row. At 1024 it must be reachable from the More
   sheet. That list is compiled into the bundle (`assets/index-*.js`), not present as markup in any
   page, so it cannot be added by a repository patch: it is one entry in the app source, in the
   "Explore" group of the More menu, the array that currently holds jobs, pathways, scholarships and
   courses & events, in the shape `{key:'forms', label:'Official forms', desc:'Every official form,
   mirrored with the date it was last verified', Icon:...}`. The static `pw-snav` on the prerendered
   pages already carries the link (that patch is applied), which is what the page shows today while
   it is outside the shell.
5. **Weight.** `forms.css` is linked only by this page. Nothing about this route may be added to the
   main bundle; if the app needs a route entry, that entry is a few bytes, and the page's own CSS and
   HTML stay page-scoped.

## What the two dates mean

`generated_at` is when the page was written. `probe_at` is when the publishers were actually checked,
and that is what the page prints as "last sweep" and what every row prints as its verified date. They
are separate on purpose. `emit` only applies a probe it did not run, so a rebuild, a re-emit after a
crash, or an integration run must not re-date 46 files nobody touched. `emit` prints a warning when
the probe it is applying is more than six hours old.

Consequence for a deploy: run `python3 forms/build.py all` (probe then emit, about 35 seconds) before
pushing, so the page carries today's date. A bare `emit` keeps the date of the last real sweep, which
is the honest answer but not the one a reader expects on launch day.

## Why the zeros are zeros

The headline line is arithmetic, not reassurance: 46 documents = verified + awaiting re-check + taken
down + removed at the publisher + retired editions + never fetched. `emit` refuses to write the page
when the parts do not add up (`counts do not add up: 45 rows against 46 documents`), so a document
cannot fall out of the count and leave a clean-looking zero behind it.

Each term has exactly one way to become non-zero. `unverified` needs three consecutive transient
failures on the same row. `changed` needs a hash that differs from the stored one and a second probe
that agrees. `retired` needs a superseded edition that 404s, which is NCSBN replacing a file rather
than a fault. `removed at the publisher` needs a 404 on a live edition. None of them can move on their
own: they only move when a probe ran, and the sweep date printed beside them is the probe's own time.
A probe older than six hours warns on stderr, and a build with no probe at all keeps the previous
sweep date rather than inventing today's.

## How a notice change is reported

A notice page is tracked by its words, never by its bytes, because SCFHS and TruMerit put per-request
nonces in the markup. Two more things on those pages move without the words changing, and both were
producing false "notice changed" events: the `Last updated: dd/mm/yyyy` footer stamp, which SCFHS bumps
whenever it touches a page, and the feedback widget, whose text is `84% of users said Yes from 437
Feedback`. `notice_text()` strips both before hashing and keeps the publisher's stamp separately as
`publisher_updated` in the manifest, so it is recorded rather than discarded.

Measured on 8 December, against Wayback copies: the Mumaris FAQ hashes **identically** to its 2
December capture once the stamp and the counter are out, so the only thing that had moved was the
footer. The SPLE dates page still differs, because it really changed (below). That is the test the
normaliser has to pass: no event for a republish, an event for a moved date.

The words themselves are kept in `cache/notices/<id>.txt`, so a real change is logged as the sentence
that moved (`was "…", now "…"`) instead of a hash nobody can act on. The cache is not committed: the
first sweep on a new checkout writes the baseline. State carries `notice_hash: 2`; a checkout with an
older value re-baselines every notice once instead of reporting twenty-one false changes.

What the 8 December sweep found, for the record, and how it was settled:

- All three notices moved in the footer stamp only. Take today's page text, put the previous
  `Last updated:` value back, hash it, and the result equals the hash recorded at the previous sweep
  exactly, for all three pages. That is the technique to use whenever a notice change needs explaining:
  an exact match after reverting the chrome proves nothing else moved.
- The Mumaris FAQ also took one vote: `80% of users said Yes from 112 Feedback` became `113`.
  Reverting the stamp and the counter to (07/12/2026, 80%, 112) reproduces the recorded hash exactly.
- The SPLE dates table really did change, but between the 3 November Wayback capture and the 7
  December sweep, not on the 8th. Second window moved from `1 February - 25 February 2027` (closed) to
  `31 January - 18 February 2027` (open), and Tenth `1 November - 24 November 2026` closed with the
  calendar. Everything else in the table is unchanged. The pathway page was written on 7 December, so
  it already reflects the new window: nothing on the site carries the superseded dates.

### One nav, not two

Measured on e3ebc19, not assumed. The prerendered pages carry a static `pw-snav`; once the app bundle
runs, that nav is gone from the DOM (`--dump-dom` on `/pathway/snle/` shows zero `pw-snav` nodes after
hydration, while a page without the bundle still shows one). So the app takes over `#root` for its
routes and the shell's header is the only nav that renders.

That decides the question in one direction and leaves the other open:

- **No double nav, ever.** Inside the shell the static nav is removed with everything else, so the
  "Official forms" link in `pw-snav` cannot appear beside the shell's nav. The More-sheet entry is
  therefore the only way the link is reachable once the page is inside the shell, which is why that
  app-source line is not optional.
- **The content is the risk, not the nav.** Because the app re-renders `#root`, a `/forms/` route
  written the way the other routes are written would discard the generated HTML and render from the
  manifest in the browser: no crawlable rows, no no-JS fallback, and a layout shift while it waits for
  the JSON. The route must therefore either leave the prerendered content mounted and add only the
  frame around it, or render identical markup from the manifest synchronously. The first is cheaper
  and keeps the page honest; the second needs the manifest inlined at build time, which adds weight to
  a page that currently costs nothing.
- **Until then** `forms/index.html` is served as a static page with its own `pw-snav`. It works, it is
  crawlable, and the only thing missing is the shell.

## The cadence claim is earned, not asserted

The note under the tables used to say, unconditionally, that the files are re-checked every five
hours. On 14 December the scheduler stopped for ten hours and the page went on promising it, while
the stamp read `last sweep 14 Dec 2026` and could not tell a sweep five minutes old from one fourteen
hours old. The sentence was then removed, restored, removed again and restored again by hand that
day: three hand-edits, three wrong pages. The sentence is not the defect. The process was.

So the page now makes no cadence claim at all. `build.py` writes no interval anywhere: the note under
the tables says what the re-check is ("Files are re-checked with conditional requests ..."), the
stamp says when the last sweep was, in UTC, and each row says the day that file was last read. A
reader is told facts and asked to draw no conclusion about how often we come back, which is the only
honest shape while the cron delivers about 1.5 runs a day against the five its expression asks for
(see The floor, below).

What keeps a claim from coming back is not this document. It is `scripts/check-page-claims.mjs`,
which the smoke workflow runs against the BUILT pages, where the copy and the prerendered stamp meet:

    node scripts/check-page-claims.mjs dist/forms/index.html
    node scripts/check-page-claims.mjs --stamp-is-render-time dist/documents/index.html

It parses any "every N hours" claim out of the built text and fails the run when the stamp cannot
support it. `/documents/` prints its stamp from the manifest in the browser, so for that page the
check asserts the ABSENCE of a stamp in the bytes, and a stamp reappearing there is a regression to a
number baked at build time.

To prove the page is clean by hand, build it and assert the phrase is absent:

    cd forms
    python3 build.py emit
    ! grep -q 're-checked every five hours' index.html   # expect no match
    grep -o 'last sweep [^<]*' index.html                # the stamp a reader sees

There is no second state to test. The sentence has no conditional path any more: it is not written at
all, so a test that walked the "promise kept" branch would pass by never reaching the code it claims
to check, which is the failure this section exists to prevent.

## The floor

`scripts/dispatch-forms-floor.sh` starts `forms-recheck.yml` when the sweep has not landed, on the
path that actually fired on 14 December. It is the same shape as `scripts/dispatch-feeds-floor.sh`,
with guards that one does not need.

What the schedule actually delivers, measured on 17 December: `forms-recheck.yml`'s cron asks for
five-hourly and produced eight scheduled runs in its whole history, 5h30m to 36h58m apart, about 1.5 a
day against 4.8 asked for. `floors.yml`'s own hourly cron is no better: four fires in twenty-three
hours against twenty-four due. The dispatch rides the push trigger, which is the only element with
delivery behind it, and the gate is the cadence itself, so a sweep goes at the first push after the
last success passes `cadence_minutes`.

- It asks whether anything has started since the last success, not how old the data is. A run of
  `forms-recheck.yml` created after `last_success` is an attempt. No attempt, and an age past the
  cadence, is `stale-unattempted` and it dispatches - true on the first floor cycle after a missed
  slot. Age alone could not tell "nothing has tried" from "something is trying now": the 360-minute
  window this script carried until 15 December could only fire 100 minutes after a 300-minute cadence
  broke, and at 20:16Z that day it declined at 316 minutes while the page went on claiming a five-hour
  cadence it was not keeping.
- The cadence comes from the liveness stamp's own `cadence_minutes`, so the floor and the heartbeat
  cannot disagree about it.
- A run that is not completed is in flight, whatever GitHub calls the state, and the floor leaves main
  alone. The liveness file cannot answer that: it is committed at the end of a successful run, so a
  collector that started three minutes ago still shows a stale file. And `concurrency: forms-recheck`
  with `cancel-in-progress: false` queues a duplicate rather than dropping it, so a blind dispatch
  costs a second full sweep and a second commit.
- A run that finished without moving the stamp is `attempt-not-landed`, recorded with that attempt's
  id, conclusion and age rather than a floor quietly declining again. It is retried as `stale-retry`
  once the attempt is `retry_minutes` (30) old, because a sweep that ran and failed leaves the page
  exactly as stale as one that never ran; the difference is that the stamp says which, and which run
  it was.
- If the API cannot be read it does not dispatch. A duplicate sweep is a write on main; a missed sweep
  is the state the page now reports honestly, naming the last completed check.
- Every evaluation writes `state/liveness/forms-floor.json` with the decision, the age, the last
  success, the attempts since it and the last attempt's id, conclusion and age, whether or not it
  dispatched. A floor that saw a sweep fail has to be separable from one that saw nothing try. A floor that has been finding
  no work has to be separable from a floor that never ran.

### A change to this script cannot be tested by editing it

These floor scripts are self-re-executing, and that has a consequence anyone working on them has to
know before they start. At the top of a run the script fetches `origin/main`, and if the checkout is
behind it runs `git reset --hard origin/main`. Then it reads its own body out of `origin/main` with
`git show origin/main:scripts/dispatch-forms-floor.sh`, writes that to a temp file and execs it. So an
uncommitted edit to the working copy is discarded twice before it can run: once by the reset, and once
by the exec, which runs the committed body rather than the file on disk.

The blunt rule: you cannot test a change to one of these floors by editing the working copy, and any
test that appears to show your edit taking effect is showing you something else. Commit the change
first, then prove it with `DRY_RUN=1` on the committed bytes.

The corollary, which is what made this cost an evening on 23 December: a proof that extracts a block
and sources it in isolation proves the block, not the script. Both proofs can be true and only one of
them is about the thing being changed. The block that held a dispatch passed its isolated proof and
never ran in place, because the file it was written into was never the file that executed.

### The trigger-in-flight hold

The Actions run list is eventually consistent. On 23 December a dispatch at 08:59:56Z was evaluated
again at 09:00:32Z, the run list still did not show it, the floor decided `stale-unattempted` and
dispatched a second sweep. The floor knows better than the run list does, because it pushes the
trigger file itself.

So the last thing before the act gate, after every writer of `decision`, the script reads its own
trigger file's push time out of the repo it is running in:

    git -C "$REPO" log -1 --format=%ct -- forms-recheck.trigger

A push inside `TRIG_MIN` (default 20 minutes) sets `trigger-in-flight` and does not dispatch: a sweep
is already on its way, on the record rather than on the run list. A push time that cannot be read sets
`trigger-unreadable` and does not dispatch either - a check that fails open on an empty read is how the
duplicate got there in the first place. Both states are named in the stamp, so a held cycle is
separable from one that found nothing to do. Prove the hold with `TRIG_MIN=600` (it holds) and
`TRIG_MIN=1` (it does not), and use `DRY_RUN=1` for both: a proof run must never be able to do the
thing it is proving.

Two modes, because one shell call cannot wait for a sweep: `check` decides and dispatches, `verify
<last_success> [seconds]` polls for the liveness stamp to move past that value. Test the decision
without touching main:

    DRY_RUN=1 REPO=/path/to/clone bash scripts/dispatch-forms-floor.sh check

Prove every branch, not only the dispatch. `RUNS_JSON` points the script at a saved runs response
instead of the API, and `CADENCE_MIN` / `RETRY_MIN` move the two thresholds, so all six states are
reachable offline: `inside-cadence` (age under the cadence), `stale-unattempted` (over it, with no run
created since the last success), `in-flight` (a run not yet completed), `attempt-not-landed` (a run
finished under `retry_minutes` ago without moving the stamp), `stale-retry` (that run is older than
`retry_minutes`) and `api-unreadable` (a runs body that is not JSON). A floor that has only ever been
seen to dispatch has not been tested at all. Run it with bash: it uses arrays and here-strings.

The floor commits its own stamp only when it reaches a settled decision, and skips the commit when
the previous one is under an hour old and nothing has changed. It never commits on `in-flight` or
`api-unreadable`, because a stamp landing during a collector run can make that run's push fail, and a
rejected push is the failure this whole page has been rebuilt around. No commit in those two states is
a decision, not a fault.

Where the stamp can live depends on nothing on main firing on an unfiltered push. As of 14 December
every push trigger on main is path-filtered (cv-rebuild, documents-recheck, feeds-refresh,
forms-recheck, jobs-carry) and the only unfiltered push trigger in the repo is on the source branch,
so a stamp commit starts no workflow. Adding a workflow with a bare push trigger on main would change
that, and this paragraph is the thing to update when one is added.

If the lane's wakes stop, the floor stops with them, and the page is what catches it: it stops
claiming a five-hour cadence and names the last completed check with its UTC time. That is the order
of failure by design. The mechanism that keeps the sweep alive can disappear without the page going
on asserting a cadence nobody is keeping. Until the Worker replaces it, a missing or stale
`state/liveness/forms-floor.json` is the thing to look for when the page's note has turned into the
fallback sentence.
