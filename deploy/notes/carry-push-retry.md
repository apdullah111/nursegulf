# The carry's push step needs a bounded retry, because a transient push failure becomes a stale page

Filed 25 December 2026, 04:05 EET, from the deploy lane, at main's request. Do not build at 4am.

## What happened, twice in one night

The push step inside the collectors failed twice on 24-25 December:
- 24 December 15:58:47Z - feeds-refresh.yml's push step failed (reported by the guardian's
  liveness check that evening; both hosts still served identical feed bytes, so nothing was
  reader-visible yet).
- 25 December 01:30:57Z - documents-recheck.yml's carry step (run 51702209193). This one left a
  reader-visible gap: the source carry pushed ad923249c, the step then failed, and the cf-root
  push behind it never ran. pages.dev served documents/manifest.json 35b76a928fe8
  (generated_at 00:14:46Z) while github.io served cbadbf74b41a (01:32:10Z) - the same page,
  77.4 minutes apart, for over an hour.

The second one was caused by the dispatch fix's own failure (missing GH_TOKEN on the carry
step), which is fixed by reverting and will be redone properly. The first was not: it was a
plain push failure with nothing wrong with the content.

## The defect, stated

A carry does two pushes - source, then cf-root - and both sit inside a step whose failure ends
the run. When the first push lands and the second one fails, the two branches are left a
generation apart, and the only thing that closes the gap is the next scheduled run of that
collector. For documents that cadence is four-hourly, so a transient failure becomes up to four
hours of a page that disagrees with its mirror.

A push rejection is the one failure worth retrying: the content is already committed locally,
the remote moved, and a rebase-and-retry almost always lands. A token failure, a missing ref or
a network outage is not, and retrying it only hides the reason.

## The shape of the fix

Inside the carry step, per branch, mirroring what feeds-refresh's feed carries already do:

    for attempt in 1 2 3; do
      if push_out=$(git push origin "HEAD:$branch" 2>&1); then break; fi
      case "$push_out" in
        *rejected*|*non-fast-forward*|*"fetch first"*) ;;   # worth a retry
        *) echo "::error::push to $branch failed for a reason a retry cannot fix"; exit 1 ;;
      esac
      git fetch -q origin "$branch" && git rebase "origin/$branch" || exit 1
      sleep $((attempt * 3))
    done

and - the part that matters more than the retry - carry the SECOND branch even if the first
fails, or fail the step only after both have been attempted, so a source push that succeeded is
never left standing alone. Today's failure mode was the opposite: source went, cf-root did not,
and nothing said so.

Every attempt and every refusal should write a line to the step summary, the way the feed
carries already do, so the next occurrence can be read from the run's metadata.

## The check that proves it

Construct the red case: make the cf-root push fail once (a ref that moved between fetch and
push) and confirm the step retries, lands, and prints the attempt number. Then make it fail with
a token error and confirm the step does not retry and says why. A retry that fires on every
failure is not the fix; it is the same silence with more delay.
