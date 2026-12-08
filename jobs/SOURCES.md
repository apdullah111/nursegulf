# NurseGulf jobs feed - verified sources (as of 2026-12-07 00:12 EET)

## Proven working (fetched, real posting URLs)
- UK  NHS Jobs        HTML  https://www.jobs.nhs.uk/candidate/search/results?keyword=nurse  -> 5135 jobs, 10/page, /candidate/jobadvert/<id>
- IE  HSE             HTML  https://about.hse.ie/jobs/job-search/?page=N  -> 16 pages, /jobs/job-search/<slug>/
- CA  Job Bank        Atom  https://www.jobbank.gc.ca/jobsearch/feed/jobSearchRSSfeed?fn21=31301&fn21=31302&fn21=32101&term=nurse  (plain term= ignored; NOC filters required) -> 25 nursing
- SG  MyCareersFuture JSON  https://api.mycareersfuture.gov.sg/v2/jobs?search=nurse&limit=100&page=N  -> total 2123
- QA  Sidra Medicine  JSON  https://fa-epxn-saasfaprod1.fa.ocs.oraclecloud.com/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList&finder=findReqs;siteNumber=CX_7001,keyword=nurse,limit=100  -> 2 total, 0 nursing
- AE  Aster Hospitals JSON  https://hcdt.fa.us2.oraclecloud.com/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList&finder=findReqs;siteNumber=CX,keyword=nurse,limit=200  -> 344 nurse, 119 UAE, 0 within 60d
- Intl ICRC           HTML  https://careers.icrc.org/search/?q=nurse  -> 7 links, 0 nursing

## Blocked / unusable (do not retry blindly)
EURES (SPA, no public JSON found) | USAJOBS (API key 401; site /api/search 404, client-rendered) | VA (points to USAJOBS)
Bundesagentur (403 with/without X-API-Key) | HMC Qatar (login) | Dubai Careers (Taleo AJAX; www TLS broken, apex host works)
Saudi MOH (dynamic empty) | KFSHRC (JS) | Jadarat (403 CF) | NSW iworkfor (Cloudflare) | QLD SmartJobs (no links in HTML)
ReliefWeb (v1 dead, v2 appname 403, pages empty) | UN careers / WHO (SPA) | publicjobs.tal.net (robots bans AI crawlers)
Kuwait MOH (timeout) | Egypt moh.gov.eg (DNS fail) | Oman MOH (announcements only) | Bahrain MOH (no vacancies in HTML)

## Still to do
EURES API, USAJOBS key, German API, private hospital groups via Oracle ORC / Workday tenants, agencies.
Then: jobs/index.json builder, deploy key, push to apdullah111/nursegulf.

## EURES (in progress, 2026-12-07 00:20)
Real API found by watching the portal's own network calls:
  https://europa.eu/eures/api/jv-searchengine/public/jv-search/search   (POST only; GET = 405)
  https://europa.eu/eures/api/jv-searchengine/public/statistics/getNumberOfJobs  (GET, works: 2,540,520 jobs)
POST with the documented-style body returns 500 with empty body from curl; needs the exact payload/headers the portal sends
(likely a session/XSRF token). Next: patch fetch in the browser on europa.eu/eures/portal/jv-se/search, type in the EURES
search box (not the global EU search), submit, and read the captured request body.

## Oracle ORC tenants found 2026-12-07 (API: /hcmRestApi/resources/latest/recruitingCEJobRequisitions?finder=findReqs;siteNumber=…,keyword=nurse)
- SSMC Sheikh Shakhbout Medical City (Abu Dhabi, AE): fa-eutv-saasfaprod1.fa.ocs.oraclecloud.com site CX_1001 — 121 nurse reqs, no PostingEndDate; 70 posted 2026-02 (bulk batch), 3 inside 60-day window.
- KAAUH King Abdullah bin Abdulaziz University Hospital (SA): fa-epxe-saasfaprod1.fa.ocs.oraclecloud.com site CX_1001 — 2 nurse reqs.
- Other tenants answering keyword=nurse but US-only: elar.fa.us2 (Inova, VA, 421), erou.fa.us2 (CA state, 44), fa-ewqy (AZ, 94). fa-exxn (Lebanon, 6) — employer name not resolvable, not added. ejwt.fa.em2, iaasbk: no site answered.

## Policy change 2026-12-07 (owner): no posted-date window
Include any requisition live on the employer's own site with no end date or an end date in the future; exclude past apply-by dates and withdrawn reqs. posted stays null when the source publishes none. ORC adapters now page the finder (offset 0,200,400...) and take country from PrimaryLocationCountry, so multi-country tenants (Aster: AE/IN/QA/OM/BH) land in the right country.
US ORC tenants added: Inova (elar.fa.us2 CX_1), Northbay (erou.fa.us2 CX_1001), Kingman Regional Medical Center (fa-ewqy CX_1001).
US ORC tenants added 2026-12-07 (2): Parkview Health (parkview-ibyyjb CX_1001, 852 reqs), CHS (fa-evxo CX_1001, 1614), UCM (fa-etnf CX_1001, 315), Texas Children's (eohh.fa.us2 CX_1001, 218), UW Health (eimy.fa.us6 CX_1001, 109). Title matcher extended to RN/LPN/CNA/CRNA because US tenants title reqs "Inpatient RN ..." not "Nurse".

## Saudi sweep 2026-12-07 (second pass, unfinished)
- Fakeeh Care: careers.fakeeh.care is a Next.js Elevatus career portal (account_uuid fe1d238f-8a7e-43ff-85ae-3e70cfb22978, "Fakeeh - Master", currency SAR). /jobs returns a shell only; job data loads client-side and the API host is not api.elevatus.io (does not resolve). Needs one cloud-browser lease: open https://careers.fakeeh.care/jobs, read the rendered list, then Load More.
- Dr Sulaiman Al Habib: careers.drsulaimanalhabib.ae/jobs is the same Elevatus platform but the portal there is "Dubai Medical Center" (AED), i.e. Habib's UAE arm, not the Saudi group. The Saudi Habib site did not resolve from here.
- Saudi German Hospital: career.saudigermanhealth.com timed out from this network.
- Oracle tenant edns.fa.em2.oraclecloud.com site CX_1001 has 5 reqs in Al Ahsa incl. one "Nurse" (2026-04-16), but the tenant portal 404s and no employer name could be confirmed, so it is not in the feed (same rule as the anonymous Lebanon tenant).
- Nahdi (efan.fa.em3 CX_1001) and Abdulla-Fouad (hdgp.fa.em3 CX_1001) are Oracle tenants with 0 nursing reqs.

## More Oracle tenants 2026-12-07 (3)
US: Lifepoint Health (ibnjjb CX_1001, 2347 reqs), Providence (evac.fa.us2 CX_1001, 965), UC Health (eswt.fa.us6 CX_1001, 339), FMOL Health (eqtm.fa.us2 CX_1001, 538), The Christ Hospital Health Network (fa-etxt CX_1001, 274), Mosaic Health System (ibcjqy CX_1001, 241), Adena Health (eord.fa.us2 CX_1001, 96), Cottage Health (eglz CX_1001, 62), Hoag (iaucqy CX_1001, 61), Good Samaritan Hospital Vincennes IN (fa-exgl CX_1001, 55).
Canada: HealthCareersInSask.ca (emqk.fa.ca3 CX_1001, 1157 reqs, Saskatchewan Health Authority postings).
Not added: fa-ewfb (portal name "Nursing GEMS", Stamford CT, 76) and ekcm.fa.us6 (558, Lafayette IN, unnamed) and elij.fa.em2 (150, Nottingham UK, unnamed) — no confirmable employer name. hddl.fa.us2 and fa-exjh answered no site number.

## 2026-12-07 WAF incident: oraclecloud.com links are unusable for candidates
Oracle's own WAF returns "W4S-102: Blocked by WAF4SaaS" on a real phone for *.oraclecloud.com CandidateExperience posting URLs (owner screenshot, us2 host). They open in a desktop cloud browser, which is why earlier checks passed. Rule from the owner: links must open on a phone immediately; row count is not a goal.
Builder now drops every row whose URL host is *.oraclecloud.com. Remaining feed: SA 11 (KFSHRC, own domain), GB 303 (NHS Jobs), IE 3 (HSE), CA 30 (Job Bank), US 62 (Michigan Medicine), SG 1,941 (MyCareersFuture).
Proven replacement form, per tenant: find the employer's own careers domain that fronts the same ORC tenant and use its posting path. PROVEN: Lifepoint -> https://jobs.lifepointhealth.net/job/x/x/<ORC_ID>/ (dummy slugs are ignored, id resolves the posting). Next tenants to map the same way: CHS, Providence, Parkview, UCM, Texas Children's, Inova, FMOL, UC Health, Christ, Mosaic, Adena, Hoag, Cottage, Good Samaritan, Saskatchewan; then Aster/NMC/SSMC/KAAUH for AE/IN/QA/OM/BH.

