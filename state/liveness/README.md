# state/liveness - one stamp per scheduled job

A stamp answers one question: **when did this job last succeed?** Nothing else in the repository
answers it. A workflow's run history does, but reading it needs a token we do not have; the data a
job produces does not, because that is a fact about the data, not about the job.

One file per job, `state/liveness/<workflow>.<job>.json`. It lives in the repository, so it survives
a failed run (the last successful commit still holds it), anything with a clone can read it without a
credential, and it is diffable: "this stopped moving on Tuesday" is visible in history rather than
inferred.

## What a stamp holds

    job                 the workflow and job id, e.g. forms-recheck.recheck
    last_success        UTC time of the last successful run, from the provider's run record
    previous_success    the value last_success held before this write (so "it was dead from X to Y"
                        is readable without a run history, and the checker needs no state file)
    run_id, run_url     the run that wrote it
    head_sha            what the job ran against
    cadence_minutes     how often it is meant to run
    stale_after_minutes twice the cadence plus one slot of slack
    state               the state this job owns, and when that state was last written:
                          file, field, as_of, stale_after_minutes, previous_as_of
    gates               whether a stale stamp refuses a publish

## The two times, and why they are not one field

`last_success` is about the job. `state.as_of` is about the data. One field cannot carry both
meanings, and that is exactly the failure this exists for: a job can succeed every five hours while
the page it owns has not moved since Tuesday. That is a green run that did no work, and every other
reader calls it healthy.

## Who writes it

The job itself, as its **last step**, after the work and after the content commit, through
`scripts/liveness_stamp.py`. Rules the writer keeps:

* it runs on success only, so a job that dies at step five leaves the previous stamp standing, and
  that is the signal;
* it writes and commits on **every** successful run, including a run that changed nothing, because
  the heartbeat is its own reason to commit and must not be folded into "content changed" logic;
* the time is the provider's run timestamp (`created_at` from the Actions API), never the runner's
  clock; if that cannot be read, the step fails and no stamp is written;
* it refuses to stamp when the state it owns cannot be read at all. A job that cannot show its own
  state has not proved it did its work, and "succeeded" would then be the crash-read-as-a-value
  failure with a signature on it. No stamp is written and the previous one stands;
* the commit carries the stamp and nothing else; if the push does not land, the step fails.

## Who reads it

1. `scripts/liveness_gate.py` - the deploy audit's hard refusal. Before a publish, every job with
   `gates: true` must be inside its tolerance on both times. There is no bypass flag: a gate that
   can be muted by a flag gets muted, and this is the one reader whose refusal cannot be accidental.
2. `scripts/liveness_check.py` - read-only, daily. Prints one line when a job crosses its tolerance
   and one when it recovers. Its statuses are STALE, STUCK, MISSING (no stamp at all), UNPROVEN
   (a stamp that cannot show the state it owns), PAUSED, OK. MISSING and UNPROVEN repeat until they
   are fixed, because they are not a crossing but an absent proof. It writes nothing and needs no token; a stamp carries
   `previous_success`, so "it was over the line last time" is derivable without a state file.
3. Whoever is reading the repository, in the diff.

## Tolerance

`stale_after = 2 x cadence + 120 minutes` for cadences under a day, and `1.5 x cadence` for daily
ones. The two worked examples from the design: a five-hourly cron goes stale at twelve hours, a
daily job at thirty-six. Worked against the real case: forms-recheck is five-hourly and its last
success before the break was 2026-12-09T01:11:19Z, so its stamp would have gone stale at 13:11Z on
the 9th - twelve minutes after the run that broke it started.

## Pausing a job on purpose

A paused job and a dead job look identical from outside, so the tolerance is written beside the
cadence in `registry.json`: pausing is an edit someone makes and sees in the diff, not a silence.
Setting `"paused": true` on an entry makes both readers say PAUSED and neither refuses.

## Adding a job

Add it to `registry.json`, add the stamp step to the workflow, and the checker reports it MISSING
(and the gate refuses) until its first successful run writes a stamp. Deleting a stamp file is
therefore a refusal, not a silent pass.

## Not in this registry

`jobs-carry.yml` and `smoke.yml` are push-triggered: they cannot stop being scheduled, and when they
fail the red run is attached to the push that caused it. They have no cadence to judge.

## What actually runs the collectors, as measured on 18 December 2026

Four mechanisms exist that could keep `forms-recheck` and `documents-recheck` alive. One of them does.
Written down because a reader who assumes the cron is doing it will misread every stamp below.

| mechanism | state | evidence |
| --- | --- | --- |
| the collectors' own cron (`17 */4`, `23 */4` since this date) | **fires, but late** | their scheduled runs land 75-77 minutes after the slot, and slots are sometimes skipped entirely: `documents` 04:17Z slot produced a 05:34Z run, and the 08:17Z slot produced nothing |
| `floors.yml` cron | **does not fire** | 7 schedule-triggered runs ever, newest 2026-12-17T23:52:52Z, none since a re-registration on 18 December. Every floors run that exists was started by a push from a collector |
| the mutual supervision in each collector | **runs only when a collector runs** | forms checks documents and documents checks forms as their last step, so a collector that has stopped cannot notice its sibling. The sibling's slot may also fall just *before* the other's bound, which is how a five-hour blind spot appears |
| an hourly task-agent check that runs the floor scripts | **this is the one that dispatches** | it reads both stamps, decides `inside-cadence` or stale by the floor's own rule, and dispatches a stale collector through the trigger push. On 18 December both collectors crossed a 300-minute bound within ten minutes of each other with every in-repo mechanism silent, and this check is what found them |

**So the honest sentence is: the collectors are kept alive by an hourly check outside the repository, not
by their cron, not by the floor, and not by the sibling check.** That is not a defect to be fixed with
another workflow - it is the shape this host gives us, and the bound is sized for it: a crossed bound is
noticed within an hour, which is what 300 minutes was for.

If the hourly check ever stops, nothing in this repository will notice. The evidence for asking the owner
for a token to drive dispatch from outside GitHub is real but it is not urgent: a second working mechanism
would replace a working one, not rescue a broken one. Recorded so the decision is a decision.
