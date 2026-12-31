# NurseGulf - source and build

A single-page React app: question bank, mock exams, case studies, mistakes and progress, plus the
jobs, scholarships and courses sections. Hash routing, no server code, deployed as static files.

## Requirements

- Node 20 or newer, npm 10 or newer.
- Nothing else. No database, no server, no environment variables.

## Install

    npm ci

`package-lock.json` is committed; use it rather than `npm install` so the dependency tree is the one
that produced the live build.

## Run locally

    npm run dev

Vite serves on http://localhost:5173. The question bank is fetched at runtime from `public/bank/`,
so the dev server and the built site behave the same.

## Build

    npm run build

Vite writes `dist/`. Everything under `public/` is copied in at build time, so a change to
`public/bank/index.json` or `public/auth/` takes effect on the next build, not before.

## Generated bank data

`node scripts/bank-bundle.mjs` turns `public/bank/batch-*.json` into the modules under
`src/generated/bank/`. That directory is build output: it is not committed, and every build rewrites
it. Two rules follow.

- A change to the bank data does nothing until the bundle is regenerated. `npm run build:site` does
  it for you; anything run by hand does not.
- `scripts/prove-explanations.mjs` reads the generated modules, not `public/bank/`. Run
  `node scripts/bank-bundle.mjs` before it, or it will happily confirm a tree that no longer exists.
  That has already produced one green proof over stale data.

### What a guard has to do

A check that treats an absence as nothing to check is a check that cannot fail, and it is worse than
no check because it is read as a pass. Four of these have been found in this repository in one day:
a reason checker that read the old array shape and so skipped every item; a sitemap guard that
started from its own list instead of the pages that exist; a `?item=` parameter honoured only in DEV;
and the same reason checker skipping any item whose reason map was empty, which reported "failing 0"
over 97 items that had lost all their reasons.

So, for every guard here: it must be able to go red on the real data, and the way to know is a
fixture that is deliberately broken and must be rejected on every run. `scripts/check-reasons.mjs`
does this in `selfTest()`, which runs before it reads the bank and fails the whole run if any fixture
passes. If you add a rule to a guard, add the fixture that proves the rule fires.

## Deploy artifact

    npm run zip

That runs `build-zip.sh`, which builds and writes `/downloads/nursegulf-build.zip` from the contents
of `dist/`. It excludes the five data-feed directories on purpose - `jobs/`, `scholarships/`,
`courses/`, `events/`, `diplomas/` - because those are refreshed on the deploy side every few hours
and this zip must never overwrite them. Change the output path in `build-zip.sh` if
`/downloads` does not exist on the machine doing the build.

## What the deploy step expects

- Static hosting at the repository root (GitHub Pages today). Upload the **contents** of the zip to
  the site root; `index.html` must land at the root, not in a subdirectory.
- Hash routing (`#/practice/all`), so no SPA rewrite rule is needed and deep links work as plain files.
- The data-feed directories already on the site stay untouched by the upload.
- `feeds.json` at the site root lists the feed directories this upload knows are live, as
  `{"published": ["jobs", "scholarships", "courses", "events"]}`. The site will not ask for a feed
  directory that is not in it, so a directory that does not exist yet cannot paint a 404 in a
  visitor's console. The deploy job that writes the five directories should rewrite this file in the
  same run and add `diplomas` the first time it publishes one. If the file is absent the site falls
  back to asking for every feed.
- Supabase is called directly from the browser. No build-time secret is involved.

### The publish is gated on CI, and that gate lives in `deploy-publish.sh`

Nothing publishes unless the "build and smoke" workflow on the source branch has a completed run
whose conclusion is `success` for the source commit the build names. The check is in
`/downloads/nightly/deploy-publish.sh`, immediately after it reads `(source <sha>)` out of the
message, and it fails closed: a run that has not appeared yet, a conclusion that is anything but
success, an API that will not answer, and a ten-minute wait that runs out all stop the publish.
"No answer yet" is not a pass. It was added on 9 December after three commits whose `build:site`
failed reached production, because the deploy pushes to main and Pages serves main, so the smoke job
gated nothing by itself.

