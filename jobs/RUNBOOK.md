# NurseGulf jobs feed - daily run (05:00 Cairo)

Everything here is real-fetched. No row is ever invented. If a source fails, that country goes
to zero with a note in index.json rather than keeping a stale row.

## 1. KFSHRC (Saudi Arabia) - needs the browser
KFSHRC renders its listing client-side, so plain HTTP cannot see it.
1. `tools cloud_browser_scheduler acquire --task-description "KFSHRC nursing feed"` -> lease id
2. navigate https://www.kfshrc.edu.sa/en/careers/jobs-listing
3. find the "Load More" button, click it until the page says "Showing 1 - N of N job postings"
4. execute-js: collect anchors matching `jobs-listing/job?id=`, keep innerText lines
   (title, department | External Job, city, "Apply by MM/DD/YYYY")
5. keep titles containing NURSE, convert the deadline MM/DD/YYYY -> YYYY-MM-DD
6. write /downloads/nursegulf/kfshrc.json as a list of
   {title, employer, city, url, deadline, deadline_raw, dept}
7. release the lease and report the site outcome

KFSHRC publishes an apply-by date, not a posted date, so `posted` stays null on those rows and
the `deadline` field carries the apply-by date for the UI.

## 2. Fetch sources - `python3 build.py`
Sources: every board listed in SOURCES.md. The largest are the Australian state boards, Canada's Job
Bank, CHS and Mayo Clinic (United States), the Berlin employers (Germany), NMC Healthcare and Sheikh
Shakhbout Medical City (United Arab Emirates). SOURCES.md is the only list; this file does not repeat it.
- Each source is cached in ./cache for 4 hours, so a run can be split across several calls
  (each bash call has a ~120s cap). `python3 build.py <source>` runs one source and reuses
  fresh caches for the rest. `FORCE=1` ignores the cache.
- index.json is rewritten after every source, so a slow source can never leave an empty file.
- Rules: dedupe by posting URL (URL-only, so distinct requisitions with the same title all show),
  60-day window on `posted`, no per-country cap, every country present even at zero.

## 3. Publish
git pull --rebase origin main (the site build agent also pushes), copy index.json, build.py,
kfshrc.json into jobs/, commit, push with the nursegulf-jobs-bot deploy key.

## 4. Report
Only when something breaks, a source dies, or a country drops from jobs to zero.

## Egypt (browser step, after KFSHRC)
Rows live in /downloads/nursegulf/egypt.json and are read by egypt() in build.py; they persist until the file is rewritten.
- Wuzzuf: https://wuzzuf.net/a/Nursing-Jobs-in-Egypt (the filtered nursing category; the general search returns unrelated rows). Read a[href*="/jobs/p/"].
- Forasna: https://forasna.com/a/<nursing category slug> and https://forasna.com/<jobs slug>?query=تمريض , ?query=ممرض . Read a[href*="/job/p/"].
- Open every new posting at a 390x844 mobile viewport before writing it out; drop login walls, block pages and expired notices silently.
- Rewrite egypt.json in the feed row shape (id,title,employer,city,country,url,posted,deadline,source,sector).

## The test, in the order it is applied

1. Does the clause restrict access, or does it restrict the material? A ban on scraping, robots or
   automated access is about how the page was read, and facts plus a link can still stand where nothing
   else forbids them. A ban on reproducing, redistributing or publicly displaying the material is about
   the material itself and catches a single hand-copied advert, so the board is out however we came by it.
2. Who does the clause bind? A prohibition on the Customer, the subscriber, the account holder or the
   registered user is a prohibition on somebody else. Onlyfy's copying clauses bind the subscribing
   employer, not a reader, which is why Uniklinik Koeln's rows are in. Wuzzuf's bind the reader, which
   is why its rows are out.
3. Out if the terms restrict reproduction, redistribution, public or commercial use, or automated access.
   In if they carry a bare copyright notice, a privacy policy only, or nothing at all.
4. Before any verdict is recorded, name the URL that was read and confirm it is a terms or usage page,
   not a copyright line on a home page and not a privacy policy. Saudi Hospital was recorded as passing
   on an "All rights reserved" notice that turned out to be its home page's footer, so no terms page had
   ever been opened. Three states, and the sources page shows which one each board is in: read and
   permissive, read and prohibitive, or no terms page exists. Unread is the fourth and is temporary.
5. A usage agreement can sit at a URL that does not say so - Badr Al Samaa's is under /privacy-policy/.
   Open whatever page the site labels as its agreement, whatever the address looks like.
