# What each instrument proves, and what it does not

An instrument that is missing reads exactly like an instrument that passed. This page exists so that
a gap has to be spoken out loud: every instrument below names its blind spot, and the rule at the
bottom says how a missing one must be reported.

Every instrument is run against the served build, never against a local ref. Every number it prints
carries the entry bundle and the minute it was read. Profile, unless the instrument says otherwise:
390x844, DPR 2, cold cache, 4x CPU, 1.6 Mbps, 150 ms RTT.

## Which copy this is, and which one to patch

This file exists twice and the two copies are not the same file. The copy in this repository - this
one - is a table of instruments. `guardian/instruments/COVERAGE.md` on the `guardian` branch is longer
and carries rule sections this one does not. A patch cut against one does not apply to the other: on
24 December 2026 a patch cut against the guardian copy (pre-image blob 8e784d6c, 169 lines) was
refused here, where the file is blob 852b93d2 at 74 lines. Patch the copy you mean, and say which in
the patch's own message.

## Site and deploy

| instrument | proves | does not cover |
|---|---|---|
| `probe.sh` | home, entry bundle and /interview/ answer 200; the entry hash now serving; a running count of consecutive failures | whether any page renders or says anything; anything past those three URLs; console errors |
| `assetcheck.sh` | the served entry and every asset it names answer 200; every entry in the deploy tree answers 200; every asset those entries name answers 200 | rendering, page copy, console errors, runtime data files a page fetches after load (feeds are `feedage.py`'s job). Exit 3 means the retained-entry half did not run, and that is not a pass |
| `hb.py` | five routes' visible character counts, console errors, network failures, 4xx/5xx | what the text says, layout, images, any route past those five |
| `plancheck.py` | a cold shared /plan/ URL renders its heading and step count with no console errors | whether the plan's content is right |
| `perf.py` | cold-load timings for one route at the stated profile | anything at another profile; a throttled short window truncates and undercounts, so size figures come from an unthrottled complete inventory |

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

| `anon401.py` | for profiles, progress, entitlements and signup_codes, that an anonymous REST read with the site own publishable key is refused, and refused with 401 / Postgres 42501 | writes, storage, RPC, or what a signed-in user can read |
| `asset_audit3.py` | photographs in three separate states: referenced and sourced, referenced and UNSOURCED, unreferenced and served, with names for the last two | whether a licence permits the use, whether a source URL resolves, or anything outside the deploy tree. The three numbers are never summed |
| `ivcount.py` | per interview page, items with a reasoning block versus a bare asked-question list, and the index paragraph as served | whether the reasoning is right, whether a set is complete, or anything behind the gate |
| `dmca.py` | whether any notice in github/dmca for the year names nursegulf or apdullah111: NONE, FOUND with the file and URL, or CHECK FAILED | private notices, other accounts, or filings outside the public repository. CHECK FAILED is a failure to check, never nothing found |

## Support

| instrument | proves | does not cover |
|---|---|---|
| `ex.py` | the CDP driver every browser instrument imports | nothing on its own |
| `cdp.js` | the same driver for the node instruments (`textcheck.js`, `measure.js`, `sweep.js`, `simvitals4.js`), so a fix reaches all of them | nothing on its own |
| `bootstrap.sh` | every instrument is restored from the guardian branch after a wipe | the ledger's history beyond the branch, and anything not committed and pushed |

## The rule

- If an instrument is missing, the item it covers is **NOT-RUN with the reason**. Never a remembered
  number, never "unchanged", never silence.
- If an instrument runs but covers only part of the question, say which part it covered.
- A partial run is reported as partial. `assetcheck.sh` exits 3 for exactly this reason: the served
  entry can pass while the retained-entry half never ran.
- An instrument that has not been validated against a case seen with the eyes is not quoted as a
  population.

## A host serves a build, not a branch

github.io serves the BUILT artifacts the publish carried, not main's src tree, so main's src can
diverge from what a host serves - and on 24 December 2026 it did: main at f6450b09a carried no
`src/prerenderedRouteBody.tsx` while the host served the built change. Every question of the form
"is X on main" therefore has two answers and they can differ: main's tree, and main's build. Say which
one is meant. main's src is not the source of truth for what a host serves; the served build is.

COVERS: nothing on its own. It is a rule for reading every other instrument's output.
DOES NOT COVER: how far main's src can drift before someone reading it to understand the live site is
misled. That is open, and it belongs to the publish lane.

What it cost, measured on 24 December 2026:

- A branch reading is not a host reading. Two lanes reached opposite conclusions and both were right
  about different questions: "main does not carry the patch", true of main's tree, and "github.io
  serves it", true of the built artifacts.
- A stamp is not the behaviour. github.io's `build-id.json` named source `3d58eb8a` from 07:53:50Z
  while the host still served the previous HTML, because the publish was killed between its asset and
  pages phases and completed at 08:22Z.
- The decisive test is the behaviour on the served bytes - the page a reader loads, the instrument
  that samples it. When a reading is in doubt, measure the behaviour rather than the artefact that is
  supposed to describe it.

## hostparity.py (in the repository from 24 Dec 2026)

Two hosts, one product: the entry chunk after normalising its hash suffix, the item and case totals, the
sitemap URL count, the own-origin document links, ten sampled documents fetched from both hosts, and each
page's own sweep stamp against the liveness record.

COVERS: whether the two hosts serve the same product and the same bank, and whether a page's own claim
about its last sweep agrees with the only independent record that the collector ran.
DOES NOT COVER: whether a page renders or says anything right, anything a page fetches after load, or
github.io's build clock - that host's built_at is a content clock there and is reported as informational
rather than compared.

EXIT CODES: 0 every comparable field agrees; 1 a field differs, or a page disagrees with the record; 3
NOT-RUN, which is never a verdict; 4 LAG - a page behind its record with NO publish landed since the record
was written, the minutes named, informational. A page behind the record after a publish is exit 1, because
then the publish failed to carry the file rather than simply not having run yet. An unreadable publish stamp
keeps the red, because a lag nobody could classify must not inherit the word LAG.

Why the distinction exists: the benign case fires several times a day, whenever a collector lands between
publishes, and a gate that fires routinely for a benign reason is one people learn to read past - the same
failure as a gate that stopped firing. The page's claim and the record disagreeing is still not nothing, so
the severity does not go to zero either; it gets its own word and its own exit code.

## edgeprobe.py (rebuilt 13 Dec 12:11)
The served edge probe from item 15 of the heartbeat. Reads the 39 retired ids from guardian/edge-population.txt (the "== STALE ON PAGES.DEV 39 ==" section, so the population is the derived anchor, not a hand list), then requests /interview/<id>/ plain and cache-busted on both hosts and buckets each id: stale = 200 plain and 404 busted on pages.dev; dead = 404 both ways. 156 requests in about 1.5s with 10 threads. Replaced the lost node check-served-probe-5b2f0a34.mjs and the lost /tmp/u-deep.txt.
COVERS: whether pages.dev still serves a retired path, and whether github.io has purged it.
DOES NOT COVER: what the stale page says, or whether it is indexed.

## fps.py / fpsctl.py (built 13 Dec 12:36)
Frame timing from requestAnimationFrame deltas over a measured window: 390x844 DPR2, cold cache, 4x CPU throttle and 1.6 Mbps / 150 ms RTT by default, static and scrolling. fps.py takes a route; fpsctl.py takes any URL and any CPU rate, and about:blank as the control that proves the harness can reach 60 fps.
COVERS: the browser's own frame cadence on one route, and, by hiding elements and re-measuring, which layers pay for it.
DOES NOT COVER: a phone. This box has no /dev/dri and the driver launches Chrome with --disable-gpu, so every frame is software-rasterised; a blurred or filtered layer costs far more here than on a phone GPU. Treat a low reading as a lower bound and a floor to investigate, never as the phone's frame rate. The share of frames over 16.7 ms is inflated by jitter at the vsync boundary (a 16.8 ms delta counts); quote p50 and p95 instead.

## load100.py / load_sustained.py (built 13 Dec 12:35)
load100.py fires N concurrent GETs of one URL as a burst, R rounds, each request carrying a distinct query string; load_sustained.py keeps N workers in flight for S seconds and counts completions per second. Both print wall time, requests per second, latency p50/p95/worst and the status spread.
COVERS: what one client box sees at a given concurrency, and whether anything is refused (429, 5xx).
DOES NOT COVER: origin capacity, or a fleet. One box, one uplink, Python threads, and a query-string cache-buster whose treatment by the edge cache cannot be seen from here. Burst and sustained are different quantities; name which one a figure came from.
