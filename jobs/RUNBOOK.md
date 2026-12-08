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
- `jobs/manifest.json` (under 1 KB gzipped): generated_at, total, and per country code, name, name_ar, count, file, file_gz_kb, desc_parts, desc_chunk, desc_gz_kb.
- `jobs/countries/<CC>.json`: one country's jobs, same job objects. Gzipped: SA 2 KB, GB 46 KB, US 90 KB, SG 214 KB, IT 4 KB, rest 1 KB or less.
- `jobs/desc/<CC>-<n>.json`: full description text keyed by job id, 250 entries per part in list order, so part = floor(position / 250) + 1. Largest part 264 KB gzipped (GB), SG parts 74 KB. Fetch one part only when a card is opened.
- Rule: full description text never goes back into index.json. Summaries are trimmed from the same text at emit time.