6. Nothing stays in the feed on unread terms past the day it is noticed.

## Terms are the board's, not the employer's

When postings are served by a third-party ATS, the ATS's terms are the ones that decide, not the
employer's Impressum. An employer whose own site carries only a copyright notice can still sit on a
platform that forbids republication, and it is the platform that serves the page a nurse would land on.
Read the platform's terms, and if they cannot be read, the rows come out until they can. Uniklinik Koeln
went out on this rule: its Impressum passes, the onlyfy.jobs terms behind its postings do not read.

## Link liveness in the daily run
build.py probes links during emit on a rotating ~1/25 slice keyed to the day of year, skipping anything checked in the last 3 days. A source listed in CHECK_ALL is probed in full every run; that set is empty at the moment. 404/410 rows are dropped; timeouts and 403/429/5xx are kept. Expect roughly 270 HTTP requests per daily run. If a run reports far more dead links than usual on one domain, stop and check that domain in a browser before trusting the drop.

## Staged daily run (no single step near the command cap)
Run the stages one at a time; each writes its own file under cache/, so a stage that dies is simply re-run and nothing else has to be redone. A stage whose cache is under 4 hours old is skipped unless FORCE=1.
  jobbank 1.5s | mcf 42s (largest) | lifepoint 30s | chs 26s | umich 0.7s | kfshrc 0s | fakeeh 4s | jhah 11s | egypt 0s | italy 2s | hse 4s
  nhs1 11s (pages 1-8) | nhs2 11s (pages 9-16) | nhs3 11s (pages 17-24) | nhs4 11s (pages 25+)
  probe 6-35s (rotating link check, writes live_cache.json) | emit 0.4s (the only stage that touches index.json)
`python3 build.py all` runs the same list in order and skips anything fresh.
If the job dies at any point, index.json still holds the last complete feed: emit writes index.json.tmp and only renames it over index.json once the whole file is written, so a killed run cannot leave a partial feed, and Pages keeps serving the last deployed file.

## Stage notes (2026-12-08)
- Every stage runs inside its own try/except: a failing source prints `stage <name> FAILED ...` and the remaining stages still run; the failed stage keeps its previous cache.
- KFSHRC reads `kfshrc.json` and now filters rows whose apply-by date has passed inside the stage. A file older than 7 days raises instead of returning zero rows, so a stale scrape can never silently empty Saudi Arabia.
- MyCareersFuture returned HTTP 504 twice on the 2026-12-08 05:00 run; Singapore served its last good cache (2,051 rows) unchanged.

## Feed payload (2026-12-08, split for phone load)
- `jobs/index.json` is the list payload only: 2.74 MB raw, 357 KB gzipped, 5,431 rows. Fields per job: id, title, employer, city, country, url, posted, source, sector, level, salary, plus optional summary (plain text, 180 chars max), deadline, min_years, skills (4 max), employment_type. It no longer carries `description`.
- `jobs/manifest.json` (under 1 KB gzipped): generated_at, total, and per country code, name, count, file, file_gz_kb, desc_parts, desc_chunk, desc_gz_kb.
- `jobs/countries/<CC>.json`: one country's jobs, same job objects. Gzipped: SA 2 KB, GB 46 KB, US 90 KB, SG 214 KB, IT 4 KB, rest 1 KB or less.
- `jobs/desc/<CC>-<n>.json`: full description text keyed by job id, 250 entries per part in list order, so part = floor(position / 250) + 1. Largest part 264 KB gzipped (GB), SG parts 74 KB. Fetch one part only when a card is opened.
- Rule: full description text never goes back into index.json. Summaries are trimmed from the same text at emit time.

## Feed payload contract (authoritative, 2026-12-08)

Everything is published under `jobs/` in the repo. Shapes below are the contract; no shape change ships without the consumer being told in the same window.

### 1. `jobs/index.json` - the whole list, all countries inline
Top level is an OBJECT, and has been since the first published file (commit 0d645b6, 2026-12-06T22:16Z):
```
{ "generated_at": "2026-12-08T03:23:43+00:00",
  "countries": [ { "code":"SA", "name":"Saudi Arabia", "count":27, "jobs":[ <job>, ... ] }, ... ] }
```
- `countries` always has all 18 entries in this fixed order: SA, AE, QA, KW, OM, JO, BH, GB, IE, CA, AU, US, DE, CH, SG, EG, IN, IT. A country with no jobs is `count: 0, jobs: []`.
- Jobs inside a country are sorted by `posted` descending.
- Cold-load size: 2.74 MB raw, 378 KB gzipped on the CDN. A consumer that needs one country should not fetch this.

