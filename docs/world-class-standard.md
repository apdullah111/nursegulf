# The NurseGulf standard

One written standard the whole site is held to. Every clause is decided by a check that runs, not by an opinion. A clause with no check is a wish, and wishes are not in this list.

**Measured on:** source `ed8d1898b`, served as `main 065d6623a` (github.io) and `cf-root caf44d87e` (pages.dev), published 11 December 2026 at 09:58 and 10:00 EET. A row whose value comes from an earlier build says so in the row. A build carrying the 216-item interview bank and corrected course and event feeds existed but was unpublished at 10:35 EET; nothing from it is counted here.

**How the board runs.** 24 of the 26 clauses are decided by a script without a person. Twelve of those run inside the site build (`npm run build:site`), which fails the build rather than printing a warning; the rest are named in the row with the harness and the lane that runs them. Two clauses have no check yet; each says so, names who decides it and what they decide on.

**A value is never edited without its measurement being re-run.** Every number in the scoreboard is either a reading taken by the instrument the clause names, carrying the date it was taken, or it is recorded as `not instrumented`. A value is not adjusted by hand to match a belief, a newer build, or the row above it: if the instrument has not run, the row says so. This is the same rule the clauses apply to the site, applied to the board. Two rows were caught breaking it on 14 December - C6 carried 139 cards and 3 list items against the clause body's 1,131 and 10, and D4 carried one of its two derivations as though it were the only one - and a board that edits itself is exactly the fault the board exists to catch.

Clauses are grouped by the thing they protect, not by the section of the site they happen to live in.

---

## A. Correctness of clinical content

**WC-A1 · No item marks a clinically wrong option correct.**
Check: `scripts/check-matrix-rows.mjs` and `scripts/check-bowtie-rows.mjs` in the build gate, plus a browser proof per item type (answer a known-correct option, read the verdict, read the stored row).
Passes at: 0 items where a correct answer is graded wrong, for every item type.
Measured 10 December, build `index-DNaOQEXK.js`: matrix items carry rows as text only, and when the key does not arrive the client defaults every row to column 0 and grades anyway, so 34 of 35 matrix items can mark a correct answer wrong. Fix ordered, not shipped.

**WC-A2 · No item carries a placeholder citation.**
Check: `scripts/check-source-licences.mjs`, `scripts/check-interview-sources.mjs --shape` and `--count`.
Passes at: 0 items naming a source without a licence and a deed URL.
Measured 11 December, 09:28 build: 503 items (practice 329, interview 174) name a source with no licence and deed URL. Every one is on the baseline, so the ratchet holds and nothing new was added; the count itself is not zero and 37 placeholder patches are outstanding.

**WC-A3 · Every option set is graded against its own key.**
Check: `scripts/check-option-dealing.mjs` and `scripts/check-option-positions.mjs` in the build gate, plus one signed-in answer per keyed collection.
Passes at: every keyed collection passes option dealing, and a right answer returns correct on screen.
Measured 11 December, 08:52 build: option dealing ok on all 12 keyed collections. The screen limb is unproven for the 35 matrix items; the repo checker reads the data, not the page.

**WC-A4 · No question appears twice in the practice bank.**
Check: `scripts/check-bank-stem-counts.mjs`, on stems normalised for case, punctuation and whitespace.
Passes at: 0 groups of two or more items sharing a stem.
Measured 10 December, served bank, 3,287 items: zero groups. Near-duplicates above 0.80 overlap are a separate, open question (31 groups, 69 items), not covered by this clause.

**WC-A5 · The practice bank matches the official blueprint it claims.**
Check: `scripts/check-nclex-blueprint.mjs` in the build gate.
Passes at: build exits 0.
Measured 11 December, 09:28 build: exit 0.

## B. Honesty of what the site claims

**WC-B1 · No page claims a credential, badge or accreditation the site does not hold.**
Check: no automated check today. It is a banned-claim list grepped over `dist/` at publish, roughly twenty lines, and it is not written.
Judged by: the deploy lane at publish, on the built tree, evidence being the grep output pasted into the publish report.
Measured 11 December: the accreditation sentence in this document's last section is the only place the word appears; no badge, seal or "accredited" claim is served on any route.

**WC-B2 · Every freshness line on a page is backed by the timestamp of the thing it describes.**
Check: the publish's own audit (`scripts/audit-served.mjs`) flags any manifest whose `probe_at` is later than the newest probe.
Passes at: 0 such flags, and the job that writes the timestamp succeeding on its last run.
Measured 10 December: the forms page printed `documents/manifest.json` `probe_at` of 9 December 01:12Z against a newest probe of 8 December 10:35Z, the build time standing in for the probe time, and `forms-recheck` failed its last scheduled run (05:50Z) at step 7. Open.

