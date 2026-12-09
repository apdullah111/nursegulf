# Kuwait, batch 1

Seven hospitals, text and profile complete. Order is the city shown on the card, then the name,
alphabetically. `tools/order_check.py` passes.

| # | city | hospital | photograph | logo | beds on card |
|---|---|---|---|---|---|
| 1 | Bneid Al Gar | Al Salam International Hospital | none | yes | none published |
| 2 | Hawalli | Royale Hayat Hospital | none | none | none published |
| 3 | Jabriya | Hadi Clinic | none | yes | none published |
| 4 | Sabah Al-Salem | Kuwait Hospital | none | yes | none published |
| 5 | Sabah Al-Salem | Taiba Hospital | none | yes | none published |
| 6 | Salmiya | Al Seef Hospital | none | none | none published |
| 7 | Salmiya | New Mowasat Hospital | yes | none | 112 beds |

Counts: 7 with text and profile, 1 with a photograph, 4 with a logo, 0 interiors.

## Images added 8 December 2026

Every image here comes from the hospital's own site.

- New Mowasat Hospital: the New Mowasat Clinics building with its "Now Open" banner, from the share
  image on the hospital's About page, cropped 4:5 at 480x600.
- Logos from the hospitals' own sites: Al Salam International (300x91), Hadi Clinic (192x192 site
  icon), Kuwait Hospital (2276x2005 mark, stored at 800 wide), Taiba (255x74).
- Still without an image: Royale Hayat, whose site serves its pages by script and whose share image
  is a logo on a coloured card rather than a photograph of the building, and Al Seef, whose own site
  offers only a 45x58 logo and square icons. Neither has an exterior on its own site at 480 or wider.
- No exterior photograph exists on the own site of Al Salam, Hadi, Kuwait or Taiba: their pages
  carry interiors, staff portraits and news banners, so the cards carry a logo and no photograph.

## The public hospitals are missing, and why

Kuwait's biggest hospitals for a nurse are the Ministry of Health ones: Amiri, Mubarak Al-Kabeer,
Sabah, Adan, Farwaniya, Jahra and the Kuwait Cancer Control Center. None of them could be sourced:

- `moh.gov.kw` does not load through a real browser. Two navigations on a working lease both came
  back as the browser proxy's own upstream timeout, and plain requests get no response at all.
- `e.gov.kw`, which carries the government's own hospital listing, answers 403 to plain requests and
  serves the same 403 to the browser (Azure Application Gateway).

So the country's public half is not in this batch. What would close it is a route to either host:
a different browser config that reaches `moh.gov.kw`, or the MOH annual statistical report, which
publishes bed counts and staffing by hospital. Neither is invented here.

## Careers pages on the hospitals' own hosts, for the jobs feed agent

Every hospital below publishes vacancies or a careers page on its own host. No scraping was done and
nothing here promises that these can be read automatically.

| hospital | own page | URL | nursing vacancies when read |
|---|---|---|---|
| Al Salam International | yes | https://www.alsalamhosp.com/en/careers | job-title filter includes Nurse; the list renders by script |
| Royale Hayat | yes | https://www.royalehayat.com/work-with-us | page exists, content script-rendered, list not readable |
| Hadi Clinic | yes | https://www.hadiclinic.com.kw/careers | no list visible |
| Kuwait Hospital | yes | https://kuwaithospital.com.kw/vacancies/ | yes: Staff Nurse posts naming LDR, ED and OT |
| Taiba | yes, on its own subdomain | https://careers.taibahospital.com/ | yes: Registered Nurse, Nursing Services |
| Al Seef | yes | https://www.alseef-hospital.com/careers/ | values page, no live list |
| New Mowasat | yes | https://www.newmowasat.com/careers/job-opportunities | yes: Staff Nurse under a Nursing category, CV by email |

The pattern worth passing on: the two hospitals that list nursing posts by unit are the two that run
their own careers system rather than an agency board. Kuwait Hospital's page is the only one that
names the units (Labour and Delivery, Emergency, Operating Theatre) and states the experience bar.

## Files

- `data/kuwait-collections.json` - the seven entries.
- `data/roster.md` - the lead list and the notes behind the country, including what could not be
  reached.

## Installing

From the repo root:

    node kuwait-batch-1/merge.mjs

It merges the seven collections into `public/interview/bank.json` by id, copies the photographs and
logos into `public/interview/photos` and `public/interview/logos`, merges `credits.json` into
`public/credits/assets.json`, prints what it did, and exits non-zero if any of the seven ids is missing
afterwards or if any file the cards point at is not on disk. It checks the tar's images before it writes
anything, so a missing file fails the run with the repo untouched. Running it twice leaves the same files.