Deploying from a GitHub Actions workflow with `needs: smoke` was considered and declined, for three
reasons that would have to change before it becomes the right answer. The Pages source can only be
switched to GitHub Actions in repository settings, by a person with admin rights. An artifact has no
exclude list, so the collector-owned paths (`jobs/`, `events/`, `scholarships/`, `diplomas/`, the
forms state) would have to be overlaid from main after the build, which is `deploy-excludes.txt`
written a second time in another language. And the only risk the artifact path closes that this gate
does not is a push to main that bypasses the publish script; that risk is better answered by branch
protection on main, which is the same settings change with far less machinery.

## Question bank

- `public/bank/index.json` lists the batch files to load; the loader reads them in order and later
  files win, so a corrected item can supersede an earlier one.
- 101 batch files, 3,054 items: Gulf 1,300 (adult 547, maternal_child 380, fundamentals 254,
  management 119) and NCLEX 1,754. By item type: mcq 2,373, sata 267, case_study 242, cloze 63,
  highlight 57, matrix 37, bowtie 15. Case objects: 43, and every one has its items behind it. 35
  are NCLEX six-screen sets; 8 are Gulf sets, of which `gulf-case-001` to `gulf-case-004` run four
  screens and `gulf-case-005` to `gulf-case-008` run six.
- Where those numbers come from, so they can be re-derived rather than trusted:
  - Batches: count the `batch-*.json` files in `public/bank/`. `index.json` must list every one of
    them; a batch file on disk that `index.json` does not list is not loaded.
  - Items: count the objects in the `items` array across those batch files, deduplicated by item
    `id` - a later batch that repeats an id replaces the earlier item rather than adding to the
    total. Section and track totals come from each item's own `track` and `section`.
  - Case sets: count the objects in the `cases` array. A case set counts per item, never as one
    set: the 43 case objects contribute their items to the bank total, not 43. 43 distinct
    `case_id` values appear on items and all 43 have a case object behind them.
  - Reachability: practice and the mock pool skip any item carrying a `case_id`, because a case
    item only makes sense inside its set. So the Gulf practice pool draws 1,260 of the 1,300
    items and the other 40 are played through the 8 Gulf case sets; the NCLEX practice pool draws
    1,544 of 1,754 and the other 210 are played through its 35 sets. Every item in the bank is
    reachable somewhere, and the totals on Home, Study and the mock screen count all of them.
  - The case library shows only the sets belonging to the selected track, and the line under its
    title is worked out from the sets on screen rather than hard-coded, because the Gulf sets do
    not all run the same number of screens.
  - A case set always runs in the general exam shell, on either track. The SNLE shell is only for
    an all-MCQ Gulf attempt, which is what keeps the simulation four-option single-best-answer.
- Every count on the site comes from one helper, `trackTotal` in `src/App.tsx`: an item is counted
  once, case-study items included, and a case set counts per item, never as one set. Case items
  are drawn into their set, never into a mock or a mixed practice set.
- The Gulf simulation stays frozen at 200 four-option single-best-answer items in two 100-item
  parts; the SNLE shell refuses any other item type.

## Accounts and the gate

- `public/auth/` holds the integration: `ng-auth.js`, `ng-auth.css`, `config.js`, `vendor/supabase.js`,
  plus `public/privacy.html`. `index.html` loads them with four lines after the meta description.
- `public/auth/config.js` carries the Supabase project URL and the **publishable (anon)** key. Those
  are meant to be public and are protected by row level security. There is no service-role key in
  this tree and there must never be one.
- **The gate flag** is `GATE_EVERY_ACTION` in `public/auth/ng-auth.js`, and it is the only thing that
  decides the behaviour:
  - `false` (today) - no gate at all. A signed-out visitor can navigate, switch track, practise, sit
    a mock, open and finish a case set, see the score and review. An account is optional and only
    adds saving progress beyond the device.
  - `true` - the original gate: every interactive element prompts for an account first.
  It stays `false` until the custom domain and the email verification codes are live. Turning it on
  is that one value; nothing else branches on it.
- Email codes are off in `config.js` (`emailCodesEnabled`, `passwordRecoveryEnabled`) until Supabase
  has "Confirm email" on and a mailer set up. The code screen and templates are already in the tree.

## Progress storage

Progress lives in this browser's local storage and is written for every visitor, signed in or not:
`ng.store.v2` (track, answers, mistakes, mock history), `ng.exam.v2` (an exam in progress, so a
reload does not lose a mock) and `ng.result.v2` (the last result, so the score and review survive a
reload). Signing in adds the account on top; it is not required to use anything.