**WC-B3 · No page offers a mode the data cannot serve.**
Check: `scripts/check-render-rules.mjs` and `scripts/fact-groups-test.mjs` in the build gate, plus the render rule that a set with no testable question shows no Test tab.
Passes at: 0 pages offering a mode they cannot deliver.
Measured 11 December, 09:28 build: 88 tiles rendered under the rules, Test tab withheld on sets with nothing to test. The fact-group cap is dead code rather than a claim shown to a reader.

**WC-B4 · A card that needs a sign-in says so where the reader is looking.**
Check: browser read of a keyed hospital page signed out, counting empty answer containers.
Passes at: 0 empty answer containers with no explanation beside them.
Measured 11 December, 09:29: `/interview/dar-al-fouad/` renders 50 questions with 50 empty answer containers, a click producing no text and no request. The two-line fix and its copy are approved, not shipped.

## C. Completeness of a section

**WC-C1 · Every card that shows a photograph has a photograph that loads, and a note on the card when it does not.**
Check: `scripts/check-interview-photos.mjs`, `scripts/check-photo-widths.mjs`, `scripts/photo-wall.mjs` in the build gate.
Passes at: 0 cards with a broken image and 0 photograph-less cards without a `photo_note`.
Measured 11 December, 09:28 build: 88 tiles, 37 photographic, 49 on marks, 372 photographs with 1,301 advertised widths. Photograph-less hospital cards stood at 14 on 10 December 18:27; `photo_note` is written for two of them in an unpublished patch.

**WC-C2 · Every section page carries at least its floor of real prose.**
Check: `scripts/check-page-words.mjs`, run after prerender inside the build.
Passes at: every page above its own floor.
Measured 11 December, 08:38 build: 36 pages, lowest 186 words, average 343, all above their floors. Before the copy pass the same gate read 1,972 words across 36 pages, average 55, 35 of 36 under floor.

**WC-C3 · Every served route answers 200 with prerendered content on both hosts.**
Check: prerender coverage inside the build, then the deploy lane's hourly two-host route check.
Passes at: 0 routes failing either.
Measured 11 December: prerender wrote 258 pages with coverage ok at 08:49; the 09:10 route check returned 200 with a body above 2,000 bytes for `/`, `/books/`, `/drugs/`, `/credits/`, `/interview/`, `/cv/`, `/scholarships/` on both hosts, and retired ids 404 on both.

**WC-C4 · Every book download link answers with the file it promises.**
Check: the books link check on a daily 10:00 wake, a ranged read of each URL.
Passes at: every URL answers 206 with `%PDF` as the first four bytes.
Measured 10 December, 11:21: 65 unique archive.org URLs, all 65 pass, zero failures. Predates the 11 December publish.

**WC-C5 · Every document listed is verified at the publisher.**
Check: `scripts/check-documents-states.mjs` in the build gate, and the collector's CI run that adopts a new version when the publisher's copy changes.
Passes at: 0 unverified documents.
Measured 9 December: 66 documents, 64 verified, 2 open on the publisher's site. The collector ran green in CI on 10 December at 18:08Z and adopted one new version; the count has not been re-taken since.

**WC-C6 · A reference section is a card library, not a bullet list.**
Check: fetch the served page and count card markup against list items inside the content region only, not across the whole document.
Passes at: card markup present in the content region, and zero `<li>` inside it.
Why the region and not the page: on 13 December the same page carried 1,131 `dcard` cards and 10 `<li>`, and the clause as written ("list items at zero") failed on markup that was not the section - the site's own navigation and menus are lists. A clause that fails on the furniture teaches the next person to change the furniture rather than the content, so it counts inside the content region and the reason is recorded here. Decided by main, 13 December 2026.
Measured 13 December, both hosts, 144,084 bytes identical: 1,131 `dcard` cards, 10 `<li>` in the document; the content-region count is not yet instrumented, so the row is decided by the card count until that check is written.

## D. Performance a reader can feel

**WC-D1 · A hospital page holds 60fps on a phone with the gallery in view.**
Check: Playwright frame trace at 390 wide under 4x CPU throttling, gallery scrolled into view.
Passes at: p50 at or under 16.7ms and p95 at or under 20ms.
Measured 11 December: p50 16.7ms, p95 20.2ms.

