# Scholarships feed

The page is `/scholarships/`. It reads `scholarships/index.json` at load time, so a data change
is live as soon as it is pushed to `main` - no rebuild needed. That is not true of a rebuild: the
build copies `public/` over the served tree, so `public/scholarships/index.json` on the `source`
branch has to carry the same file or the next deploy will put an older feed back on the site.
That is exactly how the two copies drifted apart on 7-8 December 2026, when the served file had
corrections the source branch did not.

## The rule

A deadline is shown only if it appears on the page the entry cites. Not inferred from a cycle,
not advanced by a year, not carried over from a previous round. Where a date is genuinely
unknown the card says so. An unknown date is honest; a wrong one costs a student a year.

## The fields that carry it

| field | what it is |
| --- | --- |
| `deadline_text` | what the card shows. `YYYY-MM-DD (note)` renders as a dated deadline with the note underneath; any other string renders as plain text; `Not stated on the page` renders as no deadline. |
| `deadline_date` | ISO date, only when the cited page states that exact date. |
| `deadline_source` | the page that states the deadline. Defaults to `url` when absent. |
| `deadline_quote` | the sentence on that page that carries the claim, copied exactly. The daily job looks for it. |
| `link_state` | `live` when the cited page answered this sweep, `dead` when it answered 404 or 410. A dead page keeps the date it last stated and loses the outbound link: the card says the funder's page no longer exists rather than sending a reader to it. A refusal (401/403/406/429/451/503) is not a death and changes neither field. |
| `link_dead_url` | the page that answered 404 or 410, cleared as soon as it answers 200 again. |
| `link_checked` | the day `link_state` was last set, either way. |
| `last_checked` | the last sweep that confirmed the entry. The detail page prints it as "Page checked <date>". It only moves when a sweep actually confirmed something. |
| `check_status` | the last sweep's verdict: `verified`, `no_date`, `blocked`, `unreachable`, `unparsed`, `date_mismatch`, `quote_missing`. |
| `deadline_previous` | set when a date is withdrawn: the text, date and quote as they were, and when they were last seen. |

## The daily job

`.github/workflows/scholarships-refresh.yml` runs `scholarships/refresh.py` at 02:00 UTC, which
is before 5 a.m. in Cairo all year (04:00 in winter, 05:00 in summer). It commits `main` only
when an entry's state or check date moved, then copies the same file to `public/scholarships/`
on the `source` branch so a rebuild cannot revert it.

A page that answers 404 or 410 has gone, not refused. The entry keeps the date it last stated, its
old `last_checked`, and it carries `link_state: dead` with the url and the date. The card then shows
the date and no outbound link, because a reader sent to a page that no longer exists learns nothing
and the site promised him a source. A 401/403/406/429/451/503 is a refusal and is retried with the
link intact; a timeout is not a death either. Only 404 and 410 take the link away.

## What is not served, and why

Only awards that are fully or partly funded are listed. A row whose `funding` is `none` funds nothing, so it is
held out of `index.json` and kept word for word in `scholarships/held-out.json` with the date it was held out.
Nothing is deleted: moving a row back into `index.json` and removing it from that file is the whole of the undo,
and the next sweep checks it again. The sweep reports the count as `held_out_unfunded`, so a rise is visible on
the feed's own record rather than silent. The same rule keeps post-graduate awards out of the bachelor's slice:
those rows stay in the feed under their own level, because a master's or PhD award is part of what this section
is for, but they are never counted as bachelor's rows.

One rule for every file in this feed, and it is the rule that cost a day on 8 December: the two
copies move in the same change, and a change that leaves them different is incomplete.

- Hand-written code and copy change on `source` and are carried to `main`.
- Generated data files - the jobs feed, the scholarships feed, the documents manifest - are
  produced by a script that lives on `main` and flow the other way, `main` to `source`'s
  `public/`. They are never hand-edited in either place.

`npm run build:site` writes `dist/scholarships/index.json` from `public/scholarships/index.json`,
so a hand edit made only on `main` survives exactly until the next deploy and then disappears, and
a hand edit made only on `source`'s copy of the feed is overwritten by the next sweep.

Run it by hand:

    python3 scholarships/refresh.py --report      # table, writes nothing
    python3 scholarships/refresh.py               # rewrite index.json
    python3 scholarships/refresh.py --only ID     # one entry

## What it cannot do

It confirms the sentence that is already on the card. It does not discover a newly published
deadline, and it does not rewrite one that changed: a changed date lands as `date_mismatch` and
waits for a person. Nine entries sit behind a site that refuses automated requests (403/406/429)
or a slow host: they stay `blocked` or `unreachable`, keep their last confirmed date, and their
"Page checked" line stops moving. That is the intended signal - not a bug to paper over. When
one of them matters, open the page and re-verify by hand, then set `last_checked` and
`deadline_quote` from what the page says.

## Adding an entry

1. Open the page you are going to cite.
2. Copy the sentence that states the deadline into `deadline_quote`, exactly.
3. Set `deadline_date` only if that page writes the full date, year included.
4. Set `deadline_source` if the deadline is not on the entry's own `url`.
5. Run `python3 scholarships/refresh.py --only <id>` and confirm it comes back `verified`.

Step 2 is not optional and it is enforced: `python3 scholarships/refresh.py --lint` fails on any
entry that shows a date without the sentence it came from, and the daily job runs that check
before it sweeps. A bare date cannot be committed, so there is no way to add a scholarship and
leave its evidence behind.

## The stage field

Every entry carries `stage`, `stage_quote`, `stage_source` and `stage_state`.

- `stage_state: stated` means the entry's own page states what an applicant must already hold, and
  `stage_quote` is that sentence word for word with the page it came from. `--lint` fails a stage
  with no sentence.
- `stage_state: none_stated` means the page was read and states no minimum. Nothing is inferred
  from the degree level, the funding name or a previous round.
- `stage_state: unverified` means the page could not be read. The entry keeps its last known state
  and the count line says how many are not checked.

The count line reports three groups over the file plus, when it is not zero, how many were not
checked. It describes what entries require, never what the reader qualifies for.

## The order of a sweep

Closed entries are read first, then the ones nobody has re-read in 30 days, then the rest. A
scholarship that reopened and still reads closed costs someone a year, and with six parallel
workers the first batch is what gets read before anything else, so the order is what matters when
a run is cut short by a slow host or a job timeout. `--report` prints the order without writing
anything.

## How old a read may be

`STALE_DAYS` is 7. A funding deadline that moves can move inside a week, so after seven days the
card stops calling the check current: it shows the date and the age in words, the deadline field
says the date is unconfirmed, and the entry moves to the front of the sweep. Thirty days was too
long - a card could assert a month-old read with nothing on the page looking wrong.

The sweep records who wrote it. `sweep.by` is "the scheduled workflow" when the job runs it and
"a run by an agent" otherwise, and the page says "not the daily sweep" in that second case. A card
that is only ever fresh when someone remembers to run it is a card that will be stale by Friday.
