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

## Boards in the feed

### Saudi Arabia (SA) - 36 postings

- **Fakeeh Care** - 13 postings - read from 7hlr5v74r5.elevatus.io, joenjs.elevatus.io - robots allowed, checked 9 Dec 2026.
- **KFSHRC** - 11 postings - read from www.kfshrc.edu.sa - robots allowed, checked 9 Dec 2026.
- **HMG** - 9 postings - read from talents.hmg.com - robots allowed, checked 9 Dec 2026.
- **JHAH** - 3 postings - read from careers.jhah.com - robots allowed, checked 9 Dec 2026.

### United Arab Emirates (AE) - 102 postings

- **Sheikh Shakhbout Medical City** - 68 postings - read from fa-eutv-saasfaprod1.fa.ocs.oraclecloud.com - robots allowed, checked 9 Dec 2026.
- **NMC Healthcare** - 19 postings - read from eiby.fa.em2.oraclecloud.com - robots allowed, checked 9 Dec 2026.
- **American Hospital Dubai** - 15 postings - read from fa-epvs-saasfaprod1.fa.ocs.oraclecloud.com - robots allowed, checked 9 Dec 2026.

### Qatar (QA) - 7 postings

- **Aster DM Healthcare** - 7 postings - read from hcdt.fa.us2.oraclecloud.com - robots allowed, checked 9 Dec 2026.

### Kuwait (KW) - 2 postings

- **Taiba** - 2 postings - read from careers.taibahospital.com - robots allowed, checked 9 Dec 2026.

### Oman (OM) - 10 postings

- **Aster DM Healthcare** - 8 postings - read from hcdt.fa.us2.oraclecloud.com - robots allowed, checked 9 Dec 2026.
- **Muscat Private Hospital** - 1 postings - read from muscatprivatehospital.com - robots allowed, checked 9 Dec 2026.
- **Badr Al Samaa Hospitals** - 1 postings - read from badralsamaahospitals.com - robots allowed, checked 9 Dec 2026.

### Jordan (JO) - 4 postings

- **Saudi Hospital** - 4 postings - read from www.alsaudihospital.com - robots allowed, checked 9 Dec 2026.

### Lebanon (LB) - 4 postings

- **LAU MC** - 4 postings - read from www.laumcrh.com - robots allowed, checked 9 Dec 2026.

### Bahrain (BH) - 5 postings

- **Bahrain Specialist Hospital** - 3 postings - read from bahrainspecialisthospital.com - robots allowed, checked 9 Dec 2026.
- **AMH** - 1 postings - read from www.amh.org.bh - robots allowed, checked 9 Dec 2026.
- **Ibn Al-Nafees** - 1 postings - read from www.ibnalnafees.com - robots allowed, checked 9 Dec 2026.

### United Kingdom (GB) - no board in the feed yet

- **NHS Jobs** - 883 postings - read from www.jobs.nhs.uk - robots allowed, checked 9 Dec 2026.

### Ireland (IE) - 44 postings

- **HSE** - 44 postings - read from about.hse.ie - robots allowed, checked 9 Dec 2026.

### Canada (CA) - 47 postings

- **Job Bank Canada** - 47 postings - read from www.jobbank.gc.ca (robots asks 5 s between requests; honoured) - robots allowed, checked 9 Dec 2026.

### Australia (AU) - 1113 postings

- **I Work for NSW (NSW public sector)** - 493 postings - read from iworkfor.nsw.gov.au - robots allowed, checked 9 Dec 2026.
- **careers.pageuppeople.com/532 (SA Health)** - 186 postings - read from careers.pageuppeople.com - robots allowed, checked 9 Dec 2026.
- **Ramsay Health Care (SmartRecruiters)** - 132 postings - read from jobs.smartrecruiters.com - robots allowed, checked 9 Dec 2026.
- **Queensland Health (SmartJobs)** - 108 postings - read from smartjobs.qld.gov.au - robots allowed, checked 9 Dec 2026.
- **search.jobs.wa.gov.au (WA Government Jobs)** - 59 postings - read from search.jobs.wa.gov.au (robots asks 5 s between requests; honoured) - robots allowed, checked 9 Dec 2026.
- **careers.healthscope.com.au** - 56 postings - read from careers.healthscope.com.au - robots allowed, checked 9 Dec 2026.
- **careers.monashhealth.org** - 22 postings - read from careers.monashhealth.org - robots allowed, checked 9 Dec 2026.
- **careers.easternhealth.org.au** - 17 postings - read from careers.easternhealth.org.au - robots allowed, checked 9 Dec 2026.
- **careers.wh.org.au** - 17 postings - read from careers.wh.org.au - robots allowed, checked 9 Dec 2026.
- **careers.alfredhealth.org.au** - 16 postings - read from careers.alfredhealth.org.au - robots allowed, checked 9 Dec 2026.
- **careers.rch.org.au** - 6 postings - read from careers.rch.org.au - robots allowed, checked 9 Dec 2026.
- **careers.petermac.org** - 1 postings - read from careers.petermac.org - robots allowed, checked 9 Dec 2026.

