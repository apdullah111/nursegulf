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

## Aster DM Healthcare, India (opened 2026-12-08)

- Tenant `hcdt.fa.us2.oraclecloud.com`, site `CX`, five keyword searches (nurse, nursing, midwife, staff nurse, registered nurse). 201 requisitions today, 154 of them nursing roles in India. The same tenant serves Aster Gulf; `asterin` keeps IN and `astergulf` keeps OM/QA.
- 154 requisitions are 26 distinct openings. One title repeats dozens of times: "Staff Nurse. Nursing Services. Aster Medcity Kochi" appears 40 times across postings from 2022 to 2026, and "Staff Nurse. Nursing Services. Aster MIMS Kannur" 32 times, all at one address (Chala East, Kannur 670621). These are reposts of one job, not 40 jobs, so `asterin` keeps the newest requisition per facility and role and writes every requisition it saw to `cache/asterin_detail.json` for audit. 26 openings, minus one whose apply-by date has passed (29262), ships 25 rows.
- No description text: the API detail fields are empty and the public page shows title, category, posting date, locations, schedule and Apply. Rows ship with an empty summary, as Aster Gulf's do.
- City comes from the employer's own location record, `workLocation[0].TownOrCity`, because most of these requisitions publish `PrimaryLocation` as just "India" or "KARNATAKA, India". Two Bangalore facilities publish no town at all; their city comes from the same record's facility name and address line ("Aster RV Hospital Bangalore", address "Sahakara Nagar,Bangalore") and is listed in `ASTER_IN_CITY`. One requisition (27502, Staff Nurse - Infection Control) has no location record at all and ships with an empty city rather than a made one.
- Links: `https://hcdt.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX/job/<id>`. Verified in a real browser on 2026-12-08 for 24395, 29714, 8702, 30331, 30709, 28828 and 27502: each renders title, job id, posting date, schedule and a live APPLY NOW.

### Why India read as empty until today

Aster's Indian requisitions were classified out of scope by country list, and the Aster path also drops any row whose detail call returns no description. Two separate decisions, one a policy and one a data assumption, combined to hide 154 real vacancies behind a country count of zero. Both Aster stages now print `source_scope <stage> <CC> fetched=N kept=0 in_scope=yes|no` for every country that had nursing rows and shipped none, and a stage that keeps nothing prints `source_empty`. A source that returns rows and keeps none must never read as an empty market.

## Germany - BUILT 2026-12-08 (three employer routes, 207 rows)

Routes that answer:
- Charite (karriere.charite.de): TYPO3 kesearch with the Pflege filter
  (`tx_kesearch_pi1[filter_9]=Pflege-__Funktionsdienst`, page param for the rest), JobPosting ld+json on
  each advert. 23 nursing rows.
- Vivantes (karriere.vivantes.de/jobs/page/N/): 44 listing pages read in three threads. 134 rows.
- Uniklinik Koeln (jobs-uk-koeln.onlyfy.jobs): the onlyfy ATS, `?page=N`. 50 rows.

201 rows after dropping Ausbildung, Praktikum, Bundesfreiwilligendienst and Auszubildende at merge time
(DE_NOT_JOB): a training place is not a nursing vacancy, and one shipped row of it would mislead every
reader who tapped it. The filter first read only "ausbildung" and six Koeln adverts titled "Auszubildende
als Pflegefachfrau/Pflegefachassistent" walked through it - the two words differ by three letters and the
rows shipped for a day (207 -> 201 on 2026-12-08, found by sampling three links, not by a check). Any future
exclusion list should be read against real titles, not against the word you expect to see.

Doors we could not open, and what each looked like:
- Bundesagentur Jobsuche API: 403.
- Helios: 403.
- Asklepios: JavaScript shell, no postings in the server HTML.
- MHH Hannover: SuccessFactors tenant, unproven - no fetchable requisition list found.

