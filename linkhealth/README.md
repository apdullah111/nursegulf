# Link health for NurseGulf

Every course, event, job and scholarship link is checked on the refresh. A record whose
link gives an error, has moved off its own page, or has closed comes off the site. A record
that is up but no longer says what the feed claims is flagged for a human, not removed.

Owner's instruction, 8 Dec 2026: "any course or link that when opened gives an error, has
changed, or is closed comes off the site entirely; only working things stay."

## Run it

```
python3 linkhealth/check.py --feed all --budget 1200     # the pass
python3 linkhealth/check.py --report                     # what the last pass found
python3 linkhealth/check.py --only-strikes --force       # the second reading, before removal
python3 linkhealth/check.py --recheck-removed            # restore providers that came back
python3 linkhealth/check.py --restore courses:some-id    # put one record back by hand
python3 linkhealth/test_check.py -v                      # 28 tests, no network
```

`--budget` is wall-clock seconds. A pass that runs out of budget stops cleanly, saves its
state and leaves the rest for the next pass: records are checked oldest-first, never-checked
first, so nothing starves. That is what makes a full sweep possible inside a 5-hour refresh.

Wired into the existing refresh: `python3 jobs/build.py liveness` runs the jobs feed through
this checker, and `jobs/build.py emit` then drops the rows it has removed. For the other
three feeds, run `--feed courses,events,scholarships` in the same refresh, before the push.

That builder lives on the `feed` branch only (jobs/RUNBOOK.md section 5); this branch carries
no jobs builder, so the command above is not runnable from a checkout of `main`.

## What counts as what

Every reading becomes one of four verdicts. Only one of them can ever remove a record.

| verdict | examples | effect |
| --- | --- | --- |
| `alive` | 200 and the page still names the record; a redirect that lands on the same record | strike count reset to 0 |
| `dead` | 404, 410, 500, DNS failure, refused connection, timeout, redirect to a homepage or an index, redirect to a page that no longer names the record, a 200 that says "no longer available" / "position filled" / "registration closed" / "this event has ended", delisted from the source's own open-postings list | one strike |
| `flag` | page is up but the free certificate now costs money, or the fee moved | nothing removed, listed in `--report` |
| `unknown` | 403/401, 429, 502/503/504, robots.txt disallow, an empty page, a JavaScript shell, a page with no title match, **any error inside the checker**, and a host our own network cannot reach at all | nothing at all: no strike, no reset |

Two rules do most of the work of keeping a good record on the site:

* **Two strikes.** One `dead` reading marks the record and it is rechecked on the next pass
  (`--only-strikes`). Two consecutive `dead` readings remove it. A single timeout does not
  delete a good course.
* **An unreadable page is not a dead link.** `unknown` is a separate verdict in the code,
  not a comment: it cannot increment a strike, and a checker crash is an `unknown`. A page
  whose title we cannot find is `unknown` too, because the usual cause is JavaScript, not
  closure.

One exception, and it is worth stating plainly because it is the one place the safety
property does not hold. A timeout, an unreachable host, a DNS failure, a refused connection,
or a 500, 501 or 505 is dead-eligible: a page that answers with a server error on two
separate readings is not a page a nurse can use, and calling it unknown forever would leave
broken rows on the site. It is bounded three ways. The readings must be consecutive, from two
different passes. At the moment a record would be removed on one of those reasons the checker
makes one extra confirmation read of the same URL and removes only if that read fails the
same way, so a transient blip at a healthy host cannot line up twice by coincidence. And the
archive entry for that removal carries the status class and every reading behind it, not just
a date, so a posting that vanished during a bad hour at its host says exactly why and comes
back with `--restore`.

Hosts that answer 404 to a script while the posting is live (`WAF_HOSTS` in the code:
`jobs.lifepointhealth.net`, `jobs.chs.net`) can never produce a `dead` verdict from a status
code; only what the page says can. A host whose root fails the same way as the record reads
`unknown: host_unreachable_from_checker`, because a whole host being unreachable from the
checker is a fact about the checker's network.

## Files

| file | what it holds |
| --- | --- |
| `state.json` | one row per record: url, last check, verdict, reason, HTTP status, landed URL, strikes |
| `removed.json` | every removed record, whole, with failure type, HTTP status, landed URL, date and the readings that removed it |
| `removals.jsonl` | append-only log: one line per removal, and one per restore |
| `flagged.json` | content changes waiting for a decision: record, flag, detail, first and last seen |
| `report.json` | the last pass: counts per feed, every removal, every flag |
| `adapter_cache.json` | the MyCareersFuture open-postings list, reused across chunks of a pass |

Removal is reversible and never needs a re-crawl: `removed.json` holds the record itself, so
`--restore <feed>:<id>` puts it back into the feed file, and `--recheck-removed` re-checks
the archive and restores anything that reads `alive` again.

## Rate limits

A checker that gets the site's IP blocked is worse than no checker.

* One request at a time per host, `LINKHEALTH_HOST_SPACING` apart (default 0.5 s), with a
  global cap of `LINKHEALTH_WORKERS` (default 6). The per-host limit is the one that matters.
* 429 and 502/503/504 back off (honouring `Retry-After`) and then read `unknown`.
* robots.txt is honoured; a disallowed URL reads `unknown` and its record stays.
* The user agent names the checker and a way to reach the owner, and it does not pretend to
  be a browser.
* Where a source publishes its own list of what is open (MyCareersFuture's API), the list is
  read once per pass instead of loading 2,000 pages. If that list comes back incomplete the
  rows read `unknown`: an incomplete list must never look like "everything else was
  delisted".

## Blind spots, stated rather than guessed at

* **WHO Academy** (`whoacademy.org`, 17 courses) serves the same JavaScript shell for a real
  course and a made-up one, and its API path does the same. Nothing fetchable can tell a live
  course from a delisted one, so those rows read `unknown: spa_no_content` and stay. They need
  a different instrument, not a guess.
* **open.edu and nurse.com** answer 403 to every user agent from the checker's network. Their
  rows read `unknown: blocked_403` and stay.
* A page that is up, says nothing about closure, and does not name the record reads
  `unknown: inconclusive_no_title`. Absence of a title match is not evidence of closure.

## What a removal does to the site

* `courses`, `events`, `scholarships`: the record is deleted from `index.json` in place, so the
  page the site serves no longer lists it.
* `jobs`: `jobs/index.json`, `jobs/countries/<CC>.json` and the counts in `jobs/manifest.json`
  are pruned in the same pass, and `jobs/build.py emit` filters by `removed.json`, so a later
  rebuild cannot bring the row back.
