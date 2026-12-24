# The "main moved between the check and the pages push" gate

Written 24 December 2026, after the gate refused two publishes in one evening for the same reason.
Main's ruling: do not loosen it and do not teach it about "bots" - teach it about PATHS. This note is
that ruling, the evidence behind it, and one measured complication that the implementation has to answer
before the gate is changed.

## What the gate does now

`deploy/publishers/deploy-publish.sh`, before the pages push:

    STOPPED: main moved between the check and the pages push: 37ebb34ea -> 026052d2f.

Any movement of main between the moment the build read the tree and the moment the pages push lands is a
refusal. The publisher then tells the operator to rebuild from current main and publish again.

## The evidence, two refusals in one evening

- 17:45, /tmp/pub-1745.log: `main moved between the check and the pages push: 7a594c090 -> 85ba301d5`.
  The mover was the forms, liveness and scholarships floors committing collector state within a minute of
  the assets push.
- 19:43, /tmp/pub-1943.log: `main moved between the check and the pages push: 37ebb34ea -> 026052d2f`.
  The same class of mover.

Both times the reconciliation was: tag the publisher's own un-pushed pages commit, reset the deploy tree
to origin/main, run again. No push of an unbuilt tree, no merge, nothing rewritten on a remote. Both
times the retry cost a full rebuild - roughly four minutes.

## The ruling

The gate's real question is not "did main move" but "did main move in a way that makes this build stale".
So: when main moves under the push, look at what the moving commit touched.

- Every changed path outside what the build reads -> the build is still valid; allow the push and say so
  in the log, naming the paths and the reason.
- Any changed path inside what the build reads -> refuse, as it does now.

Paths, not authorship. "A bot committed it" is a fact about who; "the build reads this file" is a fact
about whether the build is stale. The second is checkable, and a rule keyed on authorship would one day
let through a bot commit to a file the build does read - the class of failure this week was made of.

Be conservative in the allow direction: if a changed path is not clearly outside the build's inputs,
refuse. A needless rebuild costs four minutes; a stale build costs an afternoon.

## The complication the implementation has to answer

Applied literally tonight, the rule would have allowed neither refusal. Both movers touched collector
state the build does read: `forms/state.json`, `courses/index.json`, `scholarships/index.json`. They are
not incidental - `deploy/build-inputs.json` carries them into the build tree, and their numbers are
baked into the prerendered pages (the courses page states its own course count in the served HTML).

So the distinction the rule needs is not "read / not read" but "baked into the output / served beside it":

- a path whose content ends up inside the built HTML or the bundle makes the build stale, and a rebuild
  is the only honest answer;
- a path that is merely copied into the output unchanged (a JSON file the page fetches at runtime) does
  not make the build stale, and the carry that follows would deliver it anyway.

Nothing records which paths are which. `deploy/build-inputs.json` declares what the build READS from
another branch, not how each read reaches the output. Until that distinction exists as data, the gate
should keep refusing on any movement - the current behaviour - because the conservative direction is the
one whose failure is a four-minute rebuild rather than a page that describes yesterday's sweep.

Queue position: after the manifest patch, because both touch what the publisher knows about the files it
carries, and doing them in the other order would mean editing the same declarations twice.

## The real risk is livelock, not the four minutes (main, 24 December, after reading the test above)

If the floors commit faster than a build takes, a publisher that refuses on every movement can be
refused indefinitely: every retry sees a new mover and it never gets a window. That is the failure worth
watching for - not a slow publish, a publish that never completes. Watch, do not patch: two more
occurrences and the answer is a frozen ref (build and push against the sha the run started from, accept
that a later sweep supersedes it, and say so in the log). Not built on one night's evidence.

And the four minutes was the wrong cost to weigh. The movers changed data the prerendered pages state in
their own text, so the build WAS stale both times and the refusals were the build catching up, not
overhead. Nothing was wasted.

## The cap (main, 24 December, after the third refusal)

Three refusals tonight - 17:45, 19:43, 21:43 - each reconciled, retried and published clean within
minutes. That is a race, not a lock, so the frozen ref is NOT the default: shipping one routinely would
put the pages a feed behind on normal nights.

What is now the rule: cap the retries at three consecutive refusals in one publish cycle. If a fourth
attempt would be refused, publish against the sha the run started from instead - the dist is already
built from it, so there is no rebuild - and log it in words that cannot be missed:

    PUBLISHED AGAINST THE START SHA: three consecutive attempts were refused by a mover on main.
    The pages will state the previous feed's counts until the next publish, because the build was
    made before <sha>. This is deliberate, not a fault.

Normal nights never reach the cap and behave exactly as they do now. A pathological night completes
instead of hanging, and the line above means the next reader knows the site is deliberately one feed
behind rather than discovering it.

## The durable improvement, if it ever gets built

`reaches_output` per entry in `deploy/build-inputs.json`: baked into the HTML or the bundle, versus
copied into the output and fetched at runtime. That turns the judgement into a fact, which is the method
of 24 December. It is optional. If it is never built, the conservative refusal above is still correct: a
rule that refuses too often costs patience, a rule that allows a stale build costs an afternoon.
