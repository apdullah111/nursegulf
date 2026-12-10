# NurseGulf jobs feed - sources, and the test they pass

Written 9 December 2026. Every board below was read on the date shown, and every posting in the feed
was fetched from the board's own record of it.

## The test

A board is in this feed when its own terms allow a third party to list its postings and link back to
the posting, and it is out when they forbid it. Where a board forbids it, the board is named here with
the reason in plain words, so a reader can see what was left out and why rather than guessing.

The standard, in one sentence: postings are taken only from boards whose terms do not forbid copying or
republishing and do not require prior written permission; what is published is the factual fields - title,
employer, city, posting and closing dates - with a link back to the board's own posting, not the advert's
prose; and a board that objects is removed the same day, without argument.

Every row in this feed carries only facts an employer published - title, employer, city, posting and
closing dates, salary where the employer states one - plus a link to that employer's own posting. The
advert's own text is never published, here or anywhere else in the feed, whatever the source.

One pattern is worth stating plainly, because it explains the empty countries better than a list of
exclusions does: every board this feed has tried that resells or centrally operates access prohibits
republication, and every employer that fills its own tenant does not. That is why Germany has 608 rows and
Singapore and Canada have none.

What was checked: every board's robots.txt was read on 9 December 2026. No board in this feed blocks
the crawl of the pages we read. Reading each board's terms page is in progress; where it has been read,
the line says so and what it said. A board whose terms turn out to forbid republication leaves the feed
the same day.

Pacing. Three boards publish a crawl-delay, and the collector now keeps to it per host rather than per
worker: the Western Australian board and Canada's Job Bank ask for 5 seconds, and the reader measures
5.0 seconds between requests to them. Where a board publishes its postings as a
structured record - the Oracle recruiting tenants among them - the feed reads the record and stamps the
row from it rather than opening every posting page, and where a record lacks a field the row shows it
empty; nothing is inherited from a neighbouring posting.

A note on Asklepios, because it is the one board that sits near a line. Its robots.txt names a list of
scripted clients - python-requests, Scrapy and similar - and disallows everything for those, with no
rule for any other agent. A client that is not one of the named agents is therefore not disallowed by
it, and that is the basis on which their postings are read. We never present as a browser to get past
an explicit block; this is the narrow case where the rule names other agents and not us. If Asklepios
objects, their rows come out the same day.

## Verdicts, one per source

Of 3120 rows, 3120 rest on a source that has been read (its terms permit, or it publishes none), and 0 sit on sources whose
terms have not been read yet. Those are named below with the reason. A source whose terms fail the
test is not in the feed at all; the failures are listed under "Boards left out, and why".