### 2. `jobs/manifest.json` - 501 bytes, for the country picker
```
{ "generated_at": "...", "total": 5431,
  "countries": [ { "code":"SA", "name":"...", "count":27,
                   "file":"countries/SA.json", "file_gz_kb":2,
                   "desc_parts":["desc/SA-1.json"], "desc_chunk":250, "desc_gz_kb":9 }, ... ] }
```
Every code in the coverage appears. A country with nothing open still appears, with `count: 0` and its own `file`, whose `countries/<CC>.json` carries an empty `jobs` array rather than a 404: a client reads one shape for all nineteen and never has to infer a filename from a code. `desc_parts` is absent when the country has no description text.

Every country entry and every country file carries `name` only. There is no `name_ar`: the site is English throughout (owner, 2026-12-08), and the client appends the Arabic name beside the English one whenever the field is present, so the field is gone rather than emptied.

### 3. `jobs/countries/<CC>.json` - one country's list
```
{ "generated_at": "...", "code":"SA", "name":"...", "count":27, "jobs":[ <job>, ... ] }
```
Same job objects and same order as that country inside index.json. Every one of the nineteen codes has a file, including the four with nothing open, whose files carry an empty `jobs` array: a 404 and an empty country look identical to a client, and only one of them is a bug. The nineteen files together are 740 B larger raw than index.json (the per-file wrapper, plus gzip compressing nineteen responses worse than one), with no row duplicated.

### 4. `jobs/desc/<CC>-<n>.json` - full description text, fetched only when a card opens
```
{ "<job id>": "full plain-text description", ... }
```
250 entries per part, in the same order as that country's `jobs` array, so for a job at index `i`: `part = floor(i / desc_chunk) + 1`, file `desc/<CC>-<part>.json`. Only SA (1 part), GB (3 parts) and SG (9 parts) exist today. Largest part 264 KB gzipped.

### Job row keys
Always present, on every row:
`id` unique and stable, `<cc>-<source-slug>-<md5(url)[:10]>`; `title`; `employer`; `city` (may be empty string); `country` (2-letter code); `url` (absolute http(s), opens on a phone); `posted` (YYYY-MM-DD or null); `source`; `sector`; `level` (entry | advanced | specialist); `salary` (object or null).

`salary` object: `{ "min": n, "max": n, "currency": "SAR", "period": "year"|"month"|"hour", "estimated": true|false }`. `estimated: true` means derived from a named published national scale, not stated by the employer; false means the employer published the range.

Optional, omitted when empty: `summary` (plain text, 180 characters max), `deadline` (YYYY-MM-DD), `min_years` (int), `skills` (array, at most 4 strings), `employment_type` (string), `apply_email` (string).

`apply_email` is set when the employer publishes one page listing several vacancies instead of a page per posting, and the application route is an email address stated on that page. Today that is American Mission Hospital in Bahrain (hr@amh.org.bh, eight nursing vacancies on one page).

`listing_page: true` marks a row whose `url` is the employer's board page rather than one posting. Today that is American Mission Hospital in Bahrain only. `apply_email` alone does not mean board-level: New Mowasat Hospital in Kuwait publishes a page per posting and also takes CVs by email, so its row keeps the direct posting link and carries the address.

Consumer rule for listing-page rows: the link is the board, not the vacancy. Show the address on the card (`apply_email`) so a nurse can act from it, and do not label the action as if it opens one specific posting. Where `apply_email` is present the action should read as "see the vacancies and apply" and the card should make clear the list is on the employer's page. Every other row keeps the direct posting link and the current label.

`description` is no longer in any list payload. It lives only in the desc parts.