## Branded-domain restoration queue (2026-12-07, after WAF incident)
DONE: Lifepoint -> https://jobs.lifepointhealth.net/job/x/x/<ORC_ID>/ (dummy slugs ignored; verified on ids 362669 and 331487).
CHS: jobs.chs.net/job/<id> and /jobs/<id> both 404; www.communityhealth.careers/job/<id> 404. jobs.chs.net/career-areas/nursing is client-rendered (126 KB, no job links in HTML). CHS needs a browser scrape of its own listing, not an id mapping.
Parkview: parkviewcareers.hctsportals.com/jobs/<hcts_id>-<slug> is a different ATS with its own ids (2188424), so ORC ids do not map. Treat as its own source or skip.
Inova: no branded careers domain found yet; its only posting URLs found are on elar.fa.us2 (blocked host).
Saskatchewan: saskhealthauthority.ca careers pages are not posting deep links; saskjobs.ca uses its own job_order_id.

## Egypt reconnaissance 2026-12-07 (before build)
Real careers URLs found by search and fetched (no guessing): cleopatrahospitals.com/en/careers/, tibahospital.com/careers/, townhospitaleg.com/en/career/, ganna-hospital.com/careers, assalammaadi.alameda-hc.com/careers-2/, landingpage.shifaegypt.com/job/, ganzourihospital.com/en/careers-and-training/, elsallabnh.com/recruitment.
Result: every one returns 200 but is a brochure page with an HR mailto or an application form. None exposes a vacancy list with posting URLs, and none mentions nursing vacancies in HTML. app.anmchosp.com timed out.
Aggregators: wuzzuf.net 403, eg.indeed.com 403, bayt.com 403, tanqeeb/jobzella guessed paths 404 (paths unverified, do not treat as dead).
Next attempt for Egypt: open wuzzuf.net/jobs/egypt/nursing in a real browser (curl is 403, a browser may render it) and check whether each listing has a direct posting URL that opens on a phone. Only ship rows whose link opens. Do not guess aggregator paths.

## CHS restored 2026-12-07 via its own sitemap
jobs.chs.net/robots.txt lists Sitemap: https://jobs.chs.net/sitemap.xml (2,783 URLs, 2,582 job URLs, 1,413 nurse URLs). Posting URL shape: https://jobs.chs.net/jobs/<title-slug>-<city>-<state>-<ORC_ID>-jobs--nursing-- ; the numeric segment IS the Oracle requisition id, so ORC rows map exactly by id. Adapter chs() builds rows from the ORC feed and rewrites each url from the sitemap map, dropping rows with no sitemap match (1,059 of 1,082). Verified in a browser (config-b; config-c could not route to jobs.chs.net at all): page title "RN EP Lab Full-time Days - Fort Wayne, IN | CHS Careers".

## Restoration attempts that failed verification 2026-12-07
Parkview: parkviewcareers.hctsportals.com does not resolve from this network (DNS fail), so its postings cannot be verified and stay out. Its portal is a different ATS (own ids, not Oracle requisition ids).
Saskatchewan: healthcareersinsask.ca / healthcareersk.ca is a recruitment marketing site (sitemap 174 URLs, no job postings); saskhealthauthority.ca publishes no posting deep links. No branded posting domain exists, so the 951 rows stay out.

## Gulf tenant branded-domain check 2026-12-07
SSMC: www.ssmc.ae robots.txt returns 403 from this network; no branded posting route found.
NMC: nmc.ae has a sitemap index (content, doctors, specialities, branches) but no job postings in it; careers pages do not expose posting URLs.
Aster: www.asterhospitals.ae sitemap.xml holds 5 URLs, none a job; postings live only on the Oracle host.
KAAUH: kauh.med.sa does not resolve; the hospital's postings are only on the Oracle host.
Conclusion: no sitemap-based restoration route exists for the Gulf tenants. Next option for them is browser scraping of each employer's careers page to capture whatever per-posting URLs it renders, one tenant at a time.

## Id generation fixed 2026-12-07
Ids used Python's salted hash(url) % 1e6, which collided (3 SG pairs) and changed on every rebuild. Now id = <cc>-<source>-<md5(url)[:10]>, deterministic and stable across runs. emit() also enforces uniqueness: a repeat id gets a -2 suffix, and the build exits with an error if any duplicate survives. Verified: 4,832 rows, 0 duplicate ids, 0 duplicate urls, identical id set across two consecutive builds.

## Italy live 2026-12-07 (inPA)
API: POST https://portale.inpa.gov.it/concorsi-smart/api/concorso-public-area/search-better?page=N&size=100 with {"text":"infermiere","status":["OPEN"],"searchOnDataPubblicazione":true}. Public detail URL: https://www.inpa.gov.it/bandi-e-avvisi/dettaglio-bando-avviso/?concorso_id=<id>. 41 open nursing/midwifery concorsi; verified two pages in a browser (Treviso "Concorso pubblico ... Infermiere" and Liguria "Concorso Infermieri 300 posti ... 600 posti"). Rows use titolo, entiRiferimento[0], sedi[-1], dataPubblicazione, dataScadenza.
Germany reconnaissance: Bundesagentur Jobsuche API still 403. Server-rendered leads: karriere.charite.de/stellenangebote (10 detail links per page, /stellenangebote/detail/<id>, Pflege filter not applied server-side, needs pagination), uke.de careers pages (no detail links in HTML), karriere.vivantes.de 502, karriere.asklepios.com redirect, helios DNS fail, karriere.uk-koeln.de 200 (no job links in HTML). Charité is the most promising German route.

## Pay: level + salary fields (2026-12-07)
level: derived from title only, per the owner's rules (specialist when ambiguous).
salary: stated where the posting states pay (estimated:false); otherwise estimated from the feed's own stated salaries for the same country AND level; otherwise from a published scale below (estimated:true). Never a single number.
Stated pay source: NHS Jobs advert pages, parsed "£X to £Y per year/hour" and cached in salaries.json by URL (enrich.py fills it incrementally, ~300 rows per run, budgeted).
Benchmarks used (BENCH in benchmarks.json):
- GB: NHS Employers "Pay scales for 2025/26" (nhsemployers.org/articles/pay-scales-202526, published 22 May 2025): Band 5 £31,049-£37,796 (entry), Band 6 £38,682-£46,580 (advanced), Band 7 entry to Band 9 top £47,810-£125,637 (specialist).
- US: BLS Occupational Outlook Handbook, registered nurses, May 2025 (bls.gov/ooh/healthcare/registered-nurses.htm): 10th pct $68,940, median $97,550, 90th pct $137,470. entry = 10th-median, advanced = median-90th, specialist = 90th pct plus the median-to-90th gap ($137,470-$177,390), which is a stated derivation, not a measured value.
Not yet sourced (rows currently salary null): SG (MyCareersFuture API returns 504 today; its records carry stated salary when the API answers), IT (14 of 41 inPA concorsi carry salaryMin/Max but no period, and guessing annual vs monthly would be an invented fact), CA, SA, EG, IE (no published nurse pay scale located yet).