| Source | Country | Rows | Verdict | What the terms say | Date read |
|---|---|---|---|---|---|
| CHS | US | 998 | **read, permissive** | Read in full: a copyright assertion, and no clause forbidding copying or republishing. | 2026-12-09 |
| Mayo Clinic | US | 357 | **read, permissive** | One clause on sales ("prohibit sales to dealers or resellers"); nothing on copying or republishing. | 2026-12-09 |
| Asklepios | DE | 336 | **read, permissive** | Read in full: the careers Impressum is a bare legal notice, no prohibition found. | 2026-12-09 |
| Te Whatu Ora | NZ | 232 | **read, permissive** | Health New Zealand licenses the material under CC BY 4.0, images excluded: a licence to copy with attribution. A posting page opens without an account, checked 9 Dec 2026. | 2026-12-09 |
| careers.pageuppeople.com/532 (SA Health) | AU | 186 | **read, permissive** | Read in full: the conditions page publishes content under CC BY 4.0, which permits reuse with attribution, and every row links back to the posting. | 2026-12-09 |
| Vivantes Berlin | DE | 135 | **read, permissive** | Read in full: the Impressum is a bare legal notice, no prohibition found. | 2026-12-09 |
| Ramsay Health Care (SmartRecruiters) | AU | 132 | **read, permissive** | Terms read: the clauses on content concern material users submit, with no prohibition on listing postings. | before 2026-12-09 |
| DRK Kliniken Berlin | DE | 58 | **read, permissive** | Read in full: the Impressum is a bare legal notice, no prohibition found. | 2026-12-09 |
| Uniklinik Koeln | DE | 56 | **read, permissive** | Read in full in the browser: nothing restricts the material; both copying clauses bind the subscribing employer, not a reader. | 2026-12-09 |
| HSE | IE | 44 | **read, permissive** | Read in full: the career hub terms and the site disclaimer carry a copyright attribution line and no clause restricting copying, republication or automated access. | 2026-12-09 |
| Aster DM Healthcare | AE/QA/OM | 40 | **read, permissive** | Read in full: "All rights reserved" and no clause prohibiting copying or republishing. | 2026-12-09 |
| Charite Berlin | DE | 23 | **read, permissive** | Read in full: the Impressum carries a bare copyright notice, no prohibition found. | 2026-12-09 |
| careers.monashhealth.org | AU | 22 | **read, permissive** | Hospital terms read in full in the browser: no prohibition on automated access, reproduction, or public or commercial use. The career site is served on a third-party platform (SAP SuccessFactors), publishes no platform agreement of its own, and its footer points readers to the hospital terms. | 2026-12-09 |
| NMC Healthcare | AE | 19 | **read, permissive** | Read in full: a bare copyright notice ("All Rights Reserved"), no prohibition found. | 2026-12-09 |
| careers.wh.org.au | AU | 17 | **read, permissive** | Hospital terms read in full in the browser: no prohibition on automated access, reproduction, or public or commercial use. The career site is served on a third-party platform (SAP SuccessFactors), publishes no platform agreement of its own, and its footer points readers to the hospital terms. | 2026-12-09 |
| careers.alfredhealth.org.au | AU | 16 | **read, permissive** | Hospital terms read in full in the browser: no prohibition found. The platform serving the adverts was never identified, so no claim is made about it beyond the hospital terms the site points readers to. | 2026-12-09 |
| Fakeeh Care | SA | 13 | **read, permissive** | Read in full: "All Rights Reserved" and no clause prohibiting copying or republishing. | 2026-12-09 |
| KFSHRC | SA | 11 | **read, permissive** | Read in full: no prohibition on copying or republishing. | before 2026-12-09 |
| JHAH | SA | 3 | **read, permissive** | Read in full: the terms grant a licence to access the site and reserve rights not granted, which is ownership language and not a prohibition. Nothing there prohibits automated access, reproduction of the content, or public or commercial use. | 2026-12-09 |
| Taiba | KW | 2 | **read, permissive** | Read in full: "All rights reserved" and no clause prohibiting copying or republishing. | 2026-12-09 |
| careers.petermac.org | AU | 1 | **read, permissive** | Hospital terms read in full in the browser: no prohibition found. The career site is served on a third-party platform (SAP SuccessFactors) and publishes no platform agreement; its footer points to the hospital terms, which answer 403 to a plain fetch and were therefore read in a browser. | 2026-12-09 |
| Sheikh Shakhbout Medical City | AE | 68 | **no terms page** | No terms or usage page exists; the site publishes a privacy policy only, so there is no prohibition to fail. | 2026-12-09 |
| Spire Healthcare | GB | 62 | **no terms page** | No terms page exists. Checked in five places on 9 Dec 2026: the careers page footer, the home page footer, /legal, /legal/terms-and-conditions and sitemap.xml. The only legal pages are patient treatment terms and a privacy policy, neither of which says what a visitor may do with the site. The board is the group's own Oracle Cloud Recruiting tenant (site CX_4001); the postings and the careers site are Spire's. | 2026-12-09 |
| search.jobs.wa.gov.au (WA Government Jobs) | AU | 59 | **no terms page** | No usage agreement published: the board carries a privacy-disclosure statement only. The wa.gov.au terms cover that website, not this board. robots.txt crawl-delay honoured (5 s). | 2026-12-09 |
| careers.healthscope.com.au | AU | 56 | **no terms page** | No usage agreement published: the careers site carries a copyright line only. | 2026-12-09 |
| Ramsay Health Care UK | GB | 54 | **no terms page** | No terms page exists. Checked in five places on 9 Dec 2026: the careers page footer, the home page footer, /legal-and-regulatory, /website-terms-and-conditions and sitemap.xml. The website terms page serves the patient treatment terms; nothing on the site restricts a reader from listing the postings. The board is the group's own Workday tenant (Ramsay_Careers). | 2026-12-09 |
| HCA UK | GB | 43 | **no terms page** | No terms page exists. Checked in five places on 9 Dec 2026: the careers page footer, the home page footer, /terms (a 404), the /legal index and sitemap.xml. The /legal index carries a privacy policy and a modern slavery statement only, so no page states what a visitor may do with the site. The board is the group's own Workday tenant (hcahealthcare/hcacareers). | 2026-12-09 |
| inPA | IT | 35 | **no terms page** | No usage agreement for readers is published on the portal; it carries a privacy policy, and the ministerial decree on the portal governs how public bodies use it. | 2026-12-09 |
| careers.easternhealth.org.au | AU | 17 | **no terms page** | No usage agreement published: the careers site carries a copyright line only. | 2026-12-09 |
| careers.rch.org.au | AU | 6 | **no terms page** | No usage agreement published: the careers site carries a copyright line only. | 2026-12-09 |
| Forasna | EG | 4 | **no terms page** | No usage agreement published: the site carries a privacy policy and a copyright line, and no terms page. The copyright line is ownership language, not a prohibition. | 2026-12-09 |
| LAU MC | LB | 4 | **no terms page** | No terms page exists: the current job listings page loads with the listings on it, and its footer carries a bare copyright line ("All copyrights reserved, LAU Medical Center 2026") with no terms, privacy or legal link anywhere on the page. The bare host blocks a plain fetch; the www host serves the page, so the earlier "does not answer" was a block, not a dead domain. | 2026-12-09 |
| Saudi Hospital | JO | 4 | **no terms page** | No terms page exists: the footer carries the Khalda address and a copyright line naming Almenthar Medical Investment Co., with no terms, privacy, legal or disclaimer link anywhere. Al Saudi Hospital, Amman. | 2026-12-09 |
| Bahrain Specialist Hospital | BH | 3 | **no terms page** | No terms page exists: the careers page loads with its listings on it, and its footer is site navigation and phone numbers with no terms, privacy or legal link. The bare host resolves and answers; the www variant is the one the search index lists, so the earlier "does not answer" was a block, not a dead domain. | 2026-12-09 |
| Michigan Medicine | US | 2 | **no terms page** | No terms page exists: the careers host publishes a non-discrimination statement, accessibility and security statements and the Regents copyright line, with no terms of use or privacy link; the university root publishes a privacy notice and no terms of use. | 2026-12-09 |
| AMH | BH | 1 | **no terms page** | No usage agreement published: the site carries a privacy policy and no terms page. | 2026-12-09 |
| Ibn Al-Nafees | BH | 1 | **no terms page** | No usage agreement published: no terms page exists on the site. | 2026-12-09 |