## Structure

    src/            React app: App.tsx (routes, store, counts), Exam.tsx and SnleExam.tsx (the two
                    exam shells), ItemView.tsx (every item type), bank.ts (loading and scoring),
                    Heart3D.tsx and scene/ (the 3D hero), taxonomy.ts (sections and blueprints),
                    pathways*.tsx (the pathway pages and their sources), meta.ts (per-route titles),
                    prerender.tsx (the build-time renderer)
    scripts/        sitemap.mjs (sitemap.xml and robots.txt), prerender.mjs (static HTML per route),
                    route-meta.json (titles the prerenderer writes)
    public/bank/    the question bank, batch files plus index.json
    public/auth/    the accounts integration
    public/models/  3D anatomy models (Human Reference Atlas, CC BY 4.0)
    public/jobs/, public/scholarships/   data feeds owned by the deploy side
    build-zip.sh    produces the deploy artifact

## Routing and the static build

Routes are real paths, not fragments: `/pathways/`, `/pathway/snle/`, `/practice/all/`, always with the
trailing slash, because that is the form a static host serves from a directory and the form the
prerendered files and their canonical links use. `App.tsx` owns
the router (`pathFor`, `parsePath`); `go()` pushes a path with `history.pushState` and the app listens
for `popstate`. A link that still arrives with the old fragment form (`#/pathway/snle`) is moved to
the real path on load by `migrateLegacyHash`, so old shared links keep working.

Two guards depend on this. The exam shells push a history entry on mount and answer `popstate` by
putting the exam's own URL back and asking the exit question, so the back button cannot drop someone
out of a live exam. `ng.exam.v2` in local storage brings a saved exam back after a reload.

`base` in `vite.config.ts` is `/nursegulf/` because the site is served from a subpath on GitHub Pages
and a page at `/nursegulf/pathway/snle` must resolve its assets from `/nursegulf/assets`. Moving to a
custom domain is that one string, plus `BASE` in `scripts/sitemap.mjs` and `BASE` in
`scripts/prerender.mjs`. `index.html` refers to its static files with `%BASE_URL%` for the same reason.

The app is client-rendered, so two pages that have to exist as HTML are prerendered at build time:
`src/prerender.tsx` renders the pathways hub and each pathway page with the same components the app
uses, and `scripts/prerender.mjs` writes `dist/pathways/index.html` and `dist/pathway/<id>/index.html`
with their own title, description and canonical link, then copies the shell to `dist/404.html` so a
deep link is served by the app on GitHub Pages. Titles live in `src/meta.ts` (applied on every route
change) and in `scripts/route-meta.json` (used by the prerenderer); a route with no entry there makes
the prerender step fail loudly rather than ship a page with the wrong title.

Each prerendered page also carries a static navigation bar of real anchors (home, the hub, the four
pathway pages, same labels and order as the hub cards, current page marked `aria-current`). The app's
own header is rendered by JavaScript, so without this a page served with scripts off would be an
island with no internal link for a crawler to follow. It is written into the HTML by
`staticNav()` in `src/prerender.tsx` and styled by the `.pw-snav` rules in `src/pathways.css`; the app
replaces it on load along with the rest of the prerendered body.

One command does the whole build, and it is the one to run anywhere, unattended included:

    npm run build:site      # sitemap, client build, prerender, 404.html
    sh build-zip.sh         # the same, then the deploy zip

`npm run build` alone is not enough for a deploy: it skips the sitemap and the prerendered pages.
On a clean clone it also fails before it starts, with `TS2307: Cannot find module './generated/documents'`
and its siblings, because `typecheck` runs before the bundlers that write `src/generated/`. That is the
script order and not a broken tree - the same eight errors appear on an untouched checkout - so run
`build:site`, which generates first and then checks.

## CV check (`/cv/`)

