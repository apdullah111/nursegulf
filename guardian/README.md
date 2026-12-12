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

Paths inside the scripts assume /tmp/mo and /tmp/ngrun; copy them there after a clone, or run them from here with the paths adjusted.

This branch triggers no workflow: smoke.yml runs on pushes to `source`, jobs-carry on pushes to `main` touching jobs paths, feeds-refresh on a push touching `feeds-refresh.trigger`, and the rest on schedule or dispatch. Verified 12 Dec 11:14 against the workflow files at origin/main.