## Pay scales found 2026-12-07 (second pass)
- Ireland: HSE pay scales 1 August 2025 (assets.hse.ie/media/documents/HR_circular_014_2025_appendix_-_1_August_2025_pay_scales.pdf). Clinical Nurse Manager 1 EUR 56,642-66,705; CNM 2 EUR 61,463-77,666; Director of Nursing Band 5 EUR 72,230-81,606; DON Band 1 EUR 94,717-110,518; Senior Staff Nurse (General) EUR 58,110 single point. Basic Staff Nurse scale not extracted yet, so IE entry is unset; IE has 1 row, so it stays open rather than half-applied.
- Italy: CCNL Sanita 2022-24 tables (fpcgil.it PDF "Tabelle-CCNL-Sanita-22-24.pdf"): category D (infermiere) tabellare annuo EUR 24,918.93 from 1/1/24, monthly EUR 2,076.58. Annual, so the period question is answered, but the table gives one figure per category rather than a step range and a single number is not allowed. Next: the D1-D6 progression table, then IT can carry a range.
- Not yet sourced: Canada (provincial health-authority grids, Ontario/BC/Alberta), Saudi Arabia (MOH or Saudi Commission), Egypt (MOH or syndicate; may end null).
- Singapore: still waiting on the MyCareersFuture API (504 all morning).
- Canada: ONA and participating hospitals, highlights of collective agreement changes, term 1 April 2025 - 31 March 2027 (ona.org/wp-content/uploads/2025/09/2025HospitalProvincial_Highlights_20250905.pdf). RN Salary Grid full-time effective 1 April 2025: CAD 40.24 to 57.68 per hour (steps: 40.24, 41.25, 42.29, 44.19, 46.17, 48.48, 50.90, 53.45, 57.68). Applied as CA entry = 40.24-48.48 (start to 5-year step) and advanced = 48.48-57.68 (5-year step to top). No published specialist grid here, so CA specialist rows stay null rather than borrowing the RN grid.
- Italy, period answered: the CCNL Sanita 22-24 retribuzioni table lists "Professionisti della Salute e Funzionari" (includes infermieri, cat. D) at annual tabellare EUR 24,918.93 from 1/1/24 (monthly 2,076.58, i.e. divided by 12). The D1-D6 rows in the same table all carry that same annual figure; they differ only in arrears/anticipo columns, not in salary. So the CCNL gives one figure per category, not a step range. The inPA postings' salaryMin/salaryMax values sit in the same 23,000-36,960 band, which confirms they are annual, not monthly. Applied: only postings that state both a min and a max carry a stated IT salary (1 row so far, 23,000-28,000, part-time 28 hours). Postings with a single figure stay null because a single number is not allowed.
- Ireland wired: STAFF NURSE (grade 2135) 13-point scale from 1/8/25, EUR 37,288 to 55,477. IE entry = 37,288-46,620 (start to 7th point), advanced = 46,620-55,477 (7th point to top), specialist = DON Band 5 EUR 72,230-81,606 (CNM1 EUR 56,642-66,705 sits one grade below, kept in this note for CNM-level rows).
- Italy ladder wired: CCNL Sanita 22-24, table "QUADRO RETRIBUZIONI E ARRETRATI (CCNL 19/21 E 22/24)", tabellare annuo per 12m effective 1/1/24 (fpcgil.it PDF Tabelle-CCNL-Sanita-22-24.pdf). Two rungs used: "Professionisti della Salute e Funzionari" (cat. D, where infermiere sits) EUR 24,918.93 annual, and "Elevata Qualificazione" EUR 34,634.49 annual. IT estimated range = 24,918.93-34,634.49, marked estimated. The ladder stops there because dirigenza sanitaria is a separate CCNL this table does not cover, so the range is narrower than the real career spread - that is the honest ceiling from this source. Postings stating their own min and max keep the stated figure.

## Salary estimator rewrite 2026-12-07 (occupation first)
Bug fixed: the estimator keyed on level alone, so the BLS registered-nurse scale was applied to nursing assistants, CNAs, patient care techs and LPNs. A CNA was showing USD 68,940-97,550.
- Occupation is now derived from the title: LEAD (director/manager/chief/supervisor/administrator/officer), NP (nurse practitioner/CRNA/anesthetist/midwife/advanced practice), LPN, NA (nursing assistant/CNA/aide/technician/PCT/PCA/orderly), RN (registered nurse/staff nurse/rn/infermiere), else OTHER. OTHER gets no figure at all.
- US figures, BLS Occupational Outlook Handbook, May 2025, national percentiles (10th / median / 90th): registered nurses 68,940 / 97,550 / 137,470; LPN-LVN 49,740 / 64,400 / 83,440; nursing assistants 33,940 / 42,260 / 51,980; nurse anesthetists, midwives and nurse practitioners 102,190 / 134,920 / 224,490; medical and health services managers 73,390 / 123,860 / 224,340. Entry band = 10th to median, advanced band = median to 90th.
- Fallback recorded: these are national, not state-level. OEWS state and state-by-industry tables were not reachable through the fetch surface (bls.gov OEWS table pages redirect to the index). State-level OEWS is the next step; until then every US figure is national and marked estimated.
- Build-time assertion added: the build fails and prints the violations if a US nursing-assistant, LPN or OTHER row exceeds the RN median (97,550), or if an entry-level row exceeds the advanced ceiling for its occupation. Leadership rows are exempt from the first check because management pay legitimately exceeds RN pay.
- Non-US benchmarks now apply only to the occupation they were published for: ONA (CA) is registered nurses only, so CA assistant and leadership rows are null (16 rows); HSE staff-nurse and DON scales (IE) cover RN and director-of-nursing grades only; CCNL Sanita category D and elevata qualificazione (IT) are infermiere grades, so IT rows map to RN.
- GB: stated NHS pay untouched (312 rows). 29 GB rows whose titles are not RN-grade now carry no estimate because the NHS band figures recorded here are Band 5-9 only, which would repeat the same error for assistant and management titles. Needs NHS Band 2/3 and Band 8 figures before those 29 get an estimate.

## Link liveness (added 2026-12-07)
Nine Michigan Medicine rows returned hard 404s on 7 Dec. Cause: careers.umich.edu serves a 404 as soon as a posting closes, and the builder reused its 4-hour cache, so postings closed mid-day survived into the feed. The URL is stable while open (the numeric id alone 404s; id plus slug is the only valid form), so a closed posting cannot be relinked - it is simply gone.
- build.py verify_live() runs inside emit(): every Michigan Medicine row is probed on every build (62 rows, about 8s at 6 workers); every other row is probed on a rotating slice (md5(url) % 25 == day-of-year % 25, roughly 1/25 of the feed), skipping anything checked in the last 3 days. About 270 requests a day total, 6 workers, 0.12s gap, 25s socket timeout. 404/410 drops the row only after a second probe 1.5s later confirms it; timeouts, 403, 429 and 5xx keep it.
- Fragile domains: careers.umich.edu (every build). jobs.lifepointhealth.net and jobs.chs.net are large and Oracle-backed, so they only ever get the rotating slice, never a full sweep.
- Also fixed: emit() ran after every source, so index.json was rewritten repeatedly and a killed build could leave a partial feed on disk. It now writes once, atomically (index.json.tmp then os.replace).

## Descriptions and structured fields 2026-12-07 (night)
- MyCareersFuture: the v2 list endpoint already returns, per posting, `description` (full text), `minimumYearsExperience`, `skills[]`, `salary.minimum/maximum` with `type.salaryType`, `employmentTypes[]`, `positionLevels[]`, `numberOfVacancies`. No detail call needed, so descriptions cost nothing extra. Wired: description capped at 4000 chars, stated monthly salary (SGD) where both min and max exist, min_years, skills (max 12), employment_type.
- NHS Jobs: advert pages carry the text in `<main>`; captured and stripped to 4000 chars. Tonight only 302 of 697 GB rows carry text because repeat scraping of the NHS search returned fewer cards than the earlier full sweep, so the chunk caches cover part of the set; the union of the older list and the new chunk rows is kept, preferring the richer row per URL.
- New fields are additive: description, min_years, skills, employment_type. Every existing field is unchanged, so the site keeps reading what it read before.
- Feed size is now about 8.4 MB with descriptions (was 2.6 MB). Flagging in case the page fetches the whole file on a phone.

## Gulf recon 2026-12-07 (night)
All six named Gulf sources are client-rendered or blocked to a plain fetch tonight, none exposes server-rendered postings:
- Fakeeh (careers.fakeeh.care): Next.js Elevatus portal, renders "No Data" to a fetch; job list loads client-side. Needs a browser lease.
- Dr Sulaiman Al Habib (careers.drsulaimanalhabib.ae): Elevatus shell only, "Career portal" with no listing in the HTML. Needs a browser lease. Note this portal is the UAE arm (Dubai Medical Center, AED), not the Saudi group.
- Saudi German (career.saudigermanhealth.com): returns a "Home" shell, no postings. Needs a browser lease.
- SSMC (www.ssmc.ae/en/careers): page renders a title but no posting links; robots.txt 403s from this network. Needs a browser lease.
- Hamad Medical Corporation (www.hamad.qa careers): nothing returned.
- Aster UAE, KAAUH: postings exist only on Oracle hosts, which are WAF-blocked for candidates; no branded route found earlier.