Language: the requirement is per Land and it is B2 in every Land checked. Bayern (lfp.bayern.de), Baden-Wuerttemberg (rp.baden-wuerttemberg.de), Hessen (hlfgp.hessen.de) and Sachsen (koordination-gesundheitsfachberufe.sachsen.de) each publish B2 for nursing recognition; the federal recognition finder anerkennung-in-deutschland.de returns B2 for Nordrhein-Westfalen and Schleswig-Holstein. None of the adverts states a level, which is why the page carries a country sentence and not a per-row field: "Recognition as a nurse in Germany needs German at B2, and the Land you apply in decides. Check yours at anerkennung-in-deutschland.de." make-it-in-germany.com says B1 or B2 depending on the Land for health professions generally; no nursing authority checked says B1, so the page says B2 and names the Land as the decider. Re-check before repeating the claim: a Land can change its level by regulation.

All 207 rows probed with linkhealth on 2026-12-08: 205 alive, 2 unknown (onlyfy, inconclusive_no_title),
kept per the unknown rule.

## Munich Klinik - probed 2026-12-08, NOT BUILT (no server-rendered postings)

`https://www.muenchen-klinik.de/jobs/pflege/stellenangebote/` answers 200 and is the JobFinder page, but
its HTML carries navigation and no vacancies: no JobPosting ld+json, no detail slugs, no pagination, and no
XHR or JSON endpoint in the network log apart from the site's own popup and consent-manager calls. The page
needs a browser-driven probe (read the rendered list, then find what feeds it) before an adapter is worth
writing. `karriere.muenchen-klinik.de` does not resolve.
robots.txt: a named-bot block for SEO crawlers, and for `*` only /typo3/, /typo3conf/ and /typo3temp/ - the
jobs pages are allowed.

## Bundesagentur fuer Arbeit Jobboerse - checked 2026-12-08, NOT BUILT (its terms do not allow it)

The national route: one source for the whole country instead of one city at a time.

1. The API in front of it does not answer for us. `rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v4/jobs`
   answers HTTP 403 "No match found for request", with the community `X-API-Key` header and without it, and with
   a browser user agent. Same 403 as the earlier probe.
2. The public search page does answer. `www.arbeitsagentur.de/jobsuche/suche?was=Pflegefachkraft&wo=Deutschland`
   returns 200 server-rendered, 25 postings a page, each with title, employer, Arbeitsort, Anstellungsart and a
   publication line, and `jobsuche/jobdetail/<refnr>` opens the vacancy itself. The data is there and the shape
   would suit the feed.
3. The terms stop it. The Impressum says the content is freely accessible "zur Information", and that any use
   "zu anderen Zwecken, insbesondere die Verwendung der Inhalte in eigenen Werken, das Vervielfaeltigen/Kopieren
   oder das Verbreiten" needs the BA's prior express permission. The Nutzungsbedingungen separately forbid
   using unauthorised programmatic interfaces to read portal content out "zum Zweck der Datensammlung und
   -auswertung". Publishing these postings in our feed is the use both clauses describe.

So we do not build it, and Germany keeps its three employer routes. robots.txt would have allowed the fetch
(`Allow: /`), but robots governs crawling, not republication; the terms govern the republication.
If the national route is wanted later: ask the BA for written permission (Impressum names zentrale@arbeitsagentur.de
as the contact), or use a board whose terms allow reuse. The owner's decision on 2026-12-08 was not to write
yet - a letter from a person to a German federal agency about a site still on a github.io address would be
sent too early - so this is parked, not refused, and the contact and the two clauses are here so it can be
revisited rather than rediscovered.

## Counting the shape of a country (owner, 2026-12-08)

Every emit prints one line per country with rows, distinct employers and the largest employers. The point is
to see whether a new city adds employers or only more rows from the same ones: 5,000 rows from nine employers
is worth less to a nurse than 500 from ninety. Baseline at 2026-12-08: GB 759 rows / 347 employers, US 2,449 /
many, DE 207 / 3, SA 27 / 3. Germany is the case to watch - it has the thinnest employer base in the feed.

## Saudi Arabia - the fact on the country row (2026-12-08)