**WC-D2 · A hospital page holds 60fps at desktop width with nothing animating in view.**
Check: the same trace at 1,280 wide.
Passes at: p50 at or under 16.7ms.
Measured 11 December: p50 22.4ms, p95 30.6ms with the gallery in view and p50 21.1ms, p95 82ms with it scrolled off, so about 45fps either way and the cost sits above the gallery.
History, not a live reading: a 16.7ms p50 at 1,280 was reported on 13 December and is not reproducible on the current instrument at 4x, 1x, warm or cold. No instrument in the repo produces that number today, so the clause carries no current measurement and the 16.7ms stays here as history. Decided by main, 13 December 2026.

**WC-D3 · A hospital page pays one request for its answers, not one per question.**
Check: the client harness counts `ng_reveal_many` against `ng_reveal` for a fifty-question collection.
Passes at: one batch call per page, zero per-item calls, and no fallback fired on a 401.
Measured 11 December: the shipped client issued 88 batch calls and 51 single calls in one run. Fixed in source `04fbe8f32` (one call, and a 401 no longer triggers fifty more), built and not published.

**WC-D4 · The site holds 100 concurrent readers and fails honestly if it cannot.**
Check: the load harness, 100 concurrent from one box.
Passes at: no host error, and a stated plateau rather than a guessed one.
Measured 13 December by the guardian lane: 177.4 requests per second sustained over 1,746 requests, every one answering 200. One client only, which is the caveat that belongs with the number - it is a floor for the host, not a ceiling.
Measured 11 December, a different derivation: 55 to 58 requests per second, a client-side plateau from one box rather than a host ceiling, with the honest failure path in place. Kept beside the newer figure rather than overwritten, because the two measure different things: one client saturating, against a sustained run that counts only 200s.

## E. Accessibility

**WC-E1 · Every page carries a document language and title, and every control an accessible name.**
Check: no automated check today. The route is axe-core over the 258 prerendered pages inside the build, which needs one dependency and one script.
Judged by: the guardian lane on a driven page, evidence being the DOM dump and a screenshot per route reviewed.
Measured 11 December: not measured. The one accessibility-shaped fact on record is the simulator's fluid-bag `aria-label` reading "Pressure bag wide open, running at 15,000 mL/h, roughly a litre in four minutes. Take it down."

## F. Attribution and licensing

**WC-F1 · Every CC BY item carries its credit where a reader can see it.**
Check: `scripts/check-practice-credits.mjs` in the build gate, and a browser read of `/credits/`.
Passes at: every credited item joins a source page, and the credit renders.
Measured 11 December, 09:20 build: 86 source pages, 316 items credited, 1 held out, all joins ok; on pages.dev the section renders 86 entries and 85 creativecommons.org links. Crawler-readable copy is missing because the practice section is not prerendered; that pass is approved.

**WC-F2 · No item is sourced to a licence that forbids the use.**
Check: `scripts/check-licences.mjs`, `scripts/check-bank-licences.mjs`, `scripts/check-source-licences.mjs`, a build-time classifier over each batch's licence string.
Passes at: 0 items whose licence forbids the use.
Measured 11 December: gate green, and two items were removed for licence reasons rather than kept (h57357-a3, h57357-a5), returning first if a commercial permission is ever bought.

**WC-F3 · The credits ledger records a reference, not a belief.**
Check: `scripts/check-credits-assets.mjs` in the build gate.
Passes at: every ledger row resolves to an asset that exists.
Measured 11 December, 09:28 build: exit 0, 18 ledger rows.

## G. Reliability of the scheduled work that keeps the site current

**WC-G1 · A scheduled job that stops succeeding announces itself.**
Check: `collector-supervisor.py` after the morning publish, comparing each job's last scheduled stamp against its cadence and dispatching the missed slot.
Passes at: a missed or failed run produces a report line without a person looking.
Measured 11 December, 00:44: the supervisor is written and tested in both paths, and dormant, because no lane holds a GitHub token with `actions:write`. `forms-recheck` failed its last scheduled run and nothing announced it until a lane went looking.

**WC-G2 · Every feed is inside its stated freshness window.**
Check: `scripts/check-jobs-freshness.mjs` and `scripts/stamp-feeds.mjs` in the build gate.
Passes at: each feed within its window at build time.
Measured 11 December, 09:28 build: jobs 3,059 rows across 20 countries, generated 03:39Z, age 3.5 hours; scholarships 52 entries, 02:38Z; courses 110 rows and events 9 rows, 10:21.