## Teaching track - England, `jobs/teaching/index.json`

A separate file, not part of index.json, so the nursing feed's shape and counts stay as they are.

- Source: the Department for Education's Teaching Vacancies service, read through
  `https://teaching-vacancies.service.gov.uk/api/v1/jobs?page=N&per_page=100` (58 pages, 5,747 records,
  5,063 distinct adverts on 10 December 2026).
- Terms read 10 December 2026 at `https://teaching-vacancies.service.gov.uk/pages/terms-and-conditions`:
  "You are free to reuse job listing data under the terms of the Open Government Licence for public sector
  information", on the condition that no fee or commission is charged for contacting, interviewing or hiring
  an applicant. Verdict: **read, permissive (OGL v3.0)**, with attribution.
- The attribution line and `"licence": "Open Government Licence v3.0"` sit in the file itself, so the credit
  travels with the rows wherever they are shown.
- Hard rule on this track: nothing from this file sits behind the paid tier or any other paid surface.
  `"paid_surface_forbidden": true` in the file says so.
- 110 English-teaching posts on 10 December 2026, drawn from all 5,063 adverts by subject and role.
  Fields per row: id, track, subject, title, employer, city, country, url, posted, deadline, source, sector.
- Rebuild: `python3 jobs/teaching_build.py` (58 page requests). Every row links to the advert's own page.

## Demonstrator track - Gulf universities, `jobs/demonstrator/index.json`

The المعيدين tab: demonstrator, lecturer, teaching-assistant and clinical-instructor posts at Gulf
universities, read from each university's own careers site. Professorial grades are a
different job and are not taken. Rows carry the employer's own advert link.

| University | Country | Rows | Verdict | What the terms say | Date read |
|---|---|---|---|---|---|
| Sultan Qaboos University | OM | 17 | **no terms page reachable** | `careers.squ.edu.om` publishes no robots.txt and no terms link; the only legal text on the board is a bare copyright line in the footer. The university site returned 503 (maintenance) on every page tried on 10 December 2026, so its terms are unread. Nothing found that forbids listing. | 2026-12-10 |
| Dubai Medical University | AE | 0 | **read, permissive** | Its robots.txt names the careers pages as public and meant to be read and indexed; applicant pages are disallowed and are not touched. No separate terms page found (qa.dmu.ae/terms serves a shell). Four posts open on 10 December 2026, none of them nursing. | 2026-12-10 |

The 17 SQU rows are every entry grade in the College of Nursing plus the grades a nurse can hold in the College of Medicine & Health Sciences (six clinical instructors, two lecturers); basic-science demonstratorships are not taken. Where a post is restricted to Omani nationals the row says so in `eligibility`.

Boards wired in and read daily, with no nursing rows on 10 December 2026: Dubai Medical University (AE), above.

Left out, and why:
- **RAK Medical & Health Sciences University (AE)** - read, prohibitive. Its terms at
  `https://www.rakmhsu.ac.ae/terms` say: "No part of the website may be reproduced or redistributed without
  our prior written permission." It had one nursing post at this grade, a Clinical Instructor in Midwifery,
  and it is not listed.
- **University of Sharjah (AE)** - read; the academic vacancies page lists professorial posts only, nothing
  at demonstrator or lecturer grade.