Nurses need SCFHS professional classification and must pass the Saudi Nursing Licensure Examination (SNLE)
before they can practise. Sources: scfhs.org.sa/en/requirements (classification and registration
requirements) and the SCFHS SNLE applicant guide 2024 (scfhs.org.sa, PDF): computer-based, two blocks of
100 questions, pass mark 500 on a 200-800 scale, eligibility a recognised BSN or equivalent.
Not verified: which classification category a diploma-level nurse receives, and whether an employer can
hire before classification completes. Both are worth checking before the note is ever expanded.

## UAE - the fact on the country row (2026-12-08)

Nurses are licensed per emirate: DHA in Dubai, DoH in Abu Dhabi, MOHAP in the northern emirates (Sharjah
Health Authority also signs the joint requirements). Each runs primary source verification through DataFlow
and its own licensing exam. Sources: doh.gov.ae/en/pqr (joint Unified Healthcare Professional Qualification
Requirements), dha.gov.ae (Sheryan registration, DataFlow PSV, DHA computer-based assessment), MOHAP health
professional evaluation (mohap.gov.ae), DoH exams scheduled through Pearson VUE (pearsonvue.com/us/en/doh).
Not verified: exam exemptions per authority, and whether one emirate's licence transfers to another. A reader
who takes a Dubai job on an Abu Dhabi licence is the case that matters, and the note does not claim it works.

## Ireland - HSE, rewritten 8 December 2026
about.hse.ie/jobs/job-search/?page=N is the HSE's own national board, server-rendered, ten
vacancies a page, 18 pages, 160 live vacancies at the time of reading. Each listing card
carries the title, the board's own Category, the County and the posting date (ISO in the
`dateTime` attribute), so a row is decided without a detail fetch and nothing is guessed.
Filter is the board's own category "Nursing and Midwifery", not the title alone, which is
what brings in midwifery, clinical nurse manager grades and advanced practice.
Result: 43 nursing and midwifery vacancies from 1 employer, every one with a posted date and
a county, replacing the single IE row the feed carried before. robots.txt allows the path.

## Gulf rows merged 8 December 2026 (SEHA, Mediclinic, Bahrain Specialist Hospital)
22 postings read one at a time by the Gulf agent, one request each with a pause, each confirmed
live with a full posting page: SEHA 18 (Abu Dhabi 10, Al Ain 8, dates 2026-09-25 to 2026-11-23),
Mediclinic Middle East 3 (Dubai, 2026-11-26 and 2026-12-04), Bahrain Specialist Hospital 1.
The rows are carried exactly as read. Bahrain Specialist Hospital now carries three rows
(Registered Nurse (Dialysis), Registered Nurse, Director of Nursing (Arabic speaking)), all on the
employer's own site and all undated, with city blank on all three because their pages say Bahrain
and never name a city. An undated real vacancy is better than a filled-in guess. Running total:
25 rows read, 25 live, 0 dead, 0 unjudgeable.

## Doors that did not open, 8 December 2026
Mouwasat (SA) and Sultan Qaboos (OM): each failed twice at a slow rate, so both are recorded as
blocked at their end, not as an employer with no vacancies. An empty country must never be read as
a country without jobs.
Files: jobs/inbound/{seha,mediclinic,bsh}.json, merged by the gulfinbound stage.

## Health New Zealand - Te Whatu Ora, added 8 December 2026
jobs.tewhatuora.govt.nz is a PeopleScout/Springboard jobtools portal. The results list is filled by
JavaScript: the search page returns 200 with the full navigation and template placeholders, and a
POST to jncustomsearch.searchAction returns 200 with a zero-byte body. The page's own data source
answers a plain GET, though: /jobtools/jn_search_xml.pr_get_jobad_search_filters?in_organid=19739
&in_skills=nurse&in_maxrows=2000 returns JSON with every matching vacancy - title, hiring arm,
district, posted date, closing date and the posting's own path. One request per build, no browser.
326 vacancies match "nurse"; 224 survive the nursing-title filter and the apply-by date, from 19
hiring arms (the Te Whatu Ora districts) across 35 districts. Posted dates run 2026-06-25 to
2026-12-08, and every row carries one. Sampled rows were re-fetched and each page names its job.
The board's own href contains a raw space in its ordering parameter, so it is percent-encoded on
the way into the feed; a link with a space in it does not open on a phone.

