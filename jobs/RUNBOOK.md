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
