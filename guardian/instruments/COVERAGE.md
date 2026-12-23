# What each instrument proves, and what it does not

An instrument that is missing reads exactly like an instrument that passed. This page exists so that
a gap has to be spoken out loud: every instrument below names its blind spot, and the rule at the
bottom says how a missing one must be reported.

Every instrument is run against the served build, never against a local ref. Every number it prints
carries the entry bundle and the minute it was read. Profile, unless the instrument says otherwise:
390x844, DPR 2, cold cache, 4x CPU, 1.6 Mbps, 150 ms RTT.

## Site and deploy

| instrument | proves | does not cover |
|---|---|---|
| `probe.sh` | home, entry bundle and /interview/ answer 200; the entry hash now serving; a running count of consecutive failures | whether any page renders or says anything; anything past those three URLs; console errors |
| `assetcheck.sh` | the served entry and every asset it names answer 200; every entry in the deploy tree answers 200; every asset those entries name answers 200 | rendering, page copy, console errors, runtime data files a page fetches after load (feeds are `feedage.py`'s job). Exit 3 means the retained-entry half did not run, and that is not a pass |
| `hb.py` | five routes' visible character counts, console errors, network failures, 4xx/5xx | what the text says, layout, images, any route past those five |
| `hostparity.py` | that the two hosts serve the same product: item and case totals, the entry bundle compared on a base-normalised form, sitemap count, document counts, and a by-request sample of own-origin PDFs on BOTH hosts - ten per cycle, six of them fixed members whose deletion is the point of the check (the swap B six), the rest rotating. Compares the two pages' own 'last sweep' stamps and their cadence sentence as served, not as intended, and names every deliberate non-comparison as MASKED with its reason on every run (today: the documents probe_at and the per-row last_verified inside the entry bundle, which differ by build moment while the written_at fix is in flight). Exit 1 on any field or sampled file that differs, 3 on 429/503; `--self-test` proves the exit status follows the verdict in both directions, and the last line printed is `exit N`, so a harness that drops `$?` still has the instrument's own claim | that a page renders, that the copy is right, or that a document's contents are what they should be. A manifest count is a claim about the manifest: on 14 Dec both hosts counted 58 own-origin PDFs while six DELETED paths answered 200 on pages.dev and 404 on github.io, which is why the sample asks by request, the six deleted paths in plain AND cache-busted form so the line separates an edge copy (plain 200, busted 404 - waits) from an origin that still serves it (busted 200 - a fix). github.io serves no deploy-source.json, so its build provenance is unknown from served bytes |
| `htmlparity.py` | that the two hosts serve the same PRERENDERED HTML: nine routes by default, base path and hashed asset names normalised, inline script blocks hashed separately with their count printed on every line so a missing block reads off the table without a diff; /about/ is a permanent control at a fixed inline count, which is what turns eight differing routes into a diagnosis rather than a broken comparison; a route that differs while the hosts are a generation or a stamp apart prints LAG and does not fail, on the same 60-minute constant sweeps.py uses, and a page differing only in its sweep-stamp sentence prints STALE-HOST naming the host that has not rebuilt | anything a reader sees after the app mounts, because it reads the served HTML - a difference introduced by client-side JavaScript is invisible to it, which is why it sits beside the runtime checks rather than instead of them. Nine routes unless given --all, so a route outside the default set is compared only on the daily pass. It says the hosts serve the same build, not that the build is correct: on 16 Dec the bundle was byte-identical on both hosts while the HTML carried a six-day-old inline boot script, which is the defect it was built for |
| `prerenderpin.py` | that every served page runs the build `index.html` names on its own host: for each page it reads the entry chunk the served HTML bakes and compares it with that host's `index.html` entry, plus a count of pages that bake none. Default set is `index.html`, every collection page the tree carries under `practice/collection/<id>/` (the spelling the Study cards link to and the build emits), and eleven representative prerendered routes; `--sweep` adds every URL the sitemap announces. Reports STALE (bakes another build), MISSING (the tree carries the page and the host answers 404), and counts pages with no baked entry rather than passing them. `--self-test` asserts the truth table including a planted older entry the old rule passed and the new one fails. Exit 0 all pin the entry, 1 any stale or missing, 3 NOT-RUN | that the page WORKS: a page pinning the current entry can still fail to load its data, which is how the 20 Dec collection failure looked before the pin was read. It reads only the HTML the host serves, so a page whose script src is rewritten at runtime is invisible to it, and it enumerates collection pages from the tree, so a prerendered page in a different directory is not in the default set until it is added |
| `servedbytes.py` (renamed from `servedparity.py` on 23 Dec, because the old name claimed a parity the check does not report) | that the two hosts serve the same BYTES for the files a page fetches at runtime: `/auth/ng-auth.js` and `/auth/ng-auth.css` exact, `/interview/bank.json` exact, `/courses/index.json` and `/documents/manifest.json` as JSON with `build_at`/`built_at` masked and `generated_at` left compared. Each line names its verdict - SAME, TREE-ONLY-DIFFERS (served agree, trees do not: a build transform or a publish in flight, never a finding), DIVERGED (served and trees differ, the publish moved one side), HOST-LAGS-TREE (served differ, trees agree: the host's build has not caught up), or SERVED-DIFFERS-TREE-UNKNOWN - and carries both hosts' hash, the minute, and both branches' blob beside it, resolved with ls-remote and used only when the local ref EQUALS the remote tip. A divergence seen once is a reading: it is recorded with its first minute and its pair of hashes and becomes CONFIRMED only when the SAME pair is seen again after that verdict's own bound, 10 minutes for DIVERGED and 60 for the two host-lag verdicts. `--self-test` asserts the whole truth table and both clocks and prints SELFTEST PASS or FAIL. The LAST line of every run counts the differences and names them ("2 of 6 file(s) identical, 1 differ - ..."), so a receipt that keeps only the tail cannot read as parity. Exit 0 means no divergence has outlived its bound, NOT that the hosts agree; 1 a confirmed divergence, 3 NOT-RUN when every fetch failed; a file that answered non-200 is printed NOT-RUN and named, never counted as agreeing | that the served content is CORRECT, only that the hosts agree; the reverse direction, a cf-root change main never received; any HTML route or the entry chunk's name, which `htmlparity.py` and `hostparity.py` own; and `/cv/sets.json`, excluded because its built_at is a documented content clock on github.io. `src/App.tsx` cannot be compared: main carries no such file and no host serves it. On 18 Dec the served sign-in script differed for 28 minutes - pages.dev 89,648 B 64695d88d3 against github.io 89,932 B e10d61b877 - and cleared on its own at 15:04:09Z once the host rebuilt, which is why a tree read from a cached ref must never be quoted as the verdict: at 15:04Z this clone still held cf-root db46e63b while the remote was 1a77c0675. `/interview/bank.json` is the control that keeps the instrument honest: the trees disagree on all 245 items while both hosts serve 0 of 245 `correct`, because each build strips it |
| `entryclaim.py` | that each host serves the entry bundle its OWN `/build-id.json` claims: it reads `source_sha`, `built_at`, `entry_name` and `entry_sha256` from each host, fetches that host's entry by its own name, and hashes the bytes it served. SELF-CLAIM-OK or SELF-CLAIM-FALSE per host, SOURCE-AGREE or SOURCE-DIFFERS between them, and ENTRY-DIFFERS printed with its cause rather than as a finding, because the two builds use different base paths (`/nursegulf/` on github.io, `/` on pages.dev) and are different bytes from one source by construction. Every line carries the hash and the minute, and the built_at age is printed as a subtraction. Exit 0 all claims hold, 1 a false claim or a source mismatch, 3 NOT-RUN; `--self-test` asserts the five-case verdict table, and the run was proved both ways against a local fixture that told the truth and then one that claimed a hash it did not serve | that the bundle is CORRECT or that a page runs it; whether the published `source_sha` is the source that was actually built, which is the deploy lane's provenance and unknowable from served bytes on github.io, which serves no deploy-source.json; and any file other than the entry bundle - `servedbytes.py` owns the runtime files a page fetches and `hostparity.py` owns the two hosts against each other. It asks a host about itself, so it cannot see a publish that has not reached a host at all |
| `claimscheck.py` | that the two pages which claim what this site hosts still tell the truth: the header sentences on /forms/ and /documents/ read against the rows that carry them - how many documents are served from this site, how many are link-only, how many the sweep is holding back with their copy down, and whether the counter line agrees with all of it. Exact claim strings, so a reword shows as a change. Counts `fg-ok` AND `fg-changed` rows: a document the page is deliberately withholding is still a document, and on 23 Dec counting only the ok rows made a correct page read as contradictory on both hosts | whether the sentences are any good, whether a document's contents are right, or any page other than those two. A header that says every document is served here, against rows that are not, is the 14 Dec bug: four rows went link-only and the header kept its absolute claim. Does not check that a withheld row's stated reason is true, only that the page says so |
| `plancheck.py` | a cold shared /plan/ URL renders its heading and step count with no console errors | whether the plan's content is right |
| `perf.py` | cold-load timings for one route at the stated profile | anything at another profile; a throttled short window truncates and undercounts, so size figures come from an unthrottled complete inventory |
| `jobsperf.py` | a cold /jobs/ load at the stated profile: when the loading line appears, when the first country list renders, and the index file's transfer, encoded and decoded bytes with its fetch duration | any route other than /jobs/, any other profile, and anything about a real device or a real mobile network - it is CDP emulation in headless Chrome. It measures the app under the constraints, not the reader's carrier |

## Content and structure

| instrument | proves | does not cover |
|---|---|---|
| `tiles.py` | tile class counts and image integrity on /interview/ (loaded vs broken) | whether a tile's image is a photograph or a mark - that is `textcheck.js`; nothing about copy |
| `textcheck.js` | every tile classified by the image path in its frame: photographs, marks rendered in the photo frame, tiles with no image, broken images | whether a photograph is suitable: faces, number plates, children, whether the hospital is what the picture is about, or whether a ledger row exists. A zero here is not a clean photo wall |
| `acadgroup.py` | ACADEMIC tab: country-name leaves classified by font and class, heading order against the required order, per-country counts, header line, open-pool count | whether an Arabic row's English gloss names the right grade, employer-on-card vs employer-on-posting, or whether a link is dead - those are read separately |
| `feedsnap.sh` | one feed generation saved, with added and gone ids against the previous snapshot, and a CONSISTENCY line comparing any declared total with the rows it describes | whether the feed's contents are true, or whether the feed is fresh - age is `feedage.py`'s job |
| `nojs.js` | each route's visible characters in the served HTML, with script, style, comment and tag markup removed - what a crawler sees without running JavaScript | whether the page renders, whether the copy is right, or what a search engine will index. Character counts only, never subtracted from byte counts |
| `measure.js` | each route's rendered visible characters at the profile, with console errors, 4xx/5xx and the entry bundle | correctness of the text, layout, images, or crawler behaviour. Character counts only. The served and rendered figures are only comparable when both come from the same instrument set |
| `feedage.py` | each served feed's `generated_at` against its own expected cadence, with the workflow named as the cadence source | whether the workflow actually fired. A feed whose producer has no cron reports NO SCHEDULE, and its age says nothing about health |
| `ivpop.sh` | the population of interview paths the served bundles reference, and how each answers on both hosts: live, stale at the edge, or dead | whether a stale path is reachable by a real visitor's browser, or anything about pages that are absent from both the bundle and the bank - a build-derived population cannot see those |

| `sweep.js` | a saved frame per route with the entry, visible chars, console errors and 4xx/5xx, and it says when it dismissed the intro splash | whether the frame is right - that is the look; one frame per route, the top of the route, no scrolling |
| `simvitals4.js` | over a window on the running bay: whether the monitor values keep changing, whether the run log gains entries, whether any vital is blank, how many alarms are lit | clinical correctness, alarm logic, the debrief, and any clock - this build's mm:ss stamps are run-log event times, not a clock |
| `count9.py` | nine routes' served HTML: status, title, single h1, visible characters, bytes, and the sitemap's declared URL count | rendering, correctness of copy, content added by JavaScript, any URL beyond the nine |

## Support

| instrument | proves | does not cover |
|---|---|---|
| `ex.py` | the CDP driver every browser instrument imports | nothing on its own |
| `cdp.js` | the same driver for the node instruments (`textcheck.js`, `measure.js`, `sweep.js`, `simvitals4.js`), so a fix reaches all of them | nothing on its own |
| `bootstrap.sh` | every instrument is restored from the guardian branch after a wipe | the ledger's history beyond the branch, and anything not committed and pushed |
| `run.sh` | a command's real exit status, captured without a pipeline so a pager cannot replace it, printed as the last line next to the command that produced it | nothing about the command itself. It cannot tell you what a status means, and it does not fix an instrument that exits 0 while printing a divergence - it only stops the harness from losing the status. On 15 Dec a `python3 hostparity.py 2>&1 | tail -14; echo $?` reported 0 for a run that exited 1, because `$?` was tail's |

## The rule

- If an instrument is missing, the item it covers is **NOT-RUN with the reason**. Never a remembered
  number, never "unchanged", never silence.
- If an instrument runs but covers only part of the question, say which part it covered.
- A partial run is reported as partial. `assetcheck.sh` exits 3 for exactly this reason: the served
  entry can pass while the retained-entry half never ran.
- An instrument that has not been validated against a case seen with the eyes is not quoted as a
  population.

## A checker may only compare like with like

Four instruments this week reported a fault they had not measured, and each failed the same way: it
compared a number it computed from a subset of a page against a number it read from that page's own
summary, without checking that the two counted the same population. On 23 Dec `claimscheck.py`
counted only the `fg-ok` rows on /forms/, read 45, compared that with a counter that also counts the
one document the sweep had taken down, and called a correct page contradictory on both
hosts, every day it ran. So: when a page states its own total, parse that total and reconcile against
it rather than inventing a second denominator and calling the difference a defect. Before an
instrument says a page contradicts itself, it must show the two numbers count the same thing - and
break the page on purpose once to prove the check still notices when they do not.

## A name may not claim more than the check reports

The same family as the paragraph above, with a different mechanism: the check is accurate and its NAME
overstates it. `servedparity.py` on the morning of 23 Dec printed "served parity, 6 files" and exited 0
while /courses/index.json was diverged between the hosts on what a reader sees - a divergence minutes
old, below the bound that promotes a reading to a finding, so both statements were true and together
they read as "the hosts agree". That is now `servedbytes.py`, its first line says what is measured, and
its last line always counts the differences and names them, whatever the exit code says. So: when an
instrument's name, header or exit code can be quoted as a broader claim than the check took, change the
name or the line, not the reader's expectation - and print the count of what differs on every run, not
only when it is bad enough to fail.

## A gate that stopped firing is not a problem that went away

A run list that goes red and then green looks identical whether the problem was fixed or the definition of
the condition changed, and the only way a reader can tell is if the receipt names what the new definition
now classifies. On 23 Dec 2026 the courses sweep's "fail loudly when a course page needs a person" step went
from red to green with nothing changed at the publisher: five Medscape rows had answered 302 to a login
host, and the sweep began classifying that redirect as a login wall instead of a failure. At 11:41 Cairo the
same five URLs still answered 302 to login.medscape.com, and only the classification had moved. So when a
failing condition stops firing, the receipt says which of the two happened - the condition was met, or the
condition was redefined - and when it was redefined it names the rows the new definition classifies, and
leaves the reader's question open rather than closing it with a green run.

## Before comparing any served field across the two hosts

Ask first: is this value the one the source wrote, or the one the host rewrote? Cloudflare
rewrites at build time, so on pages.dev cv/sets.json `built_at` is a build clock (proved: the
served value exists in no committed file). GitHub Pages publishes bytes exactly as committed,
so the same field on github.io is a content clock. Comparing them across hosts compares a build
time with a content time and reads as drift that is not there. Use committed content stamps for
"which host is ahead"; read deployment time only from a field the host rewrites.

## deployclock.py (deployment identity)

`python3 /tmp/ng/inst/deployclock.py` (needs a clone at /tmp/ngrepo or /tmp/guardian; it fetches
the main and cf-root refs itself if they are missing).

Proves whether the live host has taken the branch it builds from, by a clock the build writes:
pages.dev cv/sets.json built_at against the cf-root tip commit time. Does NOT prove github.io's
deployment time - it prints that as UNKNOWN rather than substituting a number that measures
something else. NEVER use the entry chunk name (assets/index-XXXX.js) as deployment identity: it
moves only when the JavaScript changes, so a data-only build keeps the old hash and a fresh
deployment looks old. That mistake produced two false lag reports on 14 Dec, 4.3h and 1.7h.

## edgeprobe.py (retired paths on the edge)

`python3 /tmp/ng/inst/edgeprobe.py`. Population: the STALE section of edge-population.txt (39 ids,
delivered next to this file by bootstrap). 156 requests over 39 ids on both hosts, plain and
cache-busted. Proves which retired interview paths still answer 200 on a host. Does NOT prove why,
and cannot purge anything on *.pages.dev. Report new ids and the direction, never a bare total.

## treeband.py (deploy tree band)

`python3 /tmp/ng/inst/treeband.py [ref]`. Counts files per top-level directory in the built tree
(origin/main by default) against anchors in treeband-anchors.json. Anchors every top-level
directory so a new one reads as MOVED OUTSIDE THE ANCHORS rather than hiding in a total; re-anchors
automatically only an explained move of at most 40 files in a directory. Does NOT know whether a
move was intended - a move it cannot attribute is UNEXPLAINED and exits 2.

## hostdates.py (cross-host data stamps)

`python3 /tmp/ng/inst/hostdates.py`. For twelve served data files, reads each file's own
generated/probe/built stamp on both hosts and reports the gap; beyond a 6h window is DRIFT. Compares
content stamps only (see the field-asymmetry note above). Does NOT detect a change in a file that
carries no date field - those are listed as NO DATE FIELD, not as clean.

## workflows.py (scheduled-workflow watcher, unauthenticated)

`python3 /tmp/ng/inst/workflows.py`. Two public API calls: the workflow list, then the last 100 runs.
For every workflow with a scheduled run it reports the last scheduled run's conclusion and age
against that workflow's own observed cadence (median gap between its recent scheduled runs), so a
silently changed cron is caught by the same check. Verdicts: FAILING, QUIET, OK; a workflow with no
scheduled run in the last 100 is NOT-SEEN and one that only runs on push or dispatch is
NOT-SCHEDULED - neither is a failure. Does NOT see jobs inside a run (a run can succeed with a
skipped step) and cannot read run logs without admin. Report a failure once, then stay quiet until
its state changes. Unauthenticated budget is 60 requests an hour; this costs 2 per cycle.

## prerenderpin.py (a served page's baked build against index.html)

`python3 /tmp/ng/inst/prerenderpin.py [--sweep]`. On 20 Dec 2026 `/practice/c:community_health/` answered
200 on both hosts, carried the right title, and reported that the question batch never arrived, because
the page is prerendered and its HTML bakes one hashed entry chunk. That chunk was the build before the
one `index.html` was serving, so the page ran code the site had already left. It worked in the window
between its own generation and the next publish, which is why the same URL passed at 05:09 Cairo and
failed at 05:41.

The comparison is three served things per host: the page's baked entry, `index.html`'s entry, and the
page's HTTP status. Pages are enumerated in the spelling the build emits, `practice/collection/<id>/`;
the colon spelling `practice/c:<id>/` is still in the tree and is reported as DEPRECATED, informational
only, because a page the build no longer emits can be absent without the site's code being wrong. A page that bakes another build is STALE; a page the tree carries that the host
answers 404 for is MISSING; a page with no baked entry is counted and skipped. It does NOT prove the
page works - a page can pin the right entry and still fail to load its data, which is the next layer
and is what the canary walk and the collection repro cover.
