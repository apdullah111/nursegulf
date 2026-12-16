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
Sources: NHS Jobs (GB), HSE (IE), Job Bank (CA), MyCareersFuture (SG),
NMC Healthcare (AE), Aster (AE), Sidra (QA), Michigan Medicine (US), KFSHRC (SA).
- Each source is cached in ./cache for 4 hours, so a run can be split across several calls
  (each bash call has a ~120s cap). `python3 build.py <source>` runs one source and reuses
  fresh caches for the rest. `FORCE=1` ignores the cache.
- index.json is rewritten after every source, so a slow source can never leave an empty file.
- Rules: dedupe by posting URL (URL-only, so distinct requisitions with the same title all show),
  60-day window on `posted`, no per-country cap, every country present even at zero.

## 2b. Teaching track (England) - `python3 teaching_build.py`
Writes `teaching/index.json` (110 rows, England only, `track: "teaching"`, `subject: "english"`), separate from the nursing feed.
- Reads the DfE Teaching Vacancies API, 58 pages, one pass. Cache is not kept: it refetches each run.
- Reuse is under the Open Government Licence v3.0, so the attribution line and licence field must stay in the file, and nothing from this track may sit behind the paid tier or any paid surface.
- Rows past their apply-by date are dropped at build time, so a week without a run leaves the track thin.

## 2c. Demonstrator track - `python3 demonstrator_build.py`
Writes `demonstrator/index.json` (نursing colleges, Gulf universities, `track: "demonstrator"`), separate from the nursing feed and from the teaching track.
- Today it reads one board, Sultan Qaboos University's careers site: the listing, then one page per advert. Advert pages are cached in `/downloads/nursegulf/cache/squ_detail.json` and refreshed a slice at a time: an advert is refetched when its cache is over 6 days old, when its closing date is within 2 days, or when it falls in today's rotating fifth. At most 80 pages per run, so a cold cache can never push a run past the command cap; whatever is left is picked up by the next run.
- Keeps entry academic grades only (demonstrator, lecturer, teaching assistant, clinical instructor, instructor). Professorial grades are a different job and are dropped.
- Rows past their closing date are dropped at build time. A row restricted to nationals says so in `eligibility`.
- A university whose terms forbid reproduction is left out and named in SOURCES.md. RAKMHSU is out on its terms; do not add it back without a licence.

**What makes the page's "rebuilt every day" sentence true.** The academic track's page prints that
sentence, so two things have to stay a pair: the 03:15 refresh runs `demonstrator_build.py`, and
`jobs/push-feed.sh` carries `jobs/demonstrator/index.json` to main, cf-root and source in the same
push as the jobs generation. Until 16 December only the first half existed in someone's habit - the
file stood four days old while the page promised a daily rebuild (2026-12-16). Change one half
without the other and the page starts lying again.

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

## Link liveness in the daily run
build.py probes links during emit: all Michigan Medicine rows every run, everything else on a rotating ~1/25 slice keyed to the day of year, skipping anything checked in the last 3 days. 404/410 rows are dropped; timeouts and 403/429/5xx are kept. Expect roughly 270 HTTP requests per daily run. If a run reports far more dead links than usual on one domain, stop and check that domain in a browser before trusting the drop.

## Staged daily run (no single step near the command cap)
**One builder, and it is `jobs/build.py`.** That file is the only copy - it is run from the feed
branch and `jobs/push-feed.sh` carries its output to main, cf-root and source. There is no
second builder on this box or in another branch. If you are looking at a copy without the
fan-out guard or the AGED_OUT distinction, it is not the builder and it must not be run.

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

**Correction, 2026-12-09: an APPLY button does not prove a vacancy is open.** The paragraph below
argued that a live apply action on the employer's own candidate-experience site proved liveness, and
exempted Aster's Oman and Qatar rows from the 365-day cap on that basis. The owner read Aster's own
portal and found requisitions dated 2022 and 2023 for Oman, 2023 and 2024 for Qatar and 2022 through
2026 for India, every one of them still served with an apply action. A page that is up is not a job
that is open, and a nurse who spent an evening on a four-year-old advert was misled by us. The cap
now applies to every stage, and it is enforced at emit rather than in each collector, so no stage can
leak a stale row again. The old reasoning is left here because the next person will wonder why Aster
was ever exempt.

