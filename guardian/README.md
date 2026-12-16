# guardian

The site guardian's ledger and instruments, kept here so a sandbox wipe costs a clone instead of the record. Nothing else writes to this directory.

- `STATE.md` - what is serving, what was measured, with which instrument and at what minute; the standing rules; the open items; the rebuild record.
- `instruments/probe.sh` - uptime and entry probe (curl only).
- `instruments/feedsnap.sh` - academic feed snapshot with the CONSISTENCY check (declared totals vs the rows they describe).
- `instruments/ex.py` - headless Chrome over CDP; the driver every browser instrument imports.
- `instruments/hb.py` - five-route character counts, console errors, network failures, 4xx/5xx.
- `instruments/tiles.py` - tile classes and image integrity on /interview/.
- `instruments/acadgroup.py` - ACADEMIC tab read: country-name leaves classified by font, heading order against the required order.
- `instruments/plancheck.py` - cold shared-URL read of /plan/ (chars, heading, step count, console errors).
- `instruments/perf.py` - cold-load timings at one route and profile.
- `instruments/feedage.py` - each served feed's age against its own expected cadence, workflow named.
- `instruments/ivpop.sh` - the interview-path population re-derived from the served bundles, and how each path answers on both hosts (live / stale at the edge / dead).
- `instruments/textcheck.js` - every /interview/ tile classified by the image path in its frame, so a mark in the photo frame is not counted as a photograph.
- `instruments/assetcheck.sh` - served entry and its assets, every retained entry and the assets each names; exits 3 when the retained half could not run.
- `instruments/sections.py` - every route that exists as a page in the built tree, checked 200 on both hosts; a route that is DATA (a directory of JSON) or GATED (answers without being 200 on both) is listed rather than alarmed, so /bank/ answering JSON on one host and 404 on the other is not reported as a missing page. Only a PAGE that is not 200 on both hosts fails it.
- `instruments/prometric_rows.py` - the four Prometric rows on /forms/ read as table rows rather than from page text, because the page holds one large segment and a text search reports the whole page as every row. Proved in four directions on the live page, including the two that must fail.

- `instruments/sweeps.py` - is a sweep dead, from three free sources and no API: the liveness stamp's last_success, the floor's checked_at, and the sentence each host's own page prints, each aged against the clock. A stale sweep with a live floor means the sweep is failing; a stale sweep with a silent floor means nothing is dispatching - two different repairs. It fails safe: an unreadable source reports NOT-RUN, never OK.
- `instruments/jobcheck.py` - whether a jobs row's own link still reaches that employer's posting, by the employer name and a title word rather than by status code: a dead url on the same employer answers 200 with their soft page and still fails, and a live url paired with the wrong employer fails too. A 200 alone cannot satisfy it.
- `instruments/pageink.py` - what a reader is actually told on a page, per host: script, style and tag markup stripped, whitespace normalised, then hashed and counted, because the two hosts' bytes always differ and the visible text should not. It records the entry chunk each page names and treats a difference where neither page names the expected chunk as a failure rather than as lag. It does not cover client-rendered listings - a matching /jobs/ ink hash is the shell only.
- `instruments/bootstrap.sh` - restores all of the above from this branch after a wipe, into /tmp/ng/inst and the legacy paths.
- `instruments/COVERAGE.md` - what each instrument proves and what it does not cover, plus the rule for reporting a missing one.
- `edge-population.txt` - the interview-path population records, with their derivation.

`COVERAGE.md` is the page to read before quoting any instrument: an instrument that is missing must be reported as NOT-RUN with the reason, never as a pass.

Paths inside the scripts assume /tmp/mo and /tmp/ngrun; copy them there after a clone, or run them from here with the paths adjusted.

This branch triggers no workflow: smoke.yml runs on pushes to `source`, jobs-carry on pushes to `main` touching jobs paths, feeds-refresh on a push touching `feeds-refresh.trigger`, and the rest on schedule or dispatch. Verified 12 Dec 11:14 against the workflow files at origin/main.
