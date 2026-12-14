# Dispatch signal for documents-recheck.yml. The workflow reads none of it and only watches this path.
dispatched 2026-12-14T03:36:40+02:00 by the 03:00 daily refresh, because the liveness gate refused a publish on this job.
dispatched 2026-12-14T13:39:55+02:00 by the documents swap: the sweep has to be carried to source and cf-root, because the manifest I committed to main by hand reached github.io and not pages.dev.
dispatched 2026-12-14T16:09:32+02:00 by the documents swap B: the seven files are gone from main but cf-root still carries them, and the sweep carry is the only path that reaches cf-root.