**The age rule at emit (owner, 2026-12-09).** Three states, and the page shows which one a row is in:
a posting older than 365 days (`POSTED_MAX_AGE_DAYS`) is dropped, whatever the employer's board still
lists; six to twelve months (`POSTED_MARK_AGE_DAYS` 180) ships with `possibly_closed: true` and the
date shown, because we cannot prove either way and the date lets the reader judge; and every row
carries `posted_state`, which is `board` when the date is the employer's own, `board_publishes_none`
only where a board has been read and proven to publish no date (today: Healthscope alone), and
`unread` otherwise. `unread` is a limit of ours and must never render as the board's own claim.

**A board that prints a date is not a board that publishes none.** On 9 December the AU source note
said SA Health and the WA Government Jobs board publish no posting date, so 245 rows shipped undated.
Both publish one: PageUp prints "Advertised: 08 Dec 2026" and the WA board carries schema.org
`datePosted`. Read the posting before writing a sentence about what a board publishes, because an
undated row and a false note are the same error as a citation to a document that does not say it.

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

### Reading a platform, and reading a tenant (2026-12-09)

Two mistakes cost a morning on the English boards.

Match a platform on its domain, never on a string. A scan for "trac" matched the letters inside "contract" and "abstract" and reported Manchester and Imperial as Trac trusts; they are not. Look for a host: `trac.jobs`, `myworkdayjobs.com`, `successfactors.com`, `oraclecloud.com`, `eploy.co.uk`. A substring match is not evidence and it produces confident wrong answers.

A group's own tenant of a big platform is employer-own. Spire Healthcare runs its board on its own Oracle Cloud Recruiting site (CX_4001) and Ramsay Health Care UK on its own Workday tenant (Ramsay_Careers); HCA UK likewise. The vendor hosts it, the employer fills it, and the employer's own terms bind, the same answer SuccessFactors got for the Victorian hospitals. Say in the source entry that the board runs on the group's own tenant of a named platform, so nobody later thinks it was overlooked.

Workday answers 429 to a plain urllib request and 200 to curl with identical headers: the block is on the TLS fingerprint, not on the request. Read Workday boards with curl, one request at a time, and record it.

### The five-place terms check (2026-12-09)

Before writing "no terms page exists", look in five places and name them in the source entry: the careers page footer, the home page footer, the legal path, the terms path, and sitemap.xml. Patient treatment terms and a privacy policy are real documents about other things; their silence is not doubt, and treating it as doubt would make every employer-own board permanently unreadable. If none of the five is a website-use or acceptable-use page, the verdict is "no terms page exists" and the rows go in.

### Whose host serves the material (2026-12-09)

The question that sorts a platform from a tenant: whose host serves the material, and does that party prohibit?

SuccessFactors on the Victorian hospitals: the platform's terms contained no prohibition, so there was nothing to override and the hospital's terms decided by default. Spire on its own Oracle tenant and Ramsay on its own Workday tenant: the employer fills the board and owns the vacancies, so the vendor's terms do not bind a reader of the employer's site. Trac embedded on imperial.nhs.uk and on mft.nhs.uk/careers/search-apply: the page is the trust's, but the list is loaded by feeds.trac.jobs from Trac's host, and Trac's terms forbid publishing any element of its site. Out.

A page on the trust's own domain is not by itself permission. Check for an embedded feed script before believing a list is in-house.

### A summary is not the advert (2026-12-09)

The German rows in the 8 December snapshot carried a `summary` of about 158 characters each, and across 201 postings it contained the word "Deutsch" zero times, "Sprach" zero, B2 zero, C1 zero, "Anerkennung" zero. The sample was Vivantes' "Ihre Aufgaben" block: the duties paragraph, not the advert. A language level and a recognition route live in "Ihr Profil", which a summary never reaches.

So a corpus built from summaries cannot answer a question about language requirements, and a feed that shows a German vacancy without its language requirement is less useful than one that shows nothing. Today's feed carries no prose at all, which is a different and safe state; anything that needs the advert text must fetch the profile section itself.
### Reading an advert in full: the two endpoints (2026-12-09)

A posting URL is not the advert. On both platforms the page a candidate opens is a shell, and the
text comes from one JSON call per posting. Two shapes cover every employer-own board in this feed.