A visitor pastes a CV or opens a PDF, DOCX or TXT. The page reads it, reports what is missing and
why, and ranks the postings in the feed by how many of the requirements they state appear in the
CV. Two rules hold everywhere in it: a finding names the thing to add, where it goes, and the basis
it rests on; and a posting with no readable requirements is never ranked, only counted.

    src/Cv.tsx                 the page
    src/cv.css                 its styles; every colour and timing is a variable at the top of the file
    src/cv/vocabulary.json     the requirement vocabulary, shared by the build step and the browser
    src/cv/vocab.ts            compiles that vocabulary, plus the specialty clusters
    src/cv/parse.ts            CV text to facts: sections, dates, contact lines, certificates
    src/cv/requirements.ts     destination requirements, each with the authority it comes from
    src/cv/score.ts            findings, and the posting ranking
    src/cv/extract.ts          PDF (pdf.js) and DOCX (mammoth) to text, both loaded on demand
    scripts/cv/build-profile.mjs   builds the requirement data from the feed

### The generated data

`public/cv/profile.json` and `public/cv/req-<CC>.json` are build products, committed so the site
works without a build step. Regenerate them after the feed is refreshed:

    node scripts/cv/build-profile.mjs --country SG,GB

What they hold, and where it comes from:

- `req-<CC>.json` - one record per posting: the vocabulary items its own text asks for, the minimum
  years it states, its specialty cluster. Only postings with readable text get a record.
- `profile.json` - per country, per specialty, how many of those postings mention each item. This is
  the only source of a "N of M postings mention it" line. `min_sample` is the floor below which a
  segment is not quoted at all.

Sources today: Singapore from the MyCareersFuture API (full description, structured
`minimumYearsExperience`, skills), the United Kingdom from NHS Jobs advert pages. Saudi Arabia
publishes no description text in the feed, so `req-SA.json` is deliberately empty and the page says
so instead of ranking on titles. A country with no records produces no frequency claims either.

### What it will not do

- It does not score writing quality, competence, or the chance of being hired. That last one is
  stated in the interface, not only in a comment.
- It does not treat a missing line as likely present. An unreadable PDF is reported as unreadable.
- It does not add a line for a licence the destination board issues (SNB, NMC, SCFHS). Those are
  marked "Before applying", because no CV edit can produce them.
- It does not touch the exam shells, their CSS or their item renderers.

## The heart model is meshopt-compressed: check the names after you re-compress it

`public/models/heart.glb` is meshopt-compressed (EXT_meshopt_compression, float
attributes, no quantization). It is 145-200 KB instead of 675 KB, the geometry is
unchanged, and `Heart3D.tsx` gives GLTFLoader the meshopt decoder before it loads.

The trap: the obvious tool for this is gltfpack, and gltfpack's default output
merges the six structures into one mesh and drops their names. three.js then calls
them `mesh_0` to `mesh_5`. Nothing fails. The build is green, the page loads, the
model draws, and it looks fine at a glance - but `Heart3D.tsx` decides the
right-atrium-wall correction, the muscle tone lift and the valve/cava palette from
the mesh name, so all three silently stop applying and the hero paints a different
heart. It is the worst kind of wrong: the artifact renders, so no check catches it.

