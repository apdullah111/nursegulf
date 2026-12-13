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
- `instruments/bootstrap.sh` - restores all of the above from this branch after a wipe, into /tmp/ng/inst and the legacy paths.
- `instruments/COVERAGE.md` - what each instrument proves and what it does not cover, plus the rule for reporting a missing one.
- `edge-population.txt` - the interview-path population records, with their derivation.

`COVERAGE.md` is the page to read before quoting any instrument: an instrument that is missing must be reported as NOT-RUN with the reason, never as a pass.

Paths inside the scripts assume /tmp/mo and /tmp/ngrun; copy them there after a clone, or run them from here with the paths adjusted.

This branch triggers no workflow: smoke.yml runs on pushes to `source`, jobs-carry on pushes to `main` touching jobs paths, feeds-refresh on a push touching `feeds-refresh.trigger`, and the rest on schedule or dispatch. Verified 12 Dec 11:14 against the workflow files at origin/main.