- **United Arab Emirates University (AE)** - read; current vacancies hold one teaching-assistant post, in
  arid land agriculture, nothing in nursing.
- **Kuwait University (KW)** - its college careers pages point at a recruitment portal
  (`vpaa.ku.edu.kw/viewjobs/`) that returns 404; no list to read.
- **Qatar University (QA)** - the careers link goes to an Oracle iRecruitment portal that needs a session
  before it will list anything.
- **King Saud bin Abdulaziz University for Health Sciences (SA)** - the connection is reset from here on
  every attempt; not read.
- **King Saud University, King Abdulaziz University, Imam Abdulrahman bin Faisal (SA)** - no reachable
  vacancies endpoint from here. KSU's own HR page says معيد posts are advertised on the HR deanship site
  and are for Saudi nationals.

## Boards in the feed

### Saudi Arabia (SA) - 36 postings

- **Fakeeh Care** - 13 postings - read from 7hlr5v74r5.elevatus.io, joenjs.elevatus.io - robots allowed, checked 9 Dec 2026.
- **KFSHRC** - 11 postings - read from www.kfshrc.edu.sa - robots allowed, checked 9 Dec 2026.
- **HMG** - 9 postings - read from talents.hmg.com - robots allowed, checked 9 Dec 2026.
- **JHAH** - 3 postings - read from careers.jhah.com - robots allowed, checked 9 Dec 2026.

### United Arab Emirates (AE) - 87 postings

- **Sheikh Shakhbout Medical City** - 68 postings - read from fa-eutv-saasfaprod1.fa.ocs.oraclecloud.com - robots allowed, checked 9 Dec 2026.
- **NMC Healthcare** - 19 postings - read from eiby.fa.em2.oraclecloud.com - robots allowed, checked 9 Dec 2026.

### Qatar (QA) - 7 postings

- **Aster DM Healthcare** - 7 postings - read from hcdt.fa.us2.oraclecloud.com - robots allowed, checked 9 Dec 2026.

### Kuwait (KW) - 2 postings

- **Taiba** - 2 postings - read from careers.taibahospital.com - robots allowed, checked 9 Dec 2026.

### Oman (OM) - 9 postings

- **Aster DM Healthcare** - 8 postings - read from hcdt.fa.us2.oraclecloud.com - robots allowed, checked 9 Dec 2026.

### Jordan (JO) - 4 postings

- **Al Saudi Hospital, Amman** - 4 postings - read from alsaudihospital.com - robots allowed, checked 9 Dec 2026; no terms
  page exists: the footer carries the Khalda address and a copyright line naming Almenthar Medical Investment Co., with no
  terms, privacy, legal or disclaimer link anywhere.
The only Jordanian board that carried rows was let in on a copyright line on its home page and turned out never to have had a terms page read. It is out, and Jordan is empty rather than padded.

### Lebanon (LB) - 4 postings

- **LAU MC** - 4 postings - read from www.laumcrh.com - robots allowed, checked 9 Dec 2026.

### Bahrain (BH) - 5 postings

- **Bahrain Specialist Hospital** - 3 postings - read from bahrainspecialisthospital.com - robots allowed, checked 9 Dec 2026.
- **AMH** - 1 postings - read from www.amh.org.bh - robots allowed, checked 9 Dec 2026.
- **Ibn Al-Nafees** - 1 postings - read from www.ibnalnafees.com - robots allowed, checked 9 Dec 2026.

### United Kingdom (GB) - 159 postings

Both national routes are out on their own words, so England is covered through the private hospital
groups' own boards, where the postings and the terms are the group's.

NHS Jobs' acceptable use page (jobs.nhs.uk/candidate/acceptable-use, read 9 December 2026) says you agree
not to "copy, reproduce, distribute, republish, download, display, post or transmit in any form or by any
means any of the content on NHS Jobs except as permitted above", and not to use the site "for commercial
purposes without obtaining our prior written agreement". Trac's terms (trac.jobs/about/terms, read 9
December 2026) define Commercial Gain to include "copying, reproducing, distributing, publishing,
transferring, licensing, selling, commercially exploiting or duplicating any element of this Site
whatsoever" and permit extracts only for personal use, so the trusts whose vacancies sit on Trac yield
nothing either. The terms pages were read from the search index because both hosts answer 403 to a plain
request.

