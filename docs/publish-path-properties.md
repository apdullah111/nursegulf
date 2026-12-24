# Two properties of the publish path that someone will trip over later

Recorded 24 December 2026. Both are facts about the machinery as it stands, not defects
and not to-do items. To be committed next to the ledger-is-on-source-and-not-on-main line
when the ledger writer lands, so the facts about the path sit with the record of the path.

## 1. A scratch deploy tree can prove every push-side behaviour and can never print PUBLISH COMPLETE

`check-hosts-agree.sh` reads `EXPECT_SOURCE` from `/downloads/ng-final/deploy-source.json`,
the real deploy tree. A publisher run given a different tree as its second argument still
publishes that tree's bytes, but its final gate then waits for whatever source the real
deploy tree names.

Seen twice on 24 December:
- 12:10 a scratch run published source 4c751867b and its gate waited for 1487eec77, the
  source named by the real deploy tree at the time. It would have waited forever, and it
  stopped with `PENDING after 165s of waiting (12 reads)`.
- 12:34 the same scratch-tree run completed, because by then the real deploy tree's marker
  named the source the run was publishing.

So: a scratch-tree run is a valid instrument for everything up to and including the two
pushes, and its ending is not evidence about the gate. Read its log for the pushes, not for
PUBLISH COMPLETE.

## 2. The tip check is proved at the pages push by observation, and at the assets push only by inspection

Both pushes run the same comparison against the same `EXPECT_TIP`. What has been observed:

- Pages push, real mover, 24 December 12:42. A collector commit `2281fc068`
  ("liveness: feeds-refresh.refresh-courses succeeded") landed on main between the run's
  assets push and its pages push. The check refused:
  `STOPPED: main moved between the check and the pages push: f725280c4 -> 2281fc068.`
  Nothing was pushed for the pages commit. Log `/tmp/ctl-path1j.log`.
- Assets push: not observed. The window between the publisher reading main and its assets
  push is about 15-20 seconds from launch, and a synthetic mover has to land inside it.
  Attempts 4, 6, 7 and 8 tried and each missed for harness reasons recorded in
  `deploy-ledger.jsonl`'s neighbourhood and in main's record commit `b8126f7cf`.

Do not close the assets-push half with a synthetic push. A push takes about a second, the
window is two to three seconds wide, and the attempt would be a coin flip reported as a
proof. It will be exercised by the next real concurrent commit; record it when it happens.
