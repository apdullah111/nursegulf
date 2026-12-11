# The publish pipeline, under version control

This is the durable copy of the scripts that build and publish NurseGulf. Until 11 Dec 2026 they
existed only on one sandbox disk (`/downloads/nightly`), which is how three recycled boxes in one
week could have taken the publisher with them.

**The live copy is still `/downloads/nightly`.** Nothing here is executed yet: this directory is a
record, not the runtime. The next step is to make the scripts run from a checkout of this repo so
there is one copy rather than two, and that move has to be done in one go, because a half-switched
pipeline is worse than an unsaved one.

## What runs a publish

    bash /downloads/pubrun.sh <log> "<subject>"

`pubrun.sh` records the source commit and launches `deploy-publish.sh`, which:

1. builds and publishes assets to `main` (`deploy-rsync.sh` + `assets-union.py` +
   `reconcile-orphans.py` + `audit-served.mjs`),
2. waits for the new entry chunk to answer 200, then publishes the HTML,
3. runs `publish-cfroot.sh`, which carries the same commit to the `cf-root` branch that Cloudflare
   builds as pages.dev,
4. probes the served site.

The message on every commit ends with `(source <full-sha>)`, so a served file can be traced to the
commit it was built from.

## The files

| file | what it does |
| --- | --- |
| `deploy-publish.sh` | the publish, phases one to three, with every refusal in it |
| `deploy-rsync.sh` | lays a build into the deploy tree, refusing paths a collector owns |
| `deploy-excludes.txt` | the paths a publish must not touch (collector-owned output) |
| `publish-cfroot.sh` | the pages.dev half: sync source, build with the root path base, push `cf-root` |
| `assets-union.py` | keeps this build's hashed assets and the previous one, so a tab open across a publish still works |
| `reconcile-orphans.py` | deletes a page the build no longer produces, and names it in the log |
| `prune-assets.sh` | drops assets older than one publish cycle |
| `verify-publish.sh`, `check-served.sh`, `check-served-probe.mjs` | served-content checks |
| `collector-supervisor.py` | runs the collectors and reports their runs |
| `push-*-feed-to-main.sh`, `pull-*-state.sh`, `scholarships-sweep.sh` | the collector-side feed writers |
| `retired-ids.txt`, `withdrawn-assets.txt` | the recorded exceptions the guards read |

## The sitemap is generated AND committed

`scripts/sitemap.mjs` writes `public/sitemap.xml` during the build, but the pipeline restores that
file from the committed source copy before publishing, so a sitemap that was generated and never
committed does not ship. On 11 Dec that cost hours: the generator had stopped emitting `.html` drug
URLs, the build wrote the new sitemap every time, and the site kept serving the old one because the
committed copy was stale. If you touch the route table, regenerate and commit `public/sitemap.xml` in
the same change, and do not `git checkout` it before committing.

## Rules that are not obvious from the code

- The publisher commits everything in the working tree. Stash unrelated work first.
- `events/index.json` became publish-owned on 11 Dec; `jobs/*`, `scholarships/*.json` and
  `diplomas/*.json` are still collector-owned and the rsync refuses to write them.
- `forms/` and `documents/` are restored from `main` after the rsync, so a publish cannot undo a
  collector's quarantine.
- Never exercise `publish-cfroot.sh` against `cf-root` to see what it does.