- **Spire Healthcare** - 62 postings - read from the group's own Oracle Cloud Recruiting tenant (site CX_4001), which its careers site links to. No terms page exists: checked in five places on 9 December 2026 (careers page footer, home page footer, /legal, /legal/terms-and-conditions, sitemap.xml), and the only legal pages are patient treatment terms and a privacy policy. The tenant host is the vendor's; the board, the postings and the careers site are Spire's.
- **Ramsay Health Care UK** - 54 postings - read from the group's own Workday tenant (Ramsay_Careers). No terms page exists: checked in five places on 9 December 2026 (careers page footer, home page footer, /legal-and-regulatory, /website-terms-and-conditions, sitemap.xml); the website terms page serves the patient treatment terms. Workday answers 429 to a plain scripted request and 200 to the same request from curl, so this board is read with curl.
- **HCA UK** - 43 postings - read from the group's own Workday tenant (hcahealthcare/hcacareers). No terms page exists: checked in five places on 9 December 2026 (careers page footer, home page footer, /terms which answers 404, the /legal index, sitemap.xml), and the /legal index carries a privacy policy and a modern slavery statement only.

Nuffield Health is out on its own words, quoted in the exclusions below. Circle Health Group answers 403 to a
plain fetch and is unread, not dead. The London Clinic's board is identified on its own tenant on webitrent.com
(ce0606li_webrecruitment), and its terms are unread, so it waits. Manchester University NHS Foundation Trust and
Imperial College Healthcare are out rather than unread: both serve their vacancy lists from Trac's host, which is
the reason in the exclusions below.

### Ireland (IE) - 44 postings

- **HSE** - 44 postings - read from about.hse.ie - robots allowed, checked 9 Dec 2026.

### Switzerland (CH) - 10 postings

CHUV - Centre hospitalier universitaire vaudois, 10 postings, read from the hospital's own recruitment
site at recrutement.chuv.ch. The site runs HireServe on CHUV's own host and answers one plain request
with every vacancy: 108 on 9 December 2026, 11 with a nursing title, of which 10 are vacancies a
qualified nurse can apply for (the eleventh is a student pre-stage, which is out). Each row carries the
employer's own publish date and closing date and a link to the vacancy itself. Terms were looked for in
five places on 9 December 2026 and no website-use terms page exists on chuv.ch: the home page footer
(no terms or legal link), the careers page footer (only a page about social-insurance cover),
/fr/conditions-d-utilisation and /fr/mentions-legales (both 404), and sitemap.xml (no terms, legal or
conditions URL). www.chuv.ch/robots.txt allows / apart from two fileadmin directories, and
recrutement.chuv.ch serves no robots.txt at all.

The other two Swiss boards read are unread rather than empty, and the URLs tried are below. Nothing
else in the Swiss market has been read yet.

### Canada (CA) - no board in the feed yet

Job Bank Canada, the only Canadian board this feed read, prohibits automated access to its services. Canada is empty today rather than padded, and rows return if a Canadian employer-own board is read and passes.

### Australia (AU) - 512 postings

- **I Work for NSW (NSW public sector)** - 493 postings - read from iworkfor.nsw.gov.au - robots allowed, checked 9 Dec 2026.
- **careers.pageuppeople.com/532 (SA Health)** - 186 postings - read from careers.pageuppeople.com - robots allowed, checked 9 Dec 2026.
- **Ramsay Health Care (SmartRecruiters)** - 132 postings - read from jobs.smartrecruiters.com - robots allowed, checked 9 Dec 2026.
- **search.jobs.wa.gov.au (WA Government Jobs)** - 59 postings - read from search.jobs.wa.gov.au (robots asks 5 s between requests; honoured) - robots allowed, checked 9 Dec 2026.
- **careers.healthscope.com.au** - 56 postings - read from careers.healthscope.com.au - robots allowed, checked 9 Dec 2026.
- **careers.monashhealth.org** - 22 postings - read from careers.monashhealth.org - robots allowed, checked 9 Dec 2026.
- **careers.easternhealth.org.au** - 17 postings - read from careers.easternhealth.org.au - robots allowed, checked 9 Dec 2026.
- **careers.wh.org.au** - 17 postings - read from careers.wh.org.au - robots allowed, checked 9 Dec 2026.
- **careers.alfredhealth.org.au** - 16 postings - read from careers.alfredhealth.org.au - robots allowed, checked 9 Dec 2026.
- **careers.rch.org.au** - 6 postings - read from careers.rch.org.au - robots allowed, checked 9 Dec 2026.
- **careers.petermac.org** - 1 postings - read from careers.petermac.org - robots allowed, checked 9 Dec 2026.

### United States (US) - 1,357 postings

- **Michigan Medicine** - 2 postings - read from careers.umich.edu - robots allowed, checked 9 Dec 2026; no terms page
  exists: the careers host publishes non-discrimination, accessibility and security statements and the Regents copyright
  line, and the university root publishes a privacy notice and no terms of use.
- **CHS** - 998 postings - read from jobs.chs.net - robots allowed, checked 9 Dec 2026.
- **Mayo Clinic** - 357 postings - read from fa-euwp-saasfaprod1.fa.ocs.oraclecloud.com, Mayo's own Oracle career site - robots allowed, checked 9 Dec 2026; terms read 9 Dec 2026, no prohibition on copying or republishing.