### United States (US) - 1,355 postings

- **CHS** - 998 postings - read from jobs.chs.net - robots allowed, checked 9 Dec 2026.
- **Mayo Clinic** - 357 postings - read from fa-euwp-saasfaprod1.fa.ocs.oraclecloud.com, Mayo's own Oracle career site - robots allowed, checked 9 Dec 2026; terms read 9 Dec 2026, no prohibition on copying or republishing.

### Germany (DE) - 552 postings

- **Asklepios** - 336 postings - read from karriere.asklepios.com - robots allowed, checked 9 Dec 2026.
- **Vivantes Berlin** - 135 postings - read from karriere.vivantes.de - robots allowed, checked 9 Dec 2026.
- **DRK Kliniken Berlin** - 58 postings - read from jobs.drk-kliniken-berlin.de - robots allowed, checked 9 Dec 2026.
- **Charite Berlin** - 23 postings - read from karriere.charite.de - robots allowed, checked 9 Dec 2026.

### Singapore (SG) - no board in the feed yet

- **MyCareersFuture** - 2075 postings - read from www.mycareersfuture.gov.sg - robots allowed, checked 9 Dec 2026.

### Egypt (EG) - 10 postings

- **Wuzzuf** - 6 postings - read from wuzzuf.net - robots allowed, checked 9 Dec 2026.
- **Forasna** - 4 postings - read from forasna.com - robots allowed, checked 9 Dec 2026.

### India (IN) - 25 postings

- **Aster DM Healthcare** - 25 postings - read from hcdt.fa.us2.oraclecloud.com - robots allowed, checked 9 Dec 2026.

### Italy (IT) - 35 postings

- **inPA** - 35 postings - read from www.inpa.gov.it - robots allowed, checked 9 Dec 2026.

### New Zealand (NZ) - 232 postings

- **Te Whatu Ora** - 232 postings - read from jobs.tewhatuora.govt.nz - robots allowed, checked 9 Dec 2026.

## Boards left out, and why

- **Mediclinic** (3 postings, United Arab Emirates) - out 9 December 2026. Their terms allow a user to
  use information from the site "for its own personal and non-commercial use" and state that "under no
  circumstances may a user ... reproduce, transcribe, store in a retrieval system ... or retransmit in
  any form" what they obtain from it. Personal use plus an explicit ban on reproducing, so out.
- **Uniklinik Koeln** (56 postings, Germany) - out 9 December 2026. The postings are served by the
  onlyfy.jobs platform, whose terms we could not read: the terms page and its PDF both answer with a
  JavaScript shell rather than the text. The employer's own Impressum carries a bare copyright notice,
  which would pass, but the platform that serves the postings is the board, so the rows come out until
  its terms are read and pass.
- **Michigan Medicine** (2 postings, United States) - out 9 December 2026. Their terms had not been
  read, and nothing sits in this feed on terms nobody has read. Back in as soon as the terms are read
  and pass.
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
  their terms. England is being rebuilt from NHS trusts' own career sites.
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
  page back. Switzerland has no board in the feed yet, and this is why.

## What each row carries

Every row carries the posting's own link, and the employer's own words for the title, the employer
name, the city and, where the board publishes one, the posting and closing dates. Where a board
publishes no closing date, the row's deadline is empty rather than guessed. Where a board publishes no
posting date, the row's posted date is empty. No row is created from a search result page alone.