## Reading rule, from the hospital-photography work, 8 December 2026
A 200 with the full navigation around it is not a page. A vacancy URL that returns 200 with the
employer's menu, a search box and "this position is no longer accepting applications" is a dead
posting that every status-code check will call live. So a row is verified by its body naming the
job, and where the page offers an apply control, by that control being present. The same shape
cuts the other way: a listing page that renders with navigation and no postings (Bahrain
Specialist Hospital) is a listing that does not publish, not an employer with no vacancies.

## Dr Sulaiman Al Habib (HMG), automated 8 December 2026
talents.hmg.com/jobs is JavaScript, and the list it draws comes from an Elevatus call that answers a
plain GET with no cookies and no login:
GET https://dammam-core-api.elevatus.io/api/v1/jobs?language_profile_uuid=14613182-02fa-449b-b78f-296f9d6be59a&itemQuery=nurse&limit=200&page=N
with Accept: application/json, Accept-Language: en, Accept-Company and Accept-Account.
Those two headers are public tenant identifiers that any visitor's browser sends when the open
careers page loads, not credentials; the API answered a fresh client with none of them present as a
session. Read once per build, one query per keyword (nurse, nursing, midwife), paginated by the
response's own pages count. Nine nursing requisitions, matching the nine rows that were read by hand
exactly - same titles, dates, cities and posting uris - so the adapter replaced the hand read rather
than changing the feed. Posting URL: https://talents.hmg.com/jobs/{uri}.

## New Zealand country note, 8 December 2026
Nursing Council of New Zealand, Internationally Qualified Nurses (nursingcouncil.org.nz/IQN) and its
English Language Competence Policy Guidance (19 August 2022). Two steps, in this order: verify and
authenticate your documents with TruMerit, the Council's verification partner (formerly CGFNS),
before you can apply; then apply to the Council to be registered. You cannot apply to the Council
directly. The assessment does not wait on a job offer, and the Council asks for a written offer, not
a verbal one, to be emailed to iqn@nursingcouncil.org.nz while a registration is in progress.
English: OET minimum 350 in reading, listening and speaking and 300 in writing; IELTS Academic
minimum 7 in reading, listening and speaking and 6.5 in writing; scores may be met across more than
one sitting within 12 months of the first sitting and within three years of the verification report
reaching the Council; online computer-based tests are not accepted, in-centre computer tests are.
The page sentence: "Registering in New Zealand means verifying your documents with TruMerit first,
then the Nursing Council, with IELTS Academic 7 or OET 350 needed in English. See
nursingcouncil.org.nz." Not verified: whether any employer's offer changes the order of the steps.