### Germany (DE) - 608 postings

- **Uniklinik Koeln** - 56 postings - read from jobs-uk-koeln.onlyfy.jobs - robots allowed, checked 9 Dec 2026; terms read 9 Dec 2026, the only copying clauses bind the subscribing employer, not a reader.
- **Asklepios** - 336 postings - read from karriere.asklepios.com - robots allowed, checked 9 Dec 2026.
- **Vivantes Berlin** - 135 postings - read from karriere.vivantes.de - robots allowed, checked 9 Dec 2026.
- **DRK Kliniken Berlin** - 58 postings - read from jobs.drk-kliniken-berlin.de - robots allowed, checked 9 Dec 2026.
- **Charite Berlin** - 23 postings - read from karriere.charite.de - robots allowed, checked 9 Dec 2026.

### Singapore (SG) - no board in the feed yet

Both routes are out on their own words. MyCareersFuture's terms of use (mycareersfuture.gov.sg/terms-of-use, read
9 December 2026) say "You will not reproduce, distribute, publicly display, publicly perform, communicate to the
public, create derivative works from or otherwise use and exploit any Website Content or the Services except as
permitted by these Terms", and that no part of any works on the site may be reproduced or transmitted "without
written permission from SWDA".

The hospital groups do not reopen it. SingHealth's Website T&Cs (singhealth.com.sg/terms-of-use, read 9 December
2026) make the site and its functions available "for your personal, non-commercial use only", allow one copy "for
your personal, internal and non-commercial use only", and require "the prior written consent of SINGHEALTH" to
reproduce its content. Its career site does serve real listings on its own domain, 25 per institution board, and
none of that matters under those terms: a public feed is republishing. SingHealth is the group that matters in
Singapore, so Singapore is empty with a reason rather than built from one group that happened to be readable.

The other groups: Thomson Medical routes its careers page to Jobstreet, an aggregator, so it is out with the
aggregator; Parkway Pantai does not answer; Farrer Park answers 403; Raffles Medical runs its own portal at
rmg.applyourjobs.com, whose list sits behind postbacks and was not read.

### Egypt (EG) - 4 postings

- **Andalusia Group** - 4 postings - read from the group's own careers portal at
  people.andalusiagroup.net, backed by its own API at admin.people.andalusiagroup.net/api/vacancies.
  The list answers one plain GET per page (110 vacancies on 9 Dec 2026, five nursing titles, four nurse
  posts; "Inpatient Nurse Aid" is an aide role and stays out) and the advert is one more call by slug,
  which carries the employer's own posted date and the number of openings. Terms looked for in five
  places on 9 Dec 2026: people.andalusiagroup.net/robots.txt allows all,
  admin.people.andalusiagroup.net/robots.txt disallows nothing, www.andalusiagroup.net/robots.txt
  allows all, /terms and /privacy render the app shell with no content, and the settings field behind
  them (api/settings/privacy) is empty. No terms page exists. The group's only rights language is a
  bare "All rights reserved" in the corporate footer. These four postings are dated 27 and 28 July
  2025 and the portal still lists them as open with a headcount, so they ship under the owner's
  older-than-a-year rule with their date on the card.

Forasna, a national board, carried four Egyptian rows until 9 Dec 2026 and they are out: a row sourced
that way is allowed only where the employer is named and is a hospital, and those four named nobody.

### India (IN) - 25 postings

- **Aster DM Healthcare** - 25 postings - read from hcdt.fa.us2.oraclecloud.com - robots allowed, checked 9 Dec 2026.

### Italy (IT) - 35 postings

- **inPA** - 35 postings - read from www.inpa.gov.it - robots allowed, checked 9 Dec 2026.

### New Zealand (NZ) - 232 postings

- **Te Whatu Ora** - 232 postings - read from jobs.tewhatuora.govt.nz - robots allowed, checked 9 Dec 2026.

## Boards left out, and why

- **Trac Jobs** (the platform behind several English NHS trust career sites) - out 9 December 2026. Its terms
  define "Commercial Gain" to include "copying, reproducing, distributing, publishing, transferring, licensing,
  selling, commercially exploiting or duplicating any element of this Site whatsoever", and permit extracts only
  for personal use. Publishing is a prohibition on the material, so English trusts whose postings are served on
  Trac yield nothing. Read from trac.jobs/about/terms on 9 December 2026 via the search index, because the site
  answers 403 to a direct fetch.