### Consumer flow
1. Fetch `manifest.json`, draw the country picker from `count`.
2. On pick, fetch `countries/<CC>.json`, draw cards from `summary`, `employer`, `city`, `posted`, `salary`, `level`.
3. On card open, if that country has `desc_parts`, fetch the one part containing the job and show `desc[job.id]`.
4. Apply button goes to `job.url` (the employer's own posting).

### Guarantees
`emit` is the only writer, and it writes atomically (`*.tmp` then rename), so a failed or killed run leaves the previous complete file in place. `generated_at` is the only freshness signal. Duplicate ids and URLs are refused at emit time, and so is any row whose URL host is `*.oraclecloud.com`.

## Row rules (apply to every source, decided 2026-12-08)

**What a row must have.** Title, employer, country and a URL that opens on a phone. That is the floor, on every source.

**No row without a named employer. This is a safety rule, not a quality rule.** A row ships only when the page we fetched names the employer, whatever the title, date, salary or apply button looks like. An anonymous nursing ad on a classified board, carrying a working apply action and no company behind it, is the shape visa and placement scams take for nurses: an agency in the middle, a fee, a promise, and nobody to check. A feed that points a nurse at one of those is worse than a country section that is empty. So a board that names its employers is usable, and a board whose employer field reads "Undisclosed Employer" is not; the stage dropping those postings is the correct default rather than a temporary state. Jordan Jobs (jojobhub.com) is the worked example: 16 real nursing postings, every one of them anonymous, all dropped.

**Description text depends on what the source publishes.**
- Where a source publishes description text, a row with none is dropped. A requisition with no job text is not a job. This is what happened with the Oracle tenants' Qatar and Oman requisitions: listed in the API, dated 2022-2024, body empty, so they were dropped and the countries reported as zero with that reason.
- Where a source publishes no description at all (US, CA, IT and others), the row ships with the fields it has. Title, employer, city, salary range, posted date and a link that opens the real posting is a card worth showing, and fetching thousands of descriptions a run would be slow and rude to that source for text a nurse can read by tapping through.

**Age.** Oracle requisitions are capped at 365 days (`ORC_MAX_AGE_DAYS`, env-tunable). The cap exists because a stale requisition dressed as open is worse than a zero, not because old is wrong: SSMC's rows are months old, full of text, still listed by the tenant's own board, and their posted date is printed on the card. Do not tighten the cap without the owner's say.

**A country at zero is reported with its reason**: what was probed, what it returned, and what the next route would be. A bare zero is not a report.

**Liveness proof, and where the age cap applies.** The 365-day Oracle cap was a proxy for "is this actually open", written because a source could list requisitions without proving they were live. The proof is now direct: where the employer's own open-requisitions site serves the requisition with a live apply action, liveness is proven and the age cap does not apply. A title, job category, location, job schedule, posting date and a working APPLY action is not a stub. Aster's Oman and Qatar rows qualify this way even though the tenant publishes no description for them: each requisition opens on the candidate-experience site with all of that and an APPLY NOW button, today. What follows from it:
- The real posting date goes on the card exactly as the source gives it, 2022 through 2024 included. Never omitted, rounded, or shown as recent. A nurse deciding whether to apply to something open since 2024 is entitled to see that.
- No summary is invented to fill a gap. Where the source publishes no description the field stays empty and SOURCES.md records that the source publishes none. An empty summary is honest; a generated one is the first fiction in the feed.
- The link is the specific requisition URL, never the site root, so apply is one tap away.
- A row leaves the feed when its requisition stops appearing in the live list, which follows by construction.
- The older halves still stand unchanged: a missing posted date is not a defect, and a date is never filled from anywhere but the source. Where a source is not the employer's own live requisition list (Dar Al Shifa's SuccessFactors XML view, the Oracle requisition API, MyCareersFuture), the endpoint is still the proof of what is open.

**Never fill a date from anywhere but the source.** Dar Al Shifa's XML carries only JobTitle, Job-Description, ReqId and Job Function (checked 2026-12-08), and its posting pages render the posted date in JavaScript only, so those rows ship undated. If dates are wanted there later, a one-off backfill is the cheap route, not twelve browser reads a day.

## A source we cannot fetch

A source our builder cannot fetch is acceptable only when a fetchable source corroborates the same posting. If the only way a row got into the feed is a human or a crawler reading a page that no run can re-check, it does not go in. When the same vacancy also appears on a board our builder can read, the fetchable board supplies the row and the unfetchable page is only a note in SOURCES.md.

A host that answers 403 to a script, a captcha interstitial, a login wall or a postback-only search is a door we could not open. That is never evidence that the employer has no vacancies, and it is never a reason to hand-copy a row.

## Link liveness (added 2026-12-08)

Every row's URL is checked before it ships, and only a definite answer kills a row.

**A HEAD 404 is not proof of death.** Four LAU Medical Center postings answered 404 to
HEAD and 200 to GET with a browser referer on 2026-12-08. Any HEAD 404 or 410 is
confirmed with a GET before the row is called dead; that difference was 68 dead rows
instead of 72, and the four rows it saved were real vacancies. Check the instrument
before trusting the reading.