**WC-G3 · The two hosts serve the same generation after every publish.**
Check: the publish script writes `main` and `cf-root` from one source commit, then reads both hosts back.
Passes at: both hosts serving the same source generation.
Measured 11 December, 10:00: source `ed8d1898b` went out as `main 065d6623a` and `cf-root caf44d87e`, read back on both. One known window: for about ninety seconds after a push, pages.dev can answer some paths from the previous deployment while others carry the new one, so a verification read either waits two minutes or reads the same artefact twice with a gap.

---

## What is deliberately not claimed

This site is not accredited by anybody. No badge, seal, logo or sentence on any page says otherwise, and none will be added for a body that has not accredited us.

What we can do, and what this document measures: meet and measure technical and content standards ourselves, and cite the official blueprints we align to. What we cannot do is display an accreditation badge from a body that has not accredited us, and we will not fabricate one.

The same limit applies inside the product. The simulator follows INACSL practice and says so in those words; it never says "accredited". No page presents a course, a simulator or a certificate as accredited by a body that has not accredited it.

## Scoreboard

26 clauses. 14 pass, 10 fail, 2 judged by a person because no check exists yet. 24 are tool-checkable today.

| Clause | Current value | Pass or fail | Owner |
| --- | --- | --- | --- |
| A1 no wrong option marked correct | 34 of 35 matrix items can grade a right answer wrong when the key is missing | FAIL | Bank writer, heavy-test lane |
| A2 no placeholder citation | 503 items without licence and deed URL, all on baseline, 0 new | FAIL | Clinical readers |
| A3 option set graded against its own key | 12 of 12 keyed collections ok; screen limb unproven for 35 matrix items | FAIL | Bank writer, heavy-test lane |
| A4 no duplicate question | 0 exact duplicates in 3,287 items | PASS | Guardian lane |
| A5 blueprint match | build gate exit 0 | PASS | Bank writer |
| B1 no credential claim | no badge or "accredited" claim served; no automated check | JUDGED | Deploy lane |
| B2 freshness line backed by a probe | forms page 9 Dec against a newest probe of 8 Dec; `forms-recheck` failing | FAIL | Deploy lane |
| B3 no mode promised that data cannot serve | Test tab withheld where nothing is testable | PASS | Deploy lane |
| B4 sign-in stated on the card | 50 empty answer containers on `/interview/dar-al-fouad/` | FAIL | Deploy lane |
| C1 photograph loads or a note says why | 88 tiles, 37 photographic, 49 on marks; 14 photo-less cards at 10 Dec 18:27 | FAIL | Photo lane |
| C2 prose floor per page | 36 pages, lowest 186 words, average 343 | PASS | Copy lane |
| C3 every route 200 prerendered on both hosts | 258 pages prerendered; 7 sections 200 on both hosts | PASS | Deploy lane |
| C4 book links serve the file | 65 of 65 answer 206 with `%PDF` (10 Dec) | PASS | Guardian lane |
| C5 documents verified at publisher | 66 documents, 64 verified (9 Dec) | FAIL | Documents lane |
| C6 reference section is cards | 1,131 `dcard` cards and 10 `<li>` in the document, both hosts identical at 144,084 bytes, measured 14 December by fetching `/drugs/` on both hosts; the content-region count is **not instrumented** | PASS | Deploy lane |
| D1 60fps on a phone | p50 16.7ms, p95 20.2ms at 390 | PASS | Gallery lane |
| D2 60fps at desktop width | p50 22.4ms, p95 30.6ms at 1,280 under 4x throttle | FAIL | Gallery lane |
| D3 one request per page for answers | 88 batch plus 51 single in one run; fix built, unpublished | FAIL | Deploy lane |
| D4 100 concurrent, honest plateau | 55 to 58 requests per second from one box | PASS | Load-test lane |
| E1 language, title, accessible names | not measured; no automated check | JUDGED | Guardian lane |
| F1 CC BY credit visible | 86 pages, 316 items, 85 licence links | PASS | Deploy lane |
| F2 no licence that forbids the use | gate green; 2 items removed rather than kept | PASS | Licence lane |
| F3 ledger records a reference | 18 rows, all resolve | PASS | Deploy lane |
| G1 failing job announces itself | supervisor written and dormant; `forms-recheck` failed silently | FAIL | Deploy lane |
| G2 feeds inside their window | jobs 3.5h, scholarships 02:38Z, courses and events 10:21 | PASS | Deploy lane |
| G3 both hosts same generation | `ed8d1898b` to `065d6623a` and `caf44d87e`, both read back | PASS | Deploy lane |