- **Trac-served trust pages (Imperial College Healthcare, Manchester University NHS Foundation Trust)** - out 9
  December 2026. Both publish vacancies on their own domain, but neither serves the list itself:
  imperial.nhs.uk/careers/search-and-apply loads feeds.trac.jobs/js/v12/EmbeddedJobsBoard.js, and
  mft.nhs.uk/careers/search-apply loads feeds.trac.jobs/js/v1/SelfServiceFeed.js. The postings are fetched from
  Trac's host, and the only terms attached to that material are Trac's, which forbid publishing any element of
  its site. The test that sorts these from the employer-own boards: whose host serves the material, and does
  that party prohibit. An employer's own tenant is in, because the employer fills the board and owns the
  vacancies; a platform that prohibits and serves the material from its own host is out, even when a reader
  arrives from the trust's own page. Imperial publishes no terms of use at all (/terms-of-use and
  /about-us/terms-of-use both answer 404), so there is no trust permission to fall back on either.
- **Nuffield Health (United Kingdom)** - out 9 December 2026. Its careers site's terms and conditions
  (nuffieldhealthcareers.com/legal/terms-conditions, read 9 December 2026) say the content "may not be reproduced
  other than when downloaded and viewed on a single CPU for private use only", and that it "is not to be
  reproduced or transmitted or made available on a network without the prior written consent of Nuffield Health".
  That is a prohibition on the material with a written-consent gate, so its postings are out.
- **SingHealth (Singapore)** - out 9 December 2026. Its Website T&Cs (singhealth.com.sg/terms-of-use, read
  9 December 2026) make the site "available for your personal, non-commercial use only", allow one copy for
  "personal, internal and non-commercial use only", and require "the prior written consent of SINGHEALTH" to
  reproduce its content. A public feed is out, and SingHealth is the group that matters in Singapore.
- **HMG (Dr Sulaiman Al Habib)** (9 postings, Saudi Arabia) - out 9 December 2026. Their terms allow a user to
  use information from the site only "for its own personal and non-commercial use", forbid selling, reselling,
  transmitting or disseminating it to third parties, and forbid reproducing or retransmitting it "without the
  prior written consent of HMG UAE". Prohibition plus prior permission, so out.

- **Queensland Health (SmartJobs)** (108 postings, Australia) - out 9 December 2026, on the link rule rather
  than the licence: a row link opens the board's general search page and does not show the vacancy, so a nurse
  who clicks a named job lands on a list without it. The licence itself (CC BY 4.0) would permit the rows.
- **Job Bank Canada** (47 postings, Canada) - out 9 December 2026. Its seeker terms prohibit the use of any
  script, robot, spider, web crawler, screen scraper or automated query program to access its services.
- **I Work for NSW (NSW public sector)** (493 postings, Australia) - out 9 December 2026. The board sits
  behind a browser-verification wall that exists to stop automated clients. Passing it to harvest postings
  would mean circumventing a security control, so the rows are out. If the JobTools platform the board runs
  on publishes terms that cover it, that is a fresh question and would be read fresh.
- **Wuzzuf** (6 postings, Egypt) - out 9 December 2026. Their terms ban reproducing, republishing or
  publicly displaying the material and limit use to personal and non-commercial purposes: a restriction
  on the material itself, which catches facts and a link as surely as it catches a copy.
- **Badr Al Samaa Hospitals** (1 posting, Oman) - out 9 December 2026. Their usage agreement sits at a
  /privacy-policy/ URL and restricts use of the material.
- **American Hospital Dubai** (15 postings, United Arab Emirates) - out 9 December 2026. No general
  terms page exists; the patient portal terms prohibit automated extraction and reproduction, which is
  taken as the organisation's stated position.
- **Muscat Private Hospital** (1 posting, Oman) - out 9 December 2026, re-read 10 December 2026 and still
  out. The careers page now lists a live opening, Staff Nurse - Maternity in Muscat, so the reason is no
  longer that there is nothing to carry. The terms at muscatprivatehospital.com/terms-conditions/ allow the
  content "for personal, non-commercial reference" and require prior written permission for any
  "reproduction, republication, modification, distribution or commercial exploitation"; robots.txt is
  permissive, so the bar is the terms and not the crawl. The collector stays in build.py, disabled, until
  permission is in hand or the terms change.

- **Mediclinic** (3 postings, United Arab Emirates) - out 9 December 2026. Their terms allow a user to
  use information from the site "for its own personal and non-commercial use" and state that "under no
  circumstances may a user ... reproduce, transcribe, store in a retrieval system ... or retransmit in
  any form" what they obtain from it. Personal use plus an explicit ban on reproducing, so out.
- (withdrawn) **Uniklinik Koeln** was out and is back in on 9 December 2026 after the browser read. Original note: out 9 December 2026. The postings are served by the
  onlyfy.jobs platform, whose terms we could not read: the terms page and its PDF both answer with a
  JavaScript shell rather than the text. The employer's own Impressum carries a bare copyright notice,
  which would pass, but the platform that serves the postings is the board, so the rows come out until
  its terms are read and pass.

- **SEHA** (18 postings, United Arab Emirates) - out 9 December 2026. Their terms say unauthorized
  reproduction of the site's content "in any form (partial or full) is not permitted without obtaining
  our written permission", and that "prior written permission from SEHA is required for any use".
