# NurseGulf boundary state

Owner of this file: the site guardian task agent. Written by it, read by it. Main (the parent agent) is the only route to the user.

## WHAT THIS FILE IS

The guardian's working ledger: what is serving, what was measured, with which instrument, at what minute, and what is still open. Rebuilt from scratch at 11:11 EET on 12 December 2026 after the third workspace wipe of the day, which also destroyed the copy that had been treated as canonical.

DURABILITY, main's orders of 11:11 and 11:15 on 12 Dec: this file and the instruments belong in the nursegulf repo on a branch nothing else writes (a `guardian` branch), so a wipe costs a clone instead of a rebuild. The branch is a FLOOR, not a live mirror: the local copy is the live ledger, and STATE.md goes to main only when it has materially changed or after a rebuild - not every cycle. Until the branch lands this copy is as disposable as the last one.

## REBUILD RECORD

- 11 Dec 04:48 EET: first rebuild. Everything lost.
- 11 Dec 09:25-09:28: second rebuild. /home/sandbox/nursegulf came back empty, /tmp survived.
- 12 Dec ~11:10: THIRD WIPE. Lost: /home/sandbox/nursegulf (boundary/STATE.md and README.md), the whole workspace /tmp (/tmp/ng, /tmp/ngrun, /tmp/mo, the repo clone), /downloads, and the tools-box copy /tmp/ngstate/STATE.md. The site itself was unaffected.
- What survived every time: the tools CLI, /memory, and the workspace toolchain (Chrome, node 22, python3 with websocket-client 1.9.2 and PIL).
- THE BRANCH LANDED 11:16 (main): `guardian`, cut from main at 04a39ce7, head 1aec9604, holding guardian/STATE.md, guardian/README.md and guardian/instruments/ (seven scripts at 0755, names intact so `from ex import Drv` resolves). Read-only clone works from this box over https with no credential: `git clone -b guardian https://github.com/apdullah111/nursegulf.git`. Push still has no credential here; main's lane pushes when needed.
- AFTER A WIPE: `sh /tmp/guardian/guardian/instruments/bootstrap.sh` clones or pulls the branch and restores every instrument to /tmp/mo, /tmp/ngrun and /tmp/ng/uptime. Proved 11:16 by deleting /tmp/guardian and restoring from nothing: probe ran, entry index-D56pv8Yi.js.
- Branch STATE.md is the 11:14 snapshot; the local copy here is the live ledger and is newer. Per main 11:15: the branch is a floor, not a mirror.

## HOSTS AND REFS