If you re-compress the model, do two things. Keep the structure (`-kn -km` with
gltfpack, or use gltf-transform's `meshopt` command, which keeps it by default),
and then prove the names survived by parsing the file with three and printing
`mesh.name` for every mesh - not by looking at the binary, and not by eyeballing
the render. The expected names are right-atrium-wall, ventricular-wall,
tricuspid-valve, superior-vena-cava, pulmonary-trunk, ascending-aorta.

## The drugs stylesheet exists twice, deliberately, until the fragments land

`src/drugs.css` is the source. `public/drugs/drugs.css` is a byte-identical copy that exists because
the 140 documents in `public/drugs` link it relatively and `scripts/drug-shell.mjs` emits nothing
today: it expects `public/drugs/fragments/<id>.html` and builds `dist/drugs` from those. Until the
fragments pass lands and `drug-shell.mjs` runs as a build step, edit both and keep them identical
(`md5sum src/drugs.css public/drugs/drugs.css` must print one hash). After that pass, the copy goes
and the shell owns the stylesheet.

## Fixture data in a screenshot never carries a real person

A screenshot of a queue, a form or an order is read as evidence. If the rows in it carry the
owner's name, a real email address or a real account number, nobody can tell a fixture from a
customer, and the picture is one confirmed order away from a real person getting a free year.

So a fixture row uses an invented name, an address on `example.com`, and a reference that reads
like a reference (`TEST-REF-0001`). It never carries the owner's name or address, and never the
wallet number that buyers send to: that number belongs in the "send it here" card and nowhere
else, least of all in the column where the buyer's own transfer reference goes. The test of a
fixture is that nobody could mistake it for a customer, not that it looks realistic.

When a frame is built from fixtures rather than from the live table, say so in the message that
carries it, in the same sentence as the frame.

## A fix can look unlanded from a warm browser, and it is not the publish

Published and correct, then the page still renders the old behaviour. On 13 December the interview
read card kept drawing the account sentence six times after the publish that removed it, which cost
time twice in one day.

What it was: the previous JS bundle in the browser's HTTP cache. There was no service worker
(`navigator.serviceWorker.getRegistrations()` returned none) and no Cache Storage entries, so
nothing was masking the fetch at that layer - the browser simply reused the bundle it already had
for a URL it had already loaded. Bundle names are content-hashed (`assets/index-DBhLPRb5.js`), so a
new deploy publishes a new name; the HTML that references it is what a warm browser holds, and until
that expires it keeps pointing at the old bundle.

The check that settles it, in this order: fetch the page's HTML cache-busted and read the bundle name
it names, then fetch that bundle cache-busted and grep it for the string the fix added or removed. If
the served bundle does not contain the old string, the deploy landed and the browser is the thing
that is stale. Do not re-publish to "make it take": that spends a publish on a cache, and a second
publish cannot change a bundle the reader is not asking for.

## A hand-run build must re-run the carry first (23 December 2026)

`scripts/carry-before-build.py` maps main's collector files onto this tree's copies - main's
`cv/req-*.json` onto `public/cv/req-*.json`, and the rest of the ownership list - and the build derives
`cv/sets.json` from whatever it finds there. Those tree copies are TRACKED, so `git checkout -- .` puts
the committed, older bytes back.

That is how a build came to derive an index from two-day-old requirement files: the carry ran, a sandbox
restart killed the build, and the next hand-run build began with `git checkout -- .` to clear the debris
of the killed one. The checkout looks like housekeeping and is not: it undoes the carry. The build derived
AU 247 where main holds 218, and the publish's CV gate refused it eight times over - correctly, and at the
cost of a publish that would have closed a one-day difference on /forms/.

The wrapper now runs the carry itself, before any build step, and stops the build if the carry fails. So
the trap is closed at the source. Two things still worth knowing:

* If you run `npm run build:site` by hand instead of `/downloads/build.sh`, you have skipped the carry.
  Run `python3 scripts/carry-before-build.py` first, every time, and especially after a restart.
* A build that derives from a copy the host does not serve is caught by `scripts/check-cv-index-agrees.mjs`
  at publish time. If that gate refuses, read the numbers before assuming the gate is wrong: the index is
  derived, the requirement files are carried, and the disagreement is real until both come from main.

## sitemap-github.xml is served on BOTH hosts on purpose (31 December 2026)

`scripts/sitemap.mjs` writes two files from one route list: `public/sitemap.xml` with the canonical
origin, and `public/sitemap-github.xml` with the mirror origin swapped in and nothing else changed. One
`urlset(origin)` builder called twice, so the two cannot drift - adding a route to `scripts/routes.mjs`
adds it to both, and the trailing-slash rules apply to both identically (the mirror 301s `/pathways` to
`/pathways/`, so an entry without the slash would hand a crawler a redirect).

The mirror copy exists because Google has never fetched the pages.dev sitemap - 72 hours after
submission it still read could-not-fetch with no read date - while it has crawled and indexed
github.io once. A sitemap on the mirror host, submitted under that property, gives it a second set of
URLs to crawl, and every one of those pages declares the pages.dev URL as its canonical, so a crawl of
the mirror discovers the real site.

**It is present on pages.dev too, and that is deliberate.** The publish rsyncs `public/` to both
branches, so `https://nursegulf.pages.dev/sitemap-github.xml` answers as well. It is inert there:
pages.dev's `robots.txt` names only `/sitemap.xml`, nothing links to the mirror file from that host, and
the only submission anywhere is the github.io one in Search Console. Do not "fix" this by excluding the
file from the cf-root sync - that is publisher surgery to hide a file nothing requests - and do not
reference it from a pages.dev page or robots.txt, which is the one change that would make it live in the
wrong place.