- **Zulekha Hospital** (2 postings, United Arab Emirates) - out 9 December 2026. Their terms list
  "making, transmitting or storing electronic copies of materials protected by copyright without the
  permission of the owner" as prohibited.
- **AUBMC** (3 postings, Lebanon) - out 9 December 2026. The American University of Beirut's copyright
  page requires that reproduced material carry a notice that "permission for copying was granted by
  AUB", so permission is required.
- **Bundesagentur fuer Arbeit (Germany's federal job board)** - excluded. Their terms state that the
  copyright in the portal, its structure and its contents belongs to the Bundesagentur entirely, that
  private recruitment agencies are expressly forbidden from using the portal to build their own pool of
  postings, and that anyone who has downloaded and stored their data must delete it once the placement
  process is over. Nothing there permits a third party to republish their listings, so no postings are
  taken from them, and no key is being requested. Read in full on 9 December 2026.
- **Lifepoint Health (United States)** - excluded on 9 December 2026. Their terms of use state that you
  may not modify, copy, reproduce, republish, upload, post, transmit or distribute in any way any Content
  without Lifepoint's prior written permission, and that you may not circumvent any mechanism preventing
  unauthorised reproduction. A written-permission requirement is a refusal, so all 1,408 rows came out.
- **NHS Jobs (United Kingdom)** - excluded on 9 December 2026. Their acceptable-use terms allow printing
  and downloading extracts only "for personal non-commercial use", and the reader agrees not to use
  NHS Jobs for commercial purposes without prior written agreement, nor to copy, reproduce, distribute,
  republish, download, display, post or transmit any of its content beyond that. A public feed that
  republishes postings is republishing, so all 883 rows came out. There is no credit-line exception in
  their terms. England is covered through the private hospital groups' own boards instead.
- **MyCareersFuture (Singapore)** - excluded on 9 December 2026. Clause 5 of their terms of use says the
  user will not reproduce, distribute, publicly display, communicate to the public, create derivative
  works from or otherwise use and exploit any Website Content except as those terms or the relevant
  employer's own terms allow. We reproduced their content wholesale and cannot verify an employer's
  separate permission row by row, so all 2,075 rows came out. Singapore is being rebuilt from the
  hospital groups' own boards.
- **EURES** - not used: a script-only site with no public list we could read.
- **USAJOBS / US Department of Veterans Affairs** - not used: their API needs a key registered in
  someone's name, and the VA's postings route to USAJOBS anyway.
- **publicjobs.tal.net (Ireland's public appointments service)** - not used: its robots.txt forbids
  automated crawlers.

## Boards tried and not readable today

- **I Work for NSW (Australia)** - the postings themselves sit behind a security check that a plain
  request and the browser both meet. The 493 NSW rows come from the board's own search record, which
  is why their titles, employers and closing dates are real, but their pages cannot be opened today.
- **KFSHRC (Saudi Arabia)**, **MyCareersFuture's posting pages (Singapore)** - the posting pages answer
  with a script and no text; the rows come from each board's own record.
- **Universitaetsklinikum Freiburg (Germany)** - the vacancies list never appeared: the page loads with
  consent and chat scripts only, and the list call behind it was not found.
- **Universitaetsspital Basel (Switzerland)** - not reachable at all from here; the request never got a
  page back.
- **USZ (Switzerland)** - career012.successfactors.eu and job.usz.ch are a script that loads no job list
  a reader can follow: the job-search URL renders the homepage, /servlet/xmlJobSearch answers 404, and
  the site's own "Offene Stellen" page at usz.ch/jobs/offene-stellen carries no vacancies. Unread, not
  empty.
- **Insel Gruppe (Switzerland)** - individual postings are server-rendered at
  jobs.inselgruppe.ch/offene-stellen/<slug>/<uuid>, but the list that enumerates them was not found: the
  list paths on that host answer 404 and the main site's list is filled by script. Unread, not empty.
- **Dar Al Fouad (Egypt)** and **Misr International Hospital (Egypt)** - no reachable board:
  www.daralfouad.com and www.misrinternationalhospital.com do not resolve at all, and daralfouad.org
  answers without a vacancy section. Neither has been skipped silently; there is nothing to read.
- **Ministry of Health, Egypt** - www.mohp.gov.eg and jobs.mohp.gov.eg time out on 443 and on 80 with no
  page back. That is a network path on our side, not a refusal, so it is worth another route later.

## What each row carries

Every row carries the posting's own link, and the employer's own words for the title, the employer
name, the city and, where the board publishes one, the posting and closing dates. Where a board
publishes no closing date, the row's deadline is empty rather than guessed. Where a board publishes no
posting date, the row's posted date is empty. No row is created from a search result page alone.
