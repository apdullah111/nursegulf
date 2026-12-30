# cf-root carries no workflows, on purpose

This branch is the tree Cloudflare builds for pages.dev. GitHub never runs CI here; the workflows that
do the work all live on `main` and run from there.

They used to live here too, as five files a generation out of date. A push to this branch starts any
workflow file that is present, so those five were live: `courses-refresh.yml` had only ever run here,
and failed; `forms-recheck.yml`, `documents-recheck.yml` and `courses-refresh.yml` pushed to `main`
with no publish lock, which is the hazard the build's `check-floor-holds` gate refused the cf-root leg
over on 30 December 2026.

Every one of them has a live replacement on `main`: `feeds-refresh.yml` covers courses, events and
scholarships in one dispatch, and `forms-recheck.yml`, `documents-recheck.yml` and `smoke.yml` run
there from `main`'s own copies.

This file exists so the directory is present: `scripts/check-mirror-copies.mjs` refuses a tree whose
`.github/workflows` cannot be read rather than treating it as an empty set, and that refusal is right.
A README is not a workflow, so nothing here can be started by a push.