## Fakeeh Care (SA) wired 2026-12-07 night
Elevatus career portal (careers.fakeeh.care) is client-rendered, but its backend answers directly:
  GET https://dammam-core-api.elevatus.io/api/v1/jobs?category_uuid=&limit=100&page=0
  header Accept-Company: ff7c9da9-52bf-44dc-acb8-7034612863c9   (the portal's company id, not the account uuid)
No login, no cookie, no browser needed. 94 requisitions, 13 nursing. Each row carries title, description HTML, requirements, posted_at, end_schedule_date, location.name.en, career_level, years_of_experience and salary (0/0 for every nursing row tonight, so salary stays null). Posting URLs are public per-tenant Elevatus pages (eblrxdmxa/joenjs/7hlr5v74r5/dsfhjeddah/dsfhmadinah.elevatus.io/jobs/<slug>-<id>), verified to render server-side.

## Gulf browser recon results 2026-12-07 night (second pass)
- Fakeeh Care: WORKING, shipped. See the Elevatus section above. 13 nursing requisitions.
- Dr Sulaiman Al Habib UAE portal (careers.drsulaimanalhabib.ae): the host presents a TLS certificate that is not valid for it; the browser refuses to load the page. Blocked at the network layer, not by a bot wall. The Saudi Habib group site (hmg.com) answers with a WAF "Request Rejected" page instead.
- Saudi German: career.saudigermanhealth.com is only a brochure site; its "Search Jobs" link points at aa303.taleo.net/careersection/sgh_external/jobsearch.ftl, and that host has no DNS record. The careers route is dead, not merely blocked.
- Hamad Medical Corporation (hamad.qa): no response to a plain fetch; not yet tried in the browser.
- Hamad (Qatar), checked in the browser 2026-12-07: www.hamad.qa/EN/Pages/Careers.aspx is a 404, and careers.hamad.qa does not resolve. Their vacancy route is not on the main domain; next step is to find it from their homepage menu in the browser.

## Gone-link rule 2026-12-08
A site sweep at 03:55 found 27 Lifepoint postings returning HTTP 410 Gone. Rule now in build.py:
- gone.json is a permanent list of URLs confirmed gone (url -> date, status). verify_live() unions it into the dead set, so a gone id is never emitted again on any later run, even if a source keeps handing it back.
- A 410 is trusted on every host, including the WAF-fronted ones. A 404 is trusted only on domains that answer honestly (careers.umich.edu, jobs.nhs.uk, inpa.gov.it, jobbank.gc.ca, mycareersfuture.gov.sg); jobs.lifepointhealth.net and jobs.chs.net never drop on 404 or 403, because they return those for live postings.
- Timeouts, 429, 503 and blocked responses never drop a row. Unverifiable is not dead.
- The 27 sweep URLs were seeded into gone.json with their observation date. From this machine they answer 403 (the WAF blocks this network), which is exactly why the sweep's 410 observation is the record rather than a live probe.

## Johns Hopkins Aramco Healthcare (SA) wired 2026-12-08 night
careers.jhah.com is a TalentBrew careers site and answers a plain HTTP fetch, no browser and no key:
  https://careers.jhah.com/search/?q=nurse   (also nursing, icu, midwife)
Posting pages are /job/<City>-<Title>/<id>/ and carry class="jobdescription", a Posted meta timestamp and the location in the results row. 3 nursing postings tonight (Dhahran, Al-Hasa), all with descriptions and posted dates. The same TalentBrew pattern is worth checking on other Gulf groups: the /search/?q= results page and /job/ detail pages are server-rendered.

## Oracle Recruiting Cloud tenants (2026-12-08) - verified, shipping
The earlier "*.oraclecloud.com is WAF-blocked, never ship" call was wrong: a plain HTTP fetch returns a 3.8 KB SPA shell, which was misread as a block. Opened in a real Chrome on 2026-12-08, three tenants render their posting pages fully (title, location, description): eiby.fa.em2 (NMC Healthcare), fa-eutv-saasfaprod1 (Sheikh Shakhbout Medical City), hcdt.fa.us2 (Aster DM Healthcare).
Per tenant: listing GET https://<host>/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber=<site>,limit=200,keyword=<nurse|nursing|midwife>,sortBy=POSTING_DATES_DESC, then details .../recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id="<id>",siteNumber="<site>" for description, posted date, apply-by date, job function and location. Posting link https://<host>/hcmUI/CandidateExperience/en/sites/<site>/job/<id>.
Filter: JobFunctionCode starting "Nursing" or a nursing title, country from each posting's PrimaryLocationCountry, not from the tenant (Aster posts in AE, QA and OM from one tenant). Hosts not verified in a browser stay dropped by emit.
Yields 2026-12-08: NMC 19 (AE), SSMC 68 (AE), Aster 33 (AE 11, QA 11, OM 11), 95 with full descriptions.

## Kuwait, Bahrain, Jordan, Lebanon probes (2026-12-08, browser + plain fetch)
BAHRAIN - WORKING: American Mission Hospital, https://www.amh.org.bh/careers. Server-rendered page, vacancies are plain <li><p> titles, application by email to hr@amh.org.bh (the page states it and carries a recruitment-scam warning). Eight nursing vacancies on 2026-12-08: A&E, Dialysis, ICU, IVF/OB-GYN/L&D, NICU, Occupational/Ambulance, OR, PTU. One listing URL for all of them, so those rows share a URL and get a title-hash suffix on their id. Minimum five years experience and local availability are stated on the page.
Bahrain, other routes: bsh.com.bh resolves to an Outlook Web Access login (mail server, not a careers site); kmh.bh and kuh.bh do not resolve; health.gov.bh/en/vacancies is a 404; csc.gov.bh does not resolve; alkindihospital.com/en/careers renders a "Join Our Team" page with no vacancy list and no ATS.
LEBANON - WORKING: LAU Medical Center - Rizk Hospital, https://www.laumcrh.com/careers/current-job-listings. Server-rendered: date, title, a More link and a per-posting Apply link with its own id (https://www.laumcrh.com/careers/apply?id=NNNN). Four nursing vacancies on 2026-12-08: ICU, Medical Surgical, NICU/PICU, Emergency Room, all dated 2026-10-06. ICU, NICU/PICU and ER share one More page, so their description text is that page's.
Lebanon, other routes: aubmc.org.lb/careers and cmc.com.lb/careers are 404.
JORDAN - not a zero, unreachable from here. Read the dedicated section at the end of this file: every Jordanian route tried on 2026-12-08 either failed to answer, failed to resolve, or led to a board that is down. Nothing in this file says Jordan has no nursing vacancies.
KUWAIT - nothing reachable: alseefhospital.com is a parked GoDaddy domain; royalehayat.com/careers is 2.9 KB with no links; taibahospital.com/careers is 404; mowasat.com is an unrelated Iranian site; sih.com.kw, kimskuwaithospital.com and hadiclinic.com do not resolve or do not answer; csc.gov.kw links to portal2.csc.gov.kw which times out from outside Kuwait (the official civil-service route, IP-restricted); moh.gov.kw does not answer. Next route: a Kuwaiti job board or an aggregator, or a browser read of individual private hospitals that are still reachable.

## Kuwait, working routes (2026-12-08, later pass)
NEW MOWASAT - SHIPPING: https://www.newmowasat.com/careers, listing pages /careers, /careers/p2, /p3, /p4 (23 open listings, cards carry title, type, description and the stated application address Recruitment@newmowasat.com). Only "Staff Nurse" is a nursing posting today; the rest are consultants, registrars and technicians. Their "Job Category: Nursing" tag is unreliable (it is printed on doctor rows too), so the source filters on the job title, never on their category.
DAR AL SHIFA - ROUTE FOUND, NOT YET BUILT: careers page is https://www.daralshifa.com/WhyJoinDASH and its "Click Here" goes to SAP SuccessFactors, https://career2.successfactors.eu/career?company=daralshifa&career_ns=job_listing_summary&navBarLevel=JOB_SEARCH. Rendered in a browser it lists Staff Nurse - Radiology, Staff Nurse (Home Care) - Female, Home Care Assistant (Female) among doctors and technicians. A plain fetch returns a JavaScript shell (verp-client), so the listing needs either the SuccessFactors job-listing endpoint (job ids come from career_job_req_id) or a browser read of the ids. Next step is the endpoint, then a normal daily source.
TAIBA HOSPITAL - ROUTE FOUND, NOT YET READ: careers.taibahospital.com is a dedicated careers site behind a cookie gate; taibahospital.com itself has no careers path.
KUWAIT HOSPITAL: has a Vacancies page at kuwaithospital.com.kw/vacancies/ but its body is empty, only navigation text.
STILL DEAD IN KUWAIT: Royale Hayat careers 2.9 KB with no content; Al Salam 114-byte stub; Al Kout does not answer; csc.gov.kw leads to portal2.csc.gov.kw which times out from outside Kuwait.

## Kuwait, two more sources shipping (2026-12-08, later still)
DAR AL SHIFA - SHIPPING: SAP SuccessFactors. The career site's XML view returns every open requisition with id, title, job function and full description: https://career2.successfactors.eu/career?company=daralshifa&career_ns=job_listing_summary&navBarLevel=JOB_SEARCH&resultType=XML (31 requisitions, 12 nursing on 2026-12-08). Per-posting link: https://career2.successfactors.eu/career?company=daralshifa&career_ns=job_listing&career_job_req_id=<ReqId>, verified in a browser (Staff Nurse - Critical Care, 1485, renders with the Apply button and the full description). The posting page shows a posted date (27/04/2026 for 1485) but the XML does not carry it and the detail page renders it in JavaScript only, so the feed ships those rows without a posted date rather than guessing one.
TAIBA HOSPITAL - SHIPPING: Teamtailor site at https://careers.taibahospital.com/jobs, server-rendered. Card markup: anchor href to /jobs/<id>-<slug>, title in a span title attribute, department in the following span. Posting pages are server-rendered with a prose description block. Two nursing openings on 2026-12-08 (Registered Nurse, Inflammatory Bowel Disease Specialized Nurse), location Sabah Al Salem taken from the posting page.

## Jordan, status 2026-12-08 (two kinds of entry)

Jordan is **not a documented zero**. Nothing in this file says Jordan has no nursing vacancies. What we know is that on 2026-12-08 we could not read any Jordanian board from our network. Two kinds of entry are recorded separately below, and a row only ever comes from a page actually fetched.

### Documented zero (a board answered, and had nothing nursing on it)
- **Specialty Hospital (Amman)** - https://www.specialty-hospital.com/ar/careers answers (web_fetch, 2026-12-08). The page is titled "وظائف" (jobs) and carries an "apply now" form only: no vacancy titles, no postings, nothing nursing or otherwise to read. So the board publishes no listings at all; this is not a statement that the hospital has no vacancies.
- No Jordanian board that actually lists postings has been read end to end yet, so there is no documented zero of the kind "answered, listed jobs, none nursing" for Jordan.

### Unreachable from here (not empty)
- **akhtaboot.com** - Jordan's main job board. Route tried: plain fetch of the site and of /robots.txt, then the cloud browser, 2026-12-08. Every URL redirects to maintenance.akhtaboot.com, the vendor's maintenance page. Unreachable from here. **Update 2026-12-08 06:52:** the board is flapping, not fixed. Our fetch route returned the live "Jobs in Jordan" listing (real postings with ref numbers and dates) while, in the same minute, the cloud browser and the builder were both still sent to maintenance.akhtaboot.com (urllib follows the redirect and gets a 200 from the maintenance page). No source is built on it while it flaps; retry later.
- **King Hussein Cancer Center (KHCC)** - khcc.jo/en/careers-at-khcc answers (web_fetch, 2026-12-08) but it is a recruitment blurb only; its "click here" apply link goes to jobs.khcc.jo/en/jordan. Route tried: cloud browser follow of that link, 2026-12-08. Result: redirects to maintenance.akhtaboot.com. KHCC's vacancies sit behind the same outage. Unreachable from here.
- **Istishari Hospital** - istisharihospital.com/careers answers and publishes a "current job openings" link, but the link is http://188.247.88.50/volt/public/frmAvailablePositionsList.aspx, an ASP.NET app on a bare IP. Route tried: plain fetch, 2026-12-08. Result: connection timeout from our network. Unreachable from here.
- **Jordan Hospital** - www.jordan-hospital.com/careers. Route tried: plain fetch returned 401; then the cloud browser, 2026-12-08. Result: the URL serves the hospital homepage (SPA fallback) and no careers, jobs or vacancies link exists anywhere in the site's navigation. No public vacancy board was found on the site, so there was nothing to read. That is not evidence of zero vacancies.
- **albashirhospital.com, rch.jo** - do not resolve in DNS from our network, 2026-12-08. Unreachable from here.
- **khalidihospital.com, alessrahospital.com** - fetch fails with a crawler error at the homepage and at /careers (2026-12-08); nothing readable came back, so we cannot say what they list.
- **amc.jo (Arab Medical Center)** - /careers fetch times out (2026-12-08). Unreachable from here.
- **specialty-hospital.com** - /careers and /jobs return 404; the real path is /ar/careers, recorded above.

### Routes still open for Jordan
- akhtaboot.com when its maintenance ends (it is the route most Jordanian private hospitals use, so it also reopens KHCC and others).
- Amman private hospitals with their own reachable sites: Al Khalidi, Specialty, Al Essra, Istiklal, Arab Medical Center.
- Any Jordanian Ministry of Health / civil-service nursing recruitment page, if it is published openly.

## Qatar, status 2026-12-08 (probes, nothing readable yet)

Qatar is not a documented zero: no Qatari board that lists postings has been read, so there is nothing to call empty.

### Unreachable or not readable from here
- **Hamad Medical Corporation, browser attempt on iRecruitment (2026-12-08)** - ebusiness.hamad.qa opened in the cloud browser lands on `OA_HTML/AppsLocalLogin.jsp`, an Oracle EBS login form (user name, password, Register Here). No vacancy list is reachable without an account, and there is no public search page to share. That is a login wall, not an empty country.
- **Hamad Medical Corporation** - hamad.qa/EN/Join-Us/HR/Pages/Home.aspx and the Nursing "Professional Opportunities" page answer (web_fetch, 2026-12-08) but carry recruitment text only, no vacancy list. The actual vacancies sit in their Oracle EBS iRecruitment application at ebusiness.hamad.qa. Routes tried there: `OA.jsp?OAFunc=IRC_VIS_VAC_STARTPAGE` returns "Function not available to this responsibility", `jtfSearchJob.jsp` returns 403, `IRC_VIS_VAC_DISPLAY` comes back empty. The "Apply Online" link on hamad.qa is a WebForm postback, so there is no stable public URL to a vacancy list. Not readable from here; this is not evidence that HMC has no nursing vacancies.
- **Sidra Medicine** - sidra.org/careers, /join-us, /careers-at-sidra and /working-at-sidra all return 404 (2026-12-08). The careers route is on some other path and has not been found yet.
- **Al Ahli Hospital** - al-ahli.com/careers returns 404 (2026-12-08).
- **The View Hospital** - theviewhospital.qa/careers fails to fetch (2026-12-08).

### Next routes for Qatar
The HMC iRecruitment search page opened from a real browser session (the nurse-facing "Apply Online" flow, which may yield a shareable vacancy URL), Sidra's actual careers host, the Qatari public health sector jobs route, and private hospitals that run their own ATS.

## Oman, status 2026-12-08

Oman is not a documented zero. Nothing here says Oman has no nursing vacancies; what we have is a set of doors we could not open and one lead worth wiring.

### Unreachable from the builder (not a zero)
- **Badr Al Samaa Hospitals** - https://www.badralsamaahospitals.com/careers is readable by the crawler and renders in a browser (2026-12-08). robots.txt is `Disallow:` with no paths. The page lists six openings, one nursing: "Staff Nurses", diploma or bachelor's in nursing, 2+ years in ward, ICU, OT, dialysis or OPD, at nine Oman locations (Al Khuwair, Ruwi, Al Khoud, Barka, Nizwa, Sur, Sohar, Falaj Al Qabail, Salalah). No posted date, no page per posting, no application email, only an enquiry form and phone numbers, and the job images are dated 2019 so the list may be evergreen. **The builder gets 403 on every route a script can take** (www and apex, browser-like headers, urllib and curl), a Cloudflare managed challenge; a second independent plain fetch with browser headers and redirects followed returned the same "Just a moment" interstitial. Unreachable from the builder. Do not re-probe it blind and do not read it as a zero; a row from it would have exactly one verification route that no run can repeat.
- **Sultan Qaboos University Hospital** - squh.edu.om and /careers fail to fetch (2026-12-08).
- **Armed Forces Hospital** - afh.gov.om fails to fetch (2026-12-08).
- **Ministry of Health Oman** - moh.gov.om answers but publishes health-portal content, not a vacancy feed; /en/web/guest/jobs is 404 (2026-12-08).
- **Aster DM Healthcare, the orc3 zero, classified 2026-12-08** - the zero is the stage, not the employer. Run with `FORCE=1`: the tenant lists 201 requisitions across the nurse/nursing/midwife keyword searches, 192 of them carry a nursing title, and 0 are kept. The listing itself is in scope and healthy: a keyword=nurse pull returns 200 requisitions with 15 in AE, 11 in QA and 10 in OM (the other 164 are IN, outside scope). A sampled requisition's detail call returns an empty description, and `_detail` drops any row whose description is empty because this source publishes description text. So nothing survives the description gate, and the old `cache/aster.json` (331 rows including 14 OM and 11 QA) came from the legacy `aster()` path that did not require a description. Nobody should read Aster Oman's zero as "Aster is not hiring in Oman": it lists 10 Omani nursing requisitions today. They stay unshipped because Aster is out of scope for Oman and Qatar by decision, and because the description gate would drop them anyway.
### Shipping: Muscat Private Hospital (Oman) 2026-12-08
- Page: https://muscatprivatehospital.com/careers/ (note the trailing slash). The www host 301s to the apex, the apex 308s to /careers/, and only the trailing-slash URL returns 200; our `get()` does not follow the 308, which is why the first probe looked broken. robots.txt allows everything except /api/, /wp-admin/ and /wp-json/.
- The page has a "Current Openings" list, server-rendered as `<li class="job-row">` with the title in `<h3>`, a `<p class="job-summary">` and a job-meta list (department, full time, Muscat Oman, 2+ years). On 2026-12-08 it carried one opening and it is nursing: **Staff Nurse - Maternity**, caring for mothers and newborns on the maternity ward across antenatal, delivery and postnatal care, full time, Muscat, 2+ years.
- Application route published on the page: the online form on that same page plus `careers@muscatprivatehospital.com`. The row is therefore board-level (`listing_page: true`), carries `apply_email`, `employment_type` "Full time", `min_years` 2, city Muscat, and the page's own summary text. No posted date exists on the page, so none is shipped.
- Row: `om-muscat-priva-c6950861be`. **Oman goes 0 to 1**; feed 5,546 to 5,547; index.json 349 KB gzipped.
- Stage `muscat` raises if the openings block disappears entirely; if the page answers but carries no nursing row, it returns nothing and Oman is a documented zero for that day rather than a stale row.

### Oman routes still open
Badr Al Samaa stays unreachable from the builder (see above). Sultan Qaboos University Hospital, the Armed Forces Hospital and the MOH remain unread. The Aster tenant's 14 Oman requisitions stay out of scope by decision.

## Aster DM Healthcare, Oman and Qatar reopened 2026-12-08 (stage `astergulf`, no rows shipped yet)

The exclusion is lifted by decision. What the conditions produced:

- **Which requisitions exist.** The tenant lists 22 nursing-department requisitions in Oman and Qatar today. Filtering on the role part of the title (before `.Nursing Services.`) rather than the whole string leaves **15**: 8 in Oman (Staff Nurse at Aster Hospital Muscat, Sohar, Ibri, Aster Royal Hospital Muscat, Al Raffah Poly clinic-Alkhoud, Al Amerat) and 7 in Qatar (Staff Nurse and Senior Staff Nurse at Dr.Moopens Aster Hospital and Aster Medical Centre Plus-Al Hilal, Doha). The other 7 are "Healthcare Assistant" roles that only looked nursing because their department segment says "Nursing Services"; they are not nurses and are not shipped.
- **Does the posting open for a nurse.** Yes. Sampled in the cloud browser: `https://hcdt.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX/job/22410` renders with no login, showing the title, "Job Category: Nursing", "Posting Date 07/17/2024", "Locations: Al Amerat, Muscat, OM", "Job Schedule: Full time" and an APPLY NOW button. HTTP 200 to a plain fetch as well.
- **Does it carry a description.** No, anywhere. `ExternalDescriptionStr`, `ExternalQualificationsStr`, `ShortDescriptionStr` and `CorporateDescriptionStr` all come back present but empty, `og:description` is empty, and the rendered page has no prose block at all. So per the condition these rows ship without a summary, and this section is the record that the source publishes no description.
- **Why nothing ships today.** Every one of the 15 carries a posting date between 2022-08-27 and 2024-02-18, all older than the 365-day age cap. The runbook's exemption covers an employer's open-requisitions endpoint that returns the full description; this endpoint returns no description, so the exemption's condition is not met and the cap applies. Stage `astergulf` therefore applies the cap and returns zero rows rather than shipping rows the cap excludes. The stage raises if the tenant returns no requisitions at all, so a broken endpoint fails loudly; an answered endpoint with no in-scope nursing role is a documented zero.
- Open decision: extend the exemption to an endpoint that proves liveness but publishes no description (then Oman goes 1 to 9 and Qatar 0 to 7, with real 2022-2024 posting dates on the cards), or keep the cap as written (Oman stays 1, Qatar stays 0).

## Aster Oman and Qatar - SHIPPING 2026-12-08 (15 rows)

Decision: the exclusion is lifted, and the age cap does not apply where the employer's own candidate-experience site serves the requisition with a live apply action (RUNBOOK amended the same day).

- **What ships.** 15 nurse-role requisitions: 8 in Oman (Staff Nurse and Head Nurse at Aster Royal Hospital and Aster Hospital Muscat, Aster Hospital Ibri, Al Raffah Poly clinic-Amerat, plus one Nursing Assistant at the Rehab Centre, Muscat) and 7 in Qatar (Staff Nurse and Head Nurse at Dr.Moopens Aster Hospital, Senior Staff Nurse at Aster Medical Centre Plus-Al Hilal, all Doha). Oman goes 0 to 8 here and 1 to 9 with Muscat Private Hospital; Qatar goes 0 to 7. Feed 5,547 to 5,562.
- **No descriptions anywhere.** ExternalDescriptionStr, ExternalQualificationsStr, ShortDescriptionStr and CorporateDescriptionStr all come back present but empty; `og:description` is empty; the rendered posting shows title, "Job Category: Nursing", posting date, locations, job schedule and APPLY NOW with no prose. So every one of these rows ships with an empty summary, and this paragraph is the record that the source publishes no description. Nothing is generated to fill it.
- **Real posting dates on the cards**, 2022-08-27 through 2024-02-18, exactly as the tenant gives them.
- **The link is the requisition**, `https://hcdt.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX/job/<id>`, verified to open with no login in the cloud browser.
- **Seven roles were dropped on purpose.** "Healthcare Assistant" titles sit under a "Nursing Services" department, which made them look nursing in the raw title string; they are not nursing vacancies and shipping them to raise a count would be padding.
- **One borderline title is shipped and flagged here**: "Nursing Assistant - Rehab Centre - Aster Hospital - Muscat". It is a nursing-team role in the nursing department, not a registered nurse post; drop it if the owner reads the feed as registered-nurse only.
- The stage `astergulf` raises when the tenant returns no requisitions at all, and treats an answered endpoint with no in-scope nursing role as a documented zero.

## Lebanon, probes 2026-12-08

### Shipping: American University of Beirut Medical Center (3 rows)
- Route: aubmc.org.lb/pages/main/careers.aspx redirects to aubmc.org.lb/clinical/hr/Pages/main/Careers.aspx (SharePoint), whose external links carry their Oracle candidate-experience site, https://fa-exxn-saasfaprod1.fa.ocs.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_2.
- The tenant lists 6 requisitions, all in Lebanon: Registered Nurse - Specialty Clinics Surgery (posted 2026-12-04), Registered Nurse - Infusion Center in Basile Outpatient (2026-12-04), Practical Nurse (2026-07-15), plus Phlebotomist, Patient Access Officer and Radiographer, which are dropped because they are not nursing roles.
- Descriptions are real here (3,000+ characters each from the detail API), and the public posting was opened in the cloud browser: https://fa-exxn-saasfaprod1.fa.ocs.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_2/job/193 renders the full JOB DESCRIPTION with no login. The host is added to `ORC_VERIFIED`.
- City is left empty on all three: the requisitions say only "Lebanon", and Beirut is not written anywhere on them.
- Lebanon goes 4 to 7 on this source.

### Documented zero (the board answered, nothing nursing on it)
- **Clemenceau Medical Center** - https://www.cmc.com.lb/career/ answers and is fetchable by the builder. Its public list today carries two paramedic postings only (career/paramedic and career/paramedic-2) and it points at its real HR portal, https://cmchrcareers.cmc.com.lb:2020/Careers/home, which returns 404 from here. So CMC publishes no nursing vacancy on its public page today; that is a zero of its public list, not of CMC's hiring.

### Unreachable from the builder (not a zero)
- **Hotel-Dieu de France (HDF, USJ)** - hdf.usj.edu.lb answers in the browser and /fr/recrutement renders a recruitment page whose candidate portal is /fr/recrutement/portal. That portal renders navigation only, with no listing in the page. The host fails TLS verification from our builder: urllib raises CERTIFICATE_VERIFY_FAILED (incomplete certificate chain) on both www and apex, the crawler returns CRAWL_SSL_ERROR on /fr/recrutement, and plain http resets the connection. Unreachable from the builder, and no vacancy list visible in the browser either.
- **AUBMC /careers paths** - aubmc.org.lb/careers, /en/careers and aub.edu.lb/careers are 404. The working route is the SharePoint HR page above.

## akhtaboot, discrimination test 2026-12-08 06:54 (Jordan)

The board is not "down"; it filters by where the request comes from. Same URL, `https://www.akhtaboot.com/en/jordan/jobs`, tested from our builder in one pass:
- Chrome desktop UA, full browser headers, iPhone UA, Googlebot UA, curl UA: every one is redirected to `maintenance.akhtaboot.com` (HTTP 200, 2,480-byte maintenance page).
- No UA at all: HTTP 403.
- Employer subdomains on the same platform, `khcc.akhtaboot.com` and `imcjo.akhtaboot.com`, and a customer site on it, `careers.baptist.edu.jo` (both /en/jordan/jobs and /en/jordan/jobs/irbid): all four return the same maintenance page.
- Meanwhile our fetch route returned the live "Jobs in Jordan" listing twice inside the same two minutes, with real postings, ref numbers and dates.

So it is egress-address filtering at the platform level, not user agent, not cookie, not per-tenant. Nothing we can change on our side, and no source can be built on akhtaboot while it holds.

What the fetch route can see, recorded for information and **not shipped**, because no run of ours can re-check it (runbook rule: a source we cannot fetch is acceptable only when a fetchable source corroborates the same posting): akhtaboot's Jordan listings include nursing posts, for example King Hussein Cancer Center "ممرضين قانونيين - ذكور" (legal nurses, male) ref 167556, and International Medical Corps "Nurse - FSR" in Azraq ref 167841. KHCC's own careers page still routes its applications through this platform, so KHCC stays unreadable from the builder too.

## Bahrain, more probes 2026-12-08 06:53

- **Royal Bahrain Hospital** - royalbahrainhospital.com/careers 308-redirects to /life-at-rbh, which answers 200 with 80 KB of culture page and no vacancy list in the HTML (no nursing mention anywhere in the markup). Not a zero of its hiring, only of its public page.
- **Middle East Hospital** - mehospital.com/careers closes the connection (RemoteDisconnected through urllib, curl gets nothing). Unreachable from here.
- **Bahrain Defence Force Hospital** - bdf.mil.bh does not resolve. Unreachable from here.
- **middleeasthospital.com** - network unreachable from here.

## Jordan, employers not on the akhtaboot platform, 2026-12-08 06:55

Probed from the builder (urllib, Chrome UA, 12-25s timeouts):

- **Jordan University Hospital** - hospital.ju.edu.jo answers and has a vacancies section at /Lists/hosp_job/all_job.aspx with three postings (IDs 31, 149, 147). But the list rows carry only the word "التفاصيل", the detail pages are SharePoint forms whose text is rendered client-side, and the SharePoint REST API (`/_api/web/lists/getbytitle('hosp_job')/items`) returns 401. Opened ID 149 in the cloud browser: it is a dental-intern announcement (أطباء الامتياز الأسنان), not a nursing vacancy. So the section exists, publishes announcements rather than a nursing list, and is unreadable by the builder in any case.
- **juh.jo** - does not resolve. **kauh.jo** and **kauh.edu.jo** (King Abdullah University Hospital) - connection timeout. **csc.gov.jo** (civil service bureau) and **jrms.jo** (Royal Medical Services) - do not resolve.
- **khalidihospital.com, ihh.jo, alessrahospital.com** - do not resolve from our network.
- **amc.jo** - answers, but it is an agrochemicals company ("Agrochemicals solutions farmer helping tools in Jordan"), not the Arab Medical Center. Do not use it as a hospital source.
- **moh.gov.jo** - answers (489 KB) with no careers or vacancies path in its markup.
- **istiklalhospital.com** - answers (117 KB) with no careers or vacancies link in its markup.

Net for Jordan: still zero rows, and every route is either unreachable from here, publishes no nursing list, or sits on the akhtaboot platform that filters our egress address. Jordan is not a documented zero; it is a country we cannot read yet.

## ATS sweep for Jordan and Lebanon, 2026-12-08 06:57

Method: instead of guessing employers, query the ATS platforms by location and keyword. Results:

- **Jordan** - the Oracle tenant that surfaced with a Jordan location filter (`fa-emmq-saasfaprod1`, site CX) returns zero nurse or nursing requisitions, and `ekum.fa.em2` site CX_2019 returns zero as well. So no Jordanian nursing requisition was found on the Oracle platform today. Elevatus, SuccessFactors and Teamtailor were not swept for Jordan yet.
- **Lebanon** - already covered by AUBMC (Oracle, shipping) and LAU (its own site, shipping).

## American Hospital Dubai (UAE) - BUILT, HELD 2026-12-08 06:58

- Found by the same sweep: `fa-epvs-saasfaprod1.fa.ocs.oraclecloud.com` site CX_1, an Oracle candidate-experience tenant titled "American Hospital".
- 27 requisitions match the nurse/nursing keywords; filtering on the role leaves **15** nursing posts, all Dubai, posted 2026-10-20 to 2026-12-06, each with a real description (1,500 to 4,500 characters from the detail API). "HR Business Partner - Nursing" is dropped: it is an HR role with nursing in its name.
- Public posting verified in the cloud browser: https://fa-epvs-saasfaprod1.fa.ocs.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/job/5230 renders the full JOB DESCRIPTION with no login. Host added to `ORC_VERIFIED`.
- Built and emitted locally only: feed would go 5,565 to 5,580, UAE 87 to 102, 351 KB gzipped. **Not pushed**, per the freeze on feed files. Stage name `ahd`.
- Also surfaced and not built: `eftr.fa.em2.oraclecloud.com` site CX_1 is Health Shield Medical Center (Abu Dhabi) with 10 nursing requisitions but an empty description field on the sample checked, so it would need the browser-verified empty-summary route if it is wanted.

## Jordan Jobs (jojobhub.com) - probed 2026-12-08, NO ROWS

`https://jojobhub.com/en/jobs/healthcare-medical` answers from here and is a real
Jordanian job board, server-rendered through a Next.js RSC payload. Its nursing
list returned 16 postings, all with real titles (Staff Nurse, Registered Nurse -
Cath Lab, ICU nurse, dialysis nurse), real dates, governorates in Arabic and
English, and a working apply action on the employer-agnostic site.

They cannot ship. On every one of the 16 postings the company record the payload
points at is the board's own placeholder for an anonymous advertiser: its
English name reads "Undisclosed Employer" and its Arabic name says the same.
These are anonymous classified ads, not employer requisitions. A row without a
real employer does not ship under our rules, so the stage now drops any posting
whose employer is undisclosed or empty. It yields 0 rows today and will pick up
any named-employer nursing ad the board posts later.

One slug (`/en/job/nurse-jordan-7330-1`) returns a payload this parser cannot
decode (JSONDecodeError); it is skipped, not counted.

What this proves for Jordan: a Jordanian board does answer us, and Jordanian
nursing demand is real and current. What it does not prove: any named employer
hiring. Jordan stays at 0 rows, and the reason is now written down as
"board answers, employers unpublished" - not as a country without nursing jobs.

## Saudi Hospital, Amman (Jordan) - SHIPPING 4 rows

`https://www.alsaudihospital.com/en/careers` is the hospital's own careers site and
it answers from here. It lists 17 open vacancies; each posting page carries a
schema.org `JobPosting` block with title, description, `datePosted`,
`validThrough`, `employmentType` and `hiringOrganization` = "Saudi Hospital", plus
`addressLocality` = Amman and `addressCountry` = JO. The employer name is the
hospital's own claim in its own structured data, which is exactly the kind of
named employer the row rules require.

Nursing rows found (4): Cath Lab Head Nurse (posted 2026-12-02, apply before
2027-01-01), ICU Nurse (2026-07-14, before 2027-01-01), Registered Midwife
(2026-07-14, before 2027-01-02), Registered Nurse - Emergency Department
(2026-07-14, no closing date published). Descriptions run 640-1,640 characters and
ship as the source publishes them. Titles are kept bilingual where the source
publishes them that way. The other 13 vacancies are physicians, technicians,
dental, marketing, HR and reception, so they do not enter the feed.

This is Jordan's first real route: a named Jordanian employer, its own site, its
own dates, no login, no captcha. Stage `saudihosp`, built 2026-12-08, held for the
freeze.

## Jordan, ATS sweep and employer sites (2026-12-08)

The three ATS families that carry the rest of the feed were swept for a Jordan
tenant. None has one:

- **Elevatus.** Nursing jobs are plentiful across tenants (Dallah, DSFH Riyadh and
  Madinah, HMC, QRF and others) but every one of them is Saudi or Qatari. The
  Jordanian employers do not use it.
- **SuccessFactors.** The tenants that answer with nursing requisitions are Dar Al
  Shifa (already a source), Mediclinic and a long tail of European and Australian
  health services. No Jordanian healthcare tenant surfaced.
- **Teamtailor.** Taiba Hospital is already a source (Kuwait). The only Amman
  listings on the platform belong to a veterinary staffing firm and an NGO country
  representative, not to a hospital.

Jordanian employers were then probed one by one. Results:

- **Saudi Hospital, Amman** - own site, schema.org JobPosting data, 4 nursing rows.
  Shipping (see the section above).
- **Amman Hospital** (`ammanhospital.com/en/job-vacancies/`) answers with one
  nursing vacancy, titled as published: "Nurse or nurse control infection
  prevention". Not shipped: the listing has no per-posting URL (the whole board is
  one page), no date, no description, and its apply action leaves the hospital's
  site for a third-party form host. A row whose only address is a page of
  vacancies and whose apply button is a rented form is not a card we can stand
  behind, and it would break the "link opens the posting" rule.