**What counts as dead and what does not.** Dead is 404 or 410, GET-confirmed. A 403,
429, 5xx, timeout or connection error is unknown, and an unknown URL keeps its row with
the URL exactly as the source gave it. Hosts behind a WAF answer 404 for live postings,
so a 404 there is unknown too. Never repair, guess or reconstruct a URL: a link that
lands on the wrong ward is worse than no listing.

**Cadence.** A full sweep once a week; on other days only rows that are new or whose
title or dates changed, plus a rotating tenth of the rest, so every URL is checked at
least weekly without any site seeing us every morning. Requests to one host are spaced
half a second apart, which matters more than the global worker count. The stage is
resumable: status and date are stored per URL in `liveness.json`.

**One row per URL.** A page that lists eight specialties is one opportunity, not eight.
Where a source publishes a single careers page with no per-posting URLs, the feed
carries one row for that page.

**Judge the fetch, not the count.** A source that comes back shorter is accepted, because
a page that returned with its expected structure is telling the truth; a source whose
fetch fails raises and its previous cache is kept. The old 60-percent ratio could not
tell a broken fetch from a genuine collapse and kept 67 Michigan Medicine rows that no
longer existed. Every count change still prints `source_delta <source> <before> -> <after>`
in the run log, because a source quietly emptying itself is exactly what that line exists
to catch.

## Deploy key (public half, safe to publish)

The feed is pushed with a repository deploy key. Its public half lives here so it can be
re-added without anyone having to ask an agent for it: a public key was never a secret,
and a key whose public half exists only in one agent's memory is a single point of failure.

```
ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIL/Vvx2aysqBfJpHakcL0kwS+nMsS5gQn3wOuiMYM50t nursegulf-jobs-bot
```

Fingerprint: `SHA256:lEzw3axkBXvENpEXNoECtPka35m1mmmKnaU/rn6PvtQ` (ED25519). The private
half stays in the jobs agent's `~/.ssh/` and is never copied, printed or regenerated; if
the public half is lost, recover it with `ssh-keygen -y -f <private key>` rather than
making a new pair. A key that is present but lacks write access fails the same way as a
missing one, so after any re-add, test with `git ls-remote` before trusting a push.

### When a source returns rows and we keep none

Print it. `source_scope <stage> <CC> fetched=N kept=0 in_scope=yes|no` for every country a stage saw and shipped nothing for, and `source_empty <stage>` when a stage keeps nothing at all. A scope filter is a policy decision and a missing-description check is a data assumption; either one can turn 154 live vacancies into a country count of zero that reads like a quiet market. Aster India on 2026-12-08 is the worked example.

### The link-health handover (2026-12-08)

The old liveness stage dropped a row on one GET-confirmed 404 and kept its own dead list in `liveness.json`. The checker in `linkhealth/` replaced it and keeps its own state, so the first build after the merge brought 68 rows back: 67 Michigan Medicine postings and one New Mowasat, all of them rows the old rule had removed. They were not resurrected by accident in the data; the new path simply had no verdict for them.

Handled the way any record is handled, not by an exception: the 68 were seeded with one strike from that day's reading, then the checker re-read them as a `--only-strikes` pass. All 68 read dead again on the second reading and came off through the normal two-strike path. One other record carrying a strike read unknown and stayed. Nothing leaves the feed on a single reading, and nothing was carried over from the old list as if it were a verdict.

`linkhealth/state.json` in this directory is the state the next pass starts from. If it is ever lost, the next pass re-reads everything from scratch and a row can take two fresh readings before it comes off; no row is removed on one.

## The feed guard, both ends (owner, 2026-12-08)

The build that assembles the site used to fall back to `public/jobs/index.json` in the source tree, which
held a 234-row snapshot from 2026-12-06. The CV page then shipped "234 postings across 15 countries" while
the live feed held 5,741 in 17, and nothing failed. Two rules now stop that shape:

- `scripts/jobs-guard.mjs` (source branch, first step of `build:site`) reads the feed the build will use and
  stops with path, rows, countries, with_jobs and generated_at when the file is missing, holds under 1,000
  rows, or is older than 48 hours. The deploy step therefore has to copy the collector's `jobs/index.json`
  into `public/jobs/index.json` before building; without it the build fails on purpose.
- `emit` in `build.py` refuses to write a feed under 1,000 rows, so a broken scrape cannot publish a file
  the site would happily serve.

The fixture is deleted. Do not reintroduce a static copy of the feed into the source tree: a fixture that is
also a valid input is a loaded gun.
