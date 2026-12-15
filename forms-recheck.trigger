# Dispatch signal for forms-recheck.yml. The workflow reads none of it and only watches this path.
dispatched 2026-12-14T03:36:40+02:00 by the 03:00 daily refresh, because the liveness gate refused a publish on this job.
dispatched 2026-12-14T13:25:27+02:00 by the documents swap: the seven publisher-only rows need the forms manifest to stop naming their mirror files, which now have no download.
dispatched 2026-12-14T14:49:37+02:00 by the documents swap: the forms manifest still names four mirror files whose rows are publisher-only, and the previous dispatch commit claimed a trigger change it did not carry.
dispatched 2026-12-14T20:44:01+02:00 by the deploy lane: the last two trigger runs failed on the since-fixed link_only gate and nothing has been dispatched since; this checks the fixed gate and the corrected template under a scheduled-shape run.
dispatched 2026-12-14T20:56:27+02:00 by the deploy lane: exercise the cadence-claim logic under a real run.
dispatched 2026-12-14T20:58:59+02:00 by the deploy lane: re-sweep to see whether the four Prometric rows were a one-run read from the runner.
dispatched 2026-12-14T21:04:54+02:00 by the deploy lane: one run to exercise the not-a-PDF guard and regenerate index.html from the cadence patch.
dispatched 2026-12-14T21:08:57+02:00 by the deploy lane: re-render from the pruned log.
dispatched 2026-12-14T21:15:05+02:00 by the deploy lane: one run to exercise the notice guard.
dispatched 2026-12-14T21:20:37+02:00 by the deploy lane: re-render from the pruned log.
dispatched 2026-12-15T03:34:26+02:00 by the 03:35 daily refresh: the last completed sweep was 19:20:41Z and the page's five-hour claim expired at 01:20:41Z, so the sweep runs before this publish carries the page.
dispatched 2026-12-15T08:04:06+02:00 by the 08:03 morning queue: the 05:23Z slot did not fire and the page crosses its 300-minute cadence at 06:34:52Z, so one sweep keeps github.io honest while the floor lands.