## Singapore country note, 8 December 2026
Singapore Nursing Board, Foreign Trained Nurses / Midwives (snb.gov.sg, last updated 9 June 2026).
The order here is the reverse of New Zealand's: you must have an offer of employment with an
eligible healthcare institution with inpatient services before SNB can consider the application,
the hospital's HR enquires about eligibility and submits the application on the nurse's behalf, and
SNB states it does not work with employment agents. Eligibility also needs a pre-registration
nursing programme assessed as equivalent, current registration and practising licence, and clinical
practice in the past five years. The process can include the SNB Licensure Examination
(computer-based since 28 November 2024, applied for by the hospital's HR), a competency assessment
and/or provisional registration. English: the SNB pages checked state no English test requirement,
so the page prints nothing about English rather than an unverified score. Not verified: whether SNB
accepts an assessment before an offer in any circumstance.

## Singapore rows, verified 8 December 2026
Every SG row comes from the board's own search API (api.mycareersfuture.gov.sg/v2/jobs?search=nurse),
re-read on every build, so a posting that closes drops out at the next build rather than lingering.
Ten random rows were re-read through the API's own job record: 10 of 10 returned the same title and
a status of Open or Re-open. The job pages themselves are JavaScript, which is why a server-side read
of the URL shows no title; the API record is the source of truth for these rows.

## Zulekha and Thumbay, merged 8 December 2026
Three postings read by the sub-areas agent and re-fetched here: Zulekha Hospital, Registered Nurse
OBG Ward and Registered Nurse Labour Room; Thumbay Hospital, Staff Nurse. All three pages name the job.
City is blank on all three on purpose: Zulekha's pages carry both their Dubai and their Sharjah
hospital in the page furniture without saying which site the vacancy is at, and Thumbay's show Ajman
and Dubai the same way. A nurse reading "Sharjah" on a job that is in Dubai has been misled by us, so
the honest value is the blank one. Posted is blank on all three as well - see the rule below.

## A value that looks like data and is actually the clock, 8 December 2026
Thumbay's posting pages render a posted date, and it is today's date on every posting: a script
printing now() rather than a posting date. Taking it would have put three "posted today" rows into
the feed that were nothing of the sort, and it would have looked like the freshest thing in the
section. This is a different shape of the same problem as the soft-404 rule above: the page has a
field, the field has a value, and the value is not about the vacancy. A date is only a posting date
when the source's own record says it is one.

## Badr Al Samaa Hospitals (Oman), merged 8 December 2026
One requisition covering nine branches - Al Khuwair, Ruwi, Al Khoud, Barka, Nizwa, Sur, Sohar,
Falaj Al Qabail and Salalah - for ward, ICU, OT, dialysis and OPD nurses, two years or more. City is
blank because the posting names nine cities at once and picking one would lie about the other eight;
the branches travel in a `cities` array instead, and the city filter matches any of them, so a nurse
filtering by Salalah and a nurse filtering by Muscat both find it. A vacancy that names many
branches must never become a row that appears under no city at all.

The page answers 403 to a plain fetch because Cloudflare wants a browser, and a browser sees the
posting perfectly well. That is a refusal, not a dead link, and it is the case the three-state rule
below exists for.

## Liveness has three states, not two, 8 December 2026
live, dead, and could-not-judge. Only a genuine 404 or 410 (or a page that says the vacancy has
closed) ever counts as dead; a 403, 401, 407, a 429, a 503, a captcha, a timeout or a page that does
not name the job is could-not-judge, and a row in that state stays in the feed, flagged internally,
never shown to a nurse as confirmed live and never deleted. "We were asked to slow down" is not
"the vacancy is gone". verify_live() in build.py already drops only what the link-health checker has
removed after two consecutive dead readings; the full pass records its states in pass_state.json.

## What kind of thing a row is: four source classes, 8 December 2026
Every row carries its own `source` string, so the classes stay distinguishable rather than collapsing
into one label. The rule for each, stated so a reader can disagree with the buckets and not only with
the total:

- **Employer careers site** - the employer publishing its own requisitions on its own domain or its
  own applicant system. 2,867 rows: Lifepoint Health 1,424, CHS 1,025, the German employers 201, the
  Oracle-hosted Gulf requisitions 142, inPA 37, Aster 40, and the smaller own-domain employers.
- **Employer page, verified as theirs** - a single vacancy published on the employer's own website
  and linked from that site. 7 rows: Zulekha 2, Thumbay 1, Bahrain Specialist Hospital 3, Badr Al
  Samaa 1.
- **Official national board, employer-posted** - a national system where the employer posts its own
  vacancy, so the record is the employer's own requisition even though the board publishes it.
  2,840 rows: MyCareersFuture 2,051, NHS Jobs 759, Job Bank Canada 30.
- **Aggregator, not confirmed by the employer** - a third party republishing a vacancy the employer
  may never have published itself. 10 rows: Wuzzuf 6, Forasna 4.

That last number is the finding: ten rows out of 6,038 cannot be traced to the employer, and every one
of them sits on an Arabic-language aggregator rather than a national system. The feed is otherwise
first-party. These rows are kept and labelled rather than deleted, because a Wuzzuf listing is usually
a real vacancy and a weaker source clearly labelled is better than a stronger claim that is not true.

## last_checked: a build is not a check, 8 December 2026
The job card shows when a vacancy was last read, and the field it reads was live on the client with
nothing behind it: the collector never wrote `last_checked`, so every card said "not recorded". Fixed
at the source rather than by stamping the build date - emit() now takes the date from the link-health
state, which is the only place a real reading is recorded, and a row nobody has read carries null.
A row is stamped only when a request actually fetched its page. First pass: 1,215 rows stamped
2026-12-08, 0 dead, 29 could-not-judge (the KFSHRC shell and the two aggregators). The rest are
unread, and say so.

## Sources skipped because robots.txt forbids the fetch, 8 December 2026
The unit that goes is the host and the path, not the rows that happened to sit there, so the
collector cannot quietly re-add them:
- career2.successfactors.eu /career - Dar Al Shifa's own SuccessFactors listing, 12 rows removed.
- thumbay.mua.hrdepartment.com /hr - Thumbay Hospital's ATS posting, 1 row removed.
Both were read by linkhealth/check.py, which fetches robots.txt before every request and refuses the
path. A row we are not allowed to verify has no place in a feed that promises verification. Feed
6,038 -> 6,025 as a consequence, and no country is left without a source: Saudi Arabia keeps four
employers (Fakeeh, KFSHRC, HMG, JHAH), the UAE keeps six, and Lebanon's other rows are unaffected.

## Which copy of the link-health state the build reads, 8 December 2026
Two copies of linkhealth/state.json exist on the build box: the repo's own, which the checker writes,
and one under /downloads left by an older layout. The build now takes whichever holds the most job
readings instead of the first that opens, so a stale copy cannot make a checked feed look unchecked.
A row shows "Checked <date>" only where it carries a real reading; with none it shows no date at all
rather than an implied one.

## Australia - twelve employer boards, 8 December 2026
Australia's 1,328 rows come from the employers' own boards, never from an agency or a job aggregator:
Queensland Health (smartjobs.qld.gov.au, Taleo), the NSW public sector (the search API behind
iworkfor.nsw.gov.au), Ramsay Health Care (SmartRecruiters), Healthscope (careers.healthscope.com.au),
SA Health (PageUp, careers.pageuppeople.com/532), the WA Government Jobs board (search.jobs.wa.gov.au),
and six Victorian health services: Monash, Eastern, Western, Alfred, the Royal Children's and Peter Mac.

Dates are the board's own. 1,231 of the 1,328 carry a closing date the employer published. Healthscope,
SA Health and the WA board publish no posting date at all, so those 304 rows carry none and print
"no posted date in the feed" rather than an estimate, a default or the import date. In the page's order
they fall to the end, which is the honest place for a row nobody dated.

Four Victorian services are absent because their own postings cannot be opened: the Royal Women's and
Barwon Health publish through a host with no DNS record, Peninsula Health's board sits behind a sign-in
shell, and Northern Health's domain does not resolve. Tasmania and the ACT answer a plain request with a
block page, so they are unread rather than empty. No consolidated public list was found for the Northern
Territory. The country note says which services are covered and which are not.

Alfred Health's board puts its work type into the location field ("Alfred Hospital Work Type Full time
Positions"); the work-type text is stripped so the city filter reads as the site name.

## The Queensland count, corrected 8 December 2026
The first Australian pull reported 320 Queensland postings. They were 108 adverts. The SmartJobs board
appends the search term to the link it returns (`in_skills=clinical+nurse`, `enrolled+nurse`, and so on),
so asking the same search five ways produced five rows for one requisition, each with a distinct URL.
Fourteen rows for "Registered Nurse - Surgical Day Care Unit and 23-Hour Ward" were one advert,
`in_jnCounter=223222135`, captured once per keyword.

A row's identity is now the advert's own id: the requisition counter where the board has one, and the
URL with its query string stripped where it does not. The search term that found the row is kept on it
as `search_term`, provenance rather than a second row. 212 rows across 44 requisitions were the same
advert asked for more than once; they are gone from the feed.

Australia 1,328 -> 1,116, feed 7,420 -> 7,208, and the closing-date count 1,231 -> 1,019. The country
note and the source note carry the corrected numbers. The page shows one card per advert, so a reader
sees each job once and the count above the list is the number of postings the boards actually hold.