Oracle Cloud Recruiting (Spire `CX_4001`, Aster `CX`). The candidate page is about 29 KB of script
and no text. The requisition is at

    https://<host>/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails
      ?expand=all&onlyData=true&finder=ById;Id="<id>",siteNumber=<site>

The id is quoted, the site code is bare, and the finder is `ById`; every `ByRequisitionId` spelling
answers 400 "not valid". The advert is `ExternalDescriptionStr`, with
`ExternalResponsibilitiesStr`, `ExternalQualificationsStr` and `ShortDescriptionStr` beside it.
Read the finder out of the site's own JS bundle when it changes: `static.oracle.com/cdn/fa/oj-hcm-ce/`
carries the call.

Workday (Ramsay `ramsayhealthcare/Ramsay_Careers`, HCA `hcahealthcare/hcacareers`). The posting URL
answers `{"widget":"redirect"}`. Convert it: drop the locale segment, drop a `recruiting` segment if
there is one, and read

    https://<host>/wday/cxs/<tenant>/<site>/job/<location>/<slug>

where the tenant is the first label of the host, or the segment after `recruiting`. The advert is
`jobPostingInfo.jobDescription`. Workday blocks on the TLS fingerprint, so use curl.

Aster publishes no advert body at all. All 15 of its requisitions in Oman and Qatar (8 and 7)
return an empty description, empty responsibilities, empty qualifications and empty skills: a
title, a category, a schedule and a location, nothing else. Rows stay in the feed because the
requisitions are real; the CV records mark them `text_source: title-only` and `cv_indexable: false`
so nothing is scored against 90 characters.

### CV requirement records (2026-12-09)

`cv/rebuild.py` derives them from the feed, and the advert text it reads lives outside git at
`/downloads/nursegulf/cvtext/<CC>/` (other people's copy; it does not belong in a repo or on the
site). Delete a file there to force a refetch.

The record key is `country|norm(employer)|norm(title)|norm(city)`, NFKD to ASCII with
non-alphanumerics collapsed to one space. Where two postings share a key, both keep the base in
`base_key` and their own key gains `|<posting id>`, so a colliding posting stays reachable; the
others are listed in `also[]`. The page joins records to postings on the posting id, so the key is
stability across refreshes, not the join.

An item is written only where the fetched text says it. A clinical area needs the advert's title or
two mentions in the body: one mention in a hospital's boilerplate is not a requirement of the post.
Records ship to `src/public/cv/`, which is what the site build copies; the feed repo's `cv/` holds
the same files and is the lane that generates them.

## Finding a regulator's rules when the service page looks empty (added 2026-12-09)

A regulator's eServices or licensing page often carries no rules at all. The documents sit in media
files under the site's `/-/media/` path with hashed names (`...ashx`), and the page does not link them
by name. DoH Abu Dhabi is the worked example: `doh.gov.ae/en/eservices` states nothing about nurse
licensing, while `doh.gov.ae/en/pqr` points at the PQR, and the documents themselves are
`/-/media/59C71DCFBE58464E9DBCE9463F05DA88.ashx` (nursing scope of practice) and
`/-/media/D112FF75EF0140439A733B16081292DF.ashx` (the PQR, 150 pages, section 14 is the nursing
qualification and experience table on page 71).

Rules that follow, for every country after this:

1. Before concluding a route is not published, search the regulator's own domain for the document
   titles it uses, and read the `/-/media/` or download paths, not only the service page.
2. `web_fetch` extracts a PDF's front matter and table of contents and drops the tables. Download the
   file and run `pdftotext -layout` before concluding a table is absent. The PQR nursing table was
   invisible to `web_fetch` and complete under `pdftotext`.
3. `curl` needs `-k` on doh.gov.ae from this box: the certificate chain does not verify here.
4. Quote the section number and PDF page in the requirement file, not just the URL, because the URL
   is a hash and tells a reader nothing.
5. A regulator's category names are not the adverts' title families. Record both and never map one to
   the other without the advert saying so.

## Regulator categories are not the adverts' title families (general rule, 2026-12-09)

A country file records the regulator's own category names. The feed records the employer's title. They
are different vocabularies and they must be joined by a mapping that is written down and marked
unverified until an advert states its own category.