- pages.dev (https://nursegulf.pages.dev) builds from the `cf-root` source ref.
- github.io (https://apdullah111.github.io/nursegulf) serves the built dist copy carried on `main`.
- Consequence, measured: the entry bundle pages.dev serves is a build artifact of cf-root and is never committed to main; main's index.html names its own entry (index-BuqZ9F-B.js on 12 Dec). All main-side entries 404 on pages.dev and pages.dev's entry 404s on github.io. This is expected, not a defect.
- Writer tip is resolved with `git ls-remote` at report time, never from a local ref alone.

## TODAY'S DEPLOYS (12 Dec, pages.dev entries)

- 23:12 (11 Dec) index-RLjZyDmA.js, served until 06:02
- 06:02 index-C-_vNUVN.js
- 08:36 index-Bru08R1f.js
- 09:07 index-DhbRtJcQ.js  (template fixes landed: see below)
- 10:09 index-D56pv8Yi.js  (serving now, unchanged at 11:11)
- Earlier that night: B-yW10Ky 21:58 -> B-SySNqO 22:38 -> Cz7C5dxY 23:09 -> RLjZyDmA 23:12

Five-route counts, 390x844 DPR 2, cold profile, unthrottled functional count, read 11:11 on index-D56pv8Yi.js: / 2,113 chars; /interview/ 4,423 with 58 photo tiles (ph-tile, classified by image path) and 0 broken images; /cv/ 968; /jobs/ 716; /events/ 3,207. Zero console errors, zero network failures, zero 4xx/5xx on all five.

## DEPLOY TREE BAND

- Re-anchored by main's order, recorded with its commit: 2,720 files at origin/main ebd66c3e, read 10:11 EET 12 Dec. Band +/-4% = 2,611 to 2,829.
- Provenance for that anchor: cf-root tip 8241dfb5 dated 08:08:12Z ("jobs: carry the feed the site serves", main fcf4c6f5); the served entry changed at 08:09Z.
- Retention rule: keep the six most recent entries and every asset any of them names, delete everything else; feed directories excluded by name with .git and .github. At 08:41 the tree held exactly six entries (B22jdO0D, BYK8bX4E, B_EA82KH, BuqZ9F-B, CAg4it9N, CszCDy0o); DQHaD3gP and AfeT0BLL were removed by the 08:36 publish.

## ACADEMIC FEED (jobs/demonstrator/index.json)

- Current generation 2026-12-12T08:07:46Z: 34 rows, 18 employers, per country US 5 / CA 4 / GB 5 / DE 4 / AU 3 / IE 3 / OM 9 / EG 1. Declared count and country_counts both agree with the rows (CONSISTENCY OK).
- Movement today: 44 rows (gen 2026-12-11T15:28:29Z) -> 30 (gen 2026-12-12T07:50:31Z) -> 34 (gen 08:07:46Z).
- Gone and staying gone vs the 44: ca-cnc-10764, ca-cnc-10780, squ-1436, squ-1462, squ-1463, squ-1464, squ-1465, squ-1466, squ-1467, squ-1473.
- Dropped and restored in the same 20 minutes: de-teach-de-asklepios-1548f83285, -76c8e3fc76, -7dadd2da18, de-teach-de-drk-kliniken-45042e1c55.
- DEFECT SEEN ONCE, in the 07:50Z generation only, now superseded: country_counts summed to 34 and claimed Germany 4 while jobs[] held 30 rows with no German row. The count map was not recomputed after the row filter. Reported to main 10:13 as a mechanism, not a page fault. Standing check: any declared total that disagrees with the rows it describes.
- ACADEMIC tab: still flat at 11:12 on index-D56pv8Yi.js - 34 country-name leaves, all 12px, 0 headings, header line "34 open posts from 18 employers", per-country card lines 5/4/5/4/3/3/9/1 matching the feed. Main's required order when it lands: America, Canada, Britain, Germany, Australia, Ireland, Saudi, UAE, Qatar, Oman, Egypt.

## SERVED EDGE PROBE

- NOT-RUN from 12 Dec 11:10 until the population is re-derived. The 39-id list (28 interview ids that left the bank plus 11 cards kept with the page withdrawn) lived only in the lost files. Per main: keep the NOT-RUN line rather than a remembered total, and when re-derived write the list down in the durable branch with its derivation.
- Last reading before the wipe, 10:39 on index-D56pv8Yi.js: pages.dev 39 probed, 39 stale-tombstone, 0 stale; github.io 39 probed, 39 retired (404/404); none new since the previous cycle.

## /plan/ (main's 10:01 ask, per-deploy cadence confirmed 10:05)

Read 10:02-10:05 on index-DhbRtJcQ.js, re-read 11:12 on index-D56pv8Yi.js (4,193 chars, heading present, 10 steps, no console errors).

- Three questions, chip-based: 3 stage chips, 5 path chips, 3 aim chips, with a live counter ("Two to go" -> "One to go" -> plan).
- Answering all three: rendered text 1,792 -> 4,193 chars; URL /plan/?stage=student&path=snle&aim=licence; heading "Saudi Arabia - Still studying - The licence"; "Copy this plan as a link"; provenance line naming the pathway page and "checked 7 December 2026. 10 steps."; a BEFORE YOU START caveat about the Egyptian registration; ten numbered steps (8 pathway, 1 practice, 1 free CE) each with an Open it link and its own checked date; a WORTH KNOWING caveat on the SCFHS ordering; a closing "not personal advice" line.
- Cold load of the shared URL in a never-used profile renders the plan with no interaction and NO SPLASH. Main ruled 10:06 that the missing splash on a shared plan URL is correct behaviour, not a gap. Never report it as a defect.
- Instrument rule that produced the read: test a control by element (querySelectorAll on the chip class, then hit-test), never by matching its text, because a chip description can contain another chip's label.

## STANDING RULES FROM MAIN (still in force)

- Every number carries: the profile (390x844, DPR 2, cold cache, 4x CPU, 1.6 Mbps, 150 ms RTT where throttled), the served entry hash, the minute read, and the instrument.
- Never compare served output to a local ref. Resolve the writer tip with git ls-remote at report time, naming sha and minute.
- A missing instrument is a finding: report NOT-RUN with the reason, never a remembered number and never "unchanged".
- Split every page-versus-record disagreement four ways: row wrong, row missing, template wrong, picture wrong.
- A served photograph with no ledger row is a rights problem, not a copy problem.
- Report feed movement by id, not by count. A feed that goes down is not automatically a fault; the question is why it went down.
- Books/tiles/interview counts are not on a daily cadence: report them as unchanged, not as shortfalls.
- Do not message other lanes; only main, and main relays.
- Nobody removes a photo-wall frame on their own authority, including main.
- Never enable/disable/dispatch/edit a workflow; do not push deploys or merge; do not spend money; do not change DNS or hosting; do not sign in as the user.

## INSTRUMENTS (rebuilt 11:11-11:12 on 12 Dec, each proved on index-D56pv8Yi.js)

- /tmp/ng/uptime/probe.sh - curl-based. Prints ts, host, home, entry, entry_code, interview, consecutive_fail (state in /tmp/ng/uptime/state). Proved 11:11: home 200, entry index-D56pv8Yi.js, entry_code 200, interview 200, consecutive_fail 0.
- /tmp/ngrun/feedsnap.sh - snapshots the academic feed to /tmp/ngrun/feeds/feed-<UTC>.json and prints gen, rows, employers, countries, a CONSISTENCY line (declared count vs rows, country_counts sum vs rows, per-country declared vs rows), and added/gone ids against the previous snapshot. Proved 11:11: 34 rows, CONSISTENCY OK.
- /tmp/mo/ex.py - headless Chrome over CDP, class Drv(base, w, h, dpr, prof): nav(path, wait, cb), ev(js), text(), tap(x,y), tap_center(), rect(js), tap_js(js), tap_text(needle), shot(path), net(), throttle(), unthrottle(), close(). Captures window errors into window.__errs and network events into .events. Proved 11:11: home 2,113 chars, entry read back.
- /tmp/mo/hb.py - five-route counts with console errors, netfail and 4xx/5xx. Proved 11:11.
- /tmp/mo/tiles.py - tile classes by class name and image integrity on /interview/. Proved 11:11: 58 ph-tile, 58 images, 0 broken.
- /tmp/mo/acadgroup.py - opens /jobs/, taps the splash, presses ACADEMIC, classifies country-name leaves by font size, prints heading order vs main's required order, per-country card lines, header line, and a screenshot. Proved 11:12: 0 headings, 34 card lines.
  - Known gap in the rebuild: its open-pool selector returns 0 where the pre-wipe instrument returned 6. NOT VALIDATED, so the pool count is not reported until it is re-validated against the pixels.
- /tmp/mo/plancheck.py - cold shared-URL read of /plan/: chars, heading present, step count, console errors. Proved 11:12: 4,193 chars, 10 steps, no errors.
- MISSING and not yet rebuilt: the served-edge probe (population lost), nojs/measure crawlability pair, assetcheck, the crawlability script crawlpair.py, sweep, textcheck, count9, simvitals4, and the deploy-lane probe file.

## CYCLE LOG (12 Dec, after the rebuild)

- 11:11 rebuild begins; probe and feedsnap proved; 11:11 five-route counts and tile classes; 11:12 ACADEMIC tab read and /plan/ check.

## DAILY PASS, 12 Dec 11:14-11:15 (fresh readings, no baseline comparison - main's 11:11 instruction)

Live entry index-D56pv8Yi.js (the daily wake text expected index-DOIEJb1s.js, which is not serving).

- Routes: all eleven 200 with their own h1 (/ 2,143 served visible chars; /pathways/ 1,548; /pathway/egypt/ 25,572; /pathway/snle/ 26,395; /pathway/nclex/ 55,005; /pathway/india/ 18,355; /courses/ 11,207; /events/ 3,398; /jobs/ 748; /scholarships/ 1,647; /sim/ 1,380). Unknown path 404. Sitemap 248 URLs, all 200. Instrument: plain fetch with a browser UA, script/style stripped, read 11:14.
- Feeds parse: jobs 2026-12-12T06:35:35Z (20 countries), academic 08:07:46Z (34 rows), courses 11:03:01+02:00 (119), events 10:56:10+02:00 (17), scholarships 08:56:44Z (52).
- Scripts: seven node --check'd (index-D56pv8Yi.js 2,913,846 B, react-vendor, auth/config.js, auth/ng-auth.js 91,311 B, auth/ng-redeem.js, auth/vendor/supabase.js, intro/ng-intro.js): all parse, zero conflict markers. The 8 Dec auth-marker class is clean on this build.
- Secrets: no live secret. "service_role" only in the auth/config.js warning comment; "sb_secret_" only inside the vendored supabase key-prefix test. Anonymous-read 401 checks NOT-RUN (probe lost).
- Licence prohibition scan over all 248 sitemap pages: three pages with restriction language, all known - /credits/ (WHO citation terms), /drugs/noradrenaline and /drugs/vasopressin (Springer "Not open access" over SSC 2021). A.D.A.M. notice on /interview/dar-al-fouad/ still absent. No new page.
- CI smoke green: 48955948179 on e15b611 09:07Z; previous 48954722124 on 3a747e0 08:53Z.
- NOT-RUN this pass, reasons: performance (throttle4.js and profiler harness lost), DMCA public-feed scan (dmca.py lost; gmail subscription alarm live, verified 05:49), unopenable-sources and notice-mismatch scans (scripts lost), interview-index over-promise check (ivcount.py lost), 39-id edge probe (population lost).