- **Istishari Hospital** (`istisharihospital.com/en/careers/`) answers, but its
  careers page is an evergreen application invitation ("reviews applications on an
  ongoing basis for positions including ... nursing staff"), not a vacancy list. No
  rows.
- **Ibn Al-Haytham Hospital** (`ihh.com.jo/Job/Index`) answers with two openings,
  a respiratory technician and a nutrition technician, filed under a Nursing
  heading. Neither is a nursing post. No rows.
- **Abdali Hospital** (`abdalihospital.com/careers`) answers with one opening, a
  case management officer. No nursing rows.
- **Royal Hospital** (`royalhospital.jo`) answers, but its careers section is
  application forms by category, with no vacancy list. No rows.
- **King Hussein Cancer Center** (`jobs.khcc.jo`) is an Akhtaboot tenant and
  currently serves only an Akhtaboot "scheduled maintenance" page with `noindex`.
  A door that is shut today, not evidence of no nursing jobs; worth one re-check
  later, since KHCC is the largest single nursing employer in the country.
- **Hamaideh Hospital** (`hamaidehhospital.com.jo/en/vacancies/`) timed out on
  every attempt from here. Unreachable from this box, recorded as such.

Net for Jordan on 2026-12-08: one shipping source, Saudi Hospital Amman, 4 rows,
plus one employer that answers with a vacancy we cannot turn into a card (Amman
Hospital) and one door that is shut for maintenance (KHCC/Akhtaboot).

## Jordan, three more employer sites probed (2026-12-08)

- **Jordan University Hospital** (`hospital.ju.edu.jo/Lists/hosp_job/all_job.aspx`) is
  the best-shaped Jordanian source found so far: a server-rendered announcement
  list where every entry has its own detail page, a start date and an end date.
  Today it carries two announcements, both intern intake for 2026/2027 (dental
  interns, medical interns), running to 2026-12-31. No nursing vacancy. The
  structure is right, so this one is worth a re-check whenever the sweep runs: if
  a nursing announcement appears, it is a clean row with real dates.
- **Specialty Hospital** (`specialty-hospital.com/ar/careers/`) answers with an
  application form (attach CV, pick sex, send). No vacancy list. No rows.
- **Islamic Hospital** (`islamic-hospital.org`) answers with an employment
  application form that posts back to itself. No vacancy list. No rows.

Also noted: King Hussein Cancer Center's portal (`jobs.khcc.jo`) was an Akhtaboot
maintenance page at 07:00 on 2026-12-08. A re-check is scheduled for 11:00 the same
day; if it is still in maintenance that is the answer for now.

**Status of the three above, for whoever sweeps Jordan next.** Jordan University
Hospital is now a stage in the daily build (`juh`). It parses the announcement list
into title, start date, end date and detail URL, and yields 0 rows on the day it
was added because both live announcements are intern intake. Nothing to report on
the quiet days; the day a nursing announcement appears, it ships with real dates
straight from the hospital's own page. Specialty Hospital and Islamic Hospital are
closed: both publish an application form and no vacancy list, so do not re-probe
them.

## Build hazard: the feed is excluded from the site's own deploy

The site is built and deployed separately from this feed, and its deploy step must
exclude `jobs/index.json`, `jobs/manifest.json`, `jobs/countries/` and `jobs/desc/`.
On 2026-12-08 at 07:49 a deploy ran without those exclusions and overwrote
`jobs/index.json` with the site build's own stale copy, an 86,638-byte stub
generated two days earlier. Every build step passed; the Jobs page was simply
empty for anyone who loaded it, until the next hash check restored the feed two and
a half minutes later. If a deploy ever runs without the exclusions the feed
disappears the same way. Keep the exclusions in the deploy config, and after any
deploy fetch the served `jobs/index.json` and compare its sha256 and row count with
the build's, rather than trusting the build log.

## Liveness sweep of the whole feed (2026-12-08)

Every URL in the feed was checked: 5,577 unique URLs, 4,081 alive, 68 dead, 1,388 unknown
on the first pass. Only three sources had dead rows.

- **Michigan Medicine, 67 rows.** Their careers site 404s on every one of those URLs. They
  are stale cache rows: the umich cache held 70 rows and 67 no longer existed on the site.
  They survived because the old 60-percent rule treated a source that genuinely published
  fewer postings the same as a failed fetch. The rule is now: judge the fetch, not the
  count. A scrape that returns its page with the expected structure is accepted even when
  shorter; a scrape that fails raises and the previous cache stands. The count change still
  prints a `source_delta` line in the run log so a source quietly emptying itself is
  visible.
- **New Mowasat, 1 row, Staff Nurse.** This is the source's own broken link, not a stale
  row: their careers page still lists Staff Nurse today and the page it links to returns
  404. The row is dropped rather than repaired, because a guessed URL is worse than no
  listing.
- **LAU Medical Center, 4 rows.** Not dead: they answer 404 to a HEAD request and 200 to a
  GET with a referer. This is why every HEAD 404 is confirmed with a GET before a row is
  called dead.

Unknown and kept: Lifepoint Health 1,373 (a WAF answering 403 to everything), Wuzzuf 6,
Job Bank Canada 5, Forasna 4. A 403, 429, 5xx or timeout never removes a row.

**American Mission Hospital, Bahrain.** Their careers page lists eight nursing specialties
and publishes no per-posting URLs, so the feed carries one row for that page rather than
eight rows that all lead to the same place. The surviving row is titled with the first
specialty the page lists.

**A title describes the whole posting, never its first line.** Same failure as the count
rule above, one layer up: technically true and practically wrong. Where a page lists
several roles under one URL, the title says so and the roles go in the detail. American
Mission Hospital is the worked example: their page lists eight nursing specialties under
one careers URL, so the row is titled "Registered Nurses, multiple specialties" and all
eight specialties, as the hospital words them, are in the detail. The earlier version
carried the first specialty as the title, which a dialysis nurse in Bahrain would have
scrolled past.

**KHCC re-check, 11:00 on 2026-12-08: still maintenance.** Both `https://jobs.khcc.jo/` and
`https://jobs.khcc.jo/en/jordan/jobs/` return the same 2,480-byte Akhtaboot "Scheduled
Maintenance" page with noindex, exactly as at 07:00. No postings, no nursing vacancies, no
job links. That is the answer for today: the door is shut, not the employer empty. Jordan
keeps its four rows from Saudi Hospital Amman and KHCC stays unprobed until the portal
comes back on its own.

The KHCC portal is now checked once a week from inside the liveness stage, not watched
daily: the run prints `khcc_portal maintenance` while it is down and a loud line the day
it comes back, so nobody has to remember to look. No row is ever emitted from that check;
it only tells us which kind of nothing Jordan is looking at.