DoH Abu Dhabi's nursing categories are Assistant Nurse, Registered Nurse, Specialty Nurse and Nurse
Practitioner; the 87 UAE adverts say Staff Nurse (38), Practical Nurse (11), Registered Nurse (11),
Registered Midwife (2), plus 2 managerial titles and 23 others. Only Registered Nurse and Nurse
Practitioner appear in both lists as written. A page must never show a posting in a category its advert
does not name, and a ranking must never score a title against a category it was matched to by us.

The way to turn a mapping into a fact is to read the advert text we already hold for the employer's own
words ("with DHA/DOH licence", "Bachelor in Nursing required") and record those separately from our
inference.

## Before any publish: `python3 jobs/check_feed.py` (added 2026-12-09)

The 9 Dec defect: `jobs/index.json` on main was the 10:30 generation with the permitted counts
(GB 159, SG 0, DE 608) while `jobs/countries/*.json` were still the 8 Dec pre-exclusion generation
(GB 759 from NHS Jobs, SG 2,125 from MyCareersFuture, DE 201). An index and the files it indexes
published from two generations, and nothing noticed it for a day. `cv/req-GB.json` and
`cv/req-SG.json` were built downstream of exactly those stale files.

`jobs/check_feed.py` fails on either half:

- a country file whose `generated_at` differs from the index that references it, or whose count
  disagrees with the index or with its own `jobs` array;
- a row whose source or URL host is on `EXCLUDED_HOSTS` or `EXCLUDED_SOURCES` in build.py.

Run it on the tree you are about to commit. `build.py` also runs it at the end of every build and
exits non-zero if the tree it just wrote would not be publishable. Against origin/main on 9 Dec it
reported 20 generation mismatches and 5,000+ rows from excluded boards.

A cache that outlives its source is invisible to today's build but was loaded by an older one and can
silently win over a live fetch (38 such orphans existed on 2026-12-12, including a 331-row
`aster.json` from 7 December).

**Cache deletion is manual, one line per file.** There is no automatic cleanup. On 2026-12-12 an
automatic orphan test that matched cache names against stage names deleted five live caches -
`de_charite`, `de_vivantes`, `de_drk`, `de_asklepios`, `de_onlyfy` - because `germany()` writes one
cache per sub-source and names them after the sub-source, not after the stage. A cache name is not
evidence that the cache is dead, and a cleanup that can delete live data is not worth the
convenience: 38 dead files cost nothing, one deleted working cache costs a country. When a collector
is removed, delete its cache by hand and say which stage used to own it.

**A fan-out stage must know how many sub-sources it expects.** `germany()` aggregates five. If fewer
than five answer, it raises, its previous cache stays, and the country keeps yesterday's rows. A
partial stage must never emit a smaller country count as if the market had shrunk: on 2026-12-12 a
run cut off after Charite published DE 244 and it read as a real drop from 617.

## Choosing a new source (the selection rule)

**Employer tenants, not boards.** The sources that pass are employer-owned career sites - the
employer's own Workday, Oracle Cloud Recruiting or SuccessFactors tenant - where either no terms page
exists at all or the terms place no restriction on a reader. The sources that fail are aggregators and
licensed systems: they license the material rather than own it, and their terms forbid exactly what
this feed does.

The cheap test, before any collector is written: open the careers site, follow the footer to a terms
page, and read it. No terms page, or a permissive one, is a candidate. A page that forbids automated
access, reproduction or public/commercial use is out, and the entry goes on `EXCLUDED_HOSTS` with the
reason and the date.

Two failures worth remembering, both 2026-12-12, both caught late and both real, verified postings:

- **MyCareersFuture** (Singapore): reproduces postings only with written permission from SWDA.
- **Lifepoint Health** (US): its Terms of Use forbid robots and data extraction, forbid reproduction
  without prior written permission, and limit use to personal, non-commercial purposes.

In both cases the postings were fetched, opened and correct, and both were still out. A row being real
is not the same as the row being ours to publish. A correct exclusion that nobody documented looks
exactly like a bug - Lifepoint's host sat in `EXCLUDED_HOSTS` for days while its rows disappeared
between collector and file, and it took a morning to learn the guard was right.
