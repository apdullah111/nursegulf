#!/usr/bin/env python3
"""Read every liveness stamp and say which jobs have stopped.

Read-only by design: it reads state/liveness/*.json, compares the times against the tolerances the
stamps carry, and prints. It writes nothing. Run it anywhere with a clone. With GH_TOKEN or
GITHUB_TOKEN set it can also ask GitHub why a stale job's workflow is not running it; without one it
prints that the scheduler was not read rather than guessing, which is the honest answer for a hand run
and is why liveness.yml hands the step its token.

Two conditions per job:

  STALE   the job has not succeeded within its tolerance. Something stopped it - the cron stopped
          firing, the job started failing, or its push stopped landing.

          STALE IS NOT ONE FACT AND MUST NOT BE REPORTED AS ONE. On 21 December 2026 this gate went
          red every cycle on liveness-check: its stamp was 1,513.9 minutes old against a 1,500-minute
          bound, while the workflow was active, its cron was 40 6 * * *, and GitHub was firing it six
          to eleven hours after the cron minute. The collector had not stopped; the scheduler was
          late. One word for both is the same fault as a check date on a file nobody could open - a
          status standing in for a fact it never measured. So when a stale job names a workflow in
          the registry, this asks the workflow what it has done since the job last succeeded:

            SCHEDULER LATE   active workflow, no run since the last success: the fire is not delivered
            STOPPED          the workflow is disabled or has no runs: nothing will deliver it
            NOT STAMPING     a run started after the last success and concluded: the job ran and did
                             not stamp, which is a fault in the job
            RUNNING LATE     a run started after the last success and has not concluded yet

          --self-test proves all four against a stubbed API, including the case that made the old
          gate useless: a healthy job whose scheduler is late must not read as a stopped collector.
  RED     the job's last run concluded failure, and the stamp says so. Reported on every read until
          a run passes, because the state is red until it is not. A stamp with last_success: null and
          a failed last_run is RED, not MISSING: it has run, and it has never passed.

  UNPAIRED        the stamp does not record the newest completed run of its own workflow. Independent
          of age, so a stamp that stopped landing is caught on the next build rather than a week later
          when the staleness bound expires. Only for entries that declare pair_with_runs.
  (The pairing is only checked where a token exists - liveness.yml. A hand run without one prints a
  single footer line saying so and never a row, because a line that is always there and never means
  anything is the wallpaper this file exists to avoid.)

  STUCK   the job is succeeding, but the state it owns has not moved within its own tolerance. The
          sharper failure: a green run that did no work reads as healthy to every other reader.
          forms-recheck on 12 December was this - green at 06:13Z, and forms/state.json still said
          10 December.

Each is reported once when it crosses and once when it recovers. There is no state file: a stamp
carries previous_success and state.previous_as_of, so "it was over the line one interval ago" is
computable from the stamps alone, and the checker cannot drift out of step with its own memory.

    python3 scripts/liveness_check.py            # findings only
    python3 scripts/liveness_check.py --all      # every job, with its ages
    python3 scripts/liveness_check.py --strict   # exit 1 when a job has newly crossed
"""
import argparse
import glob as globmod
import json
import re
import os
import sys
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_ROOT = os.path.dirname(HERE)


def load_json(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def parse(s):
    if not s:
        return None
    try:
        d = datetime.fromisoformat(str(s).strip().replace('Z', '+00:00'))
    except Exception:
        return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return d.astimezone(timezone.utc)


def hours(minutes):
    return '%.1fh' % (minutes / 60.0)



def _gh(path, token):
    """One GitHub API read. Returns parsed JSON, or raises."""
    import urllib.request
    req = urllib.request.Request('https://api.github.com' + path, headers={
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'nursegulf-liveness-check',
        'Authorization': 'Bearer %s' % token,
    })
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode('utf-8'))


def failed_gate(run_id, repo=None, token=None):
    """The gate a failed run stopped at, or '' when it cannot be read.

    AN ENRICHMENT, NEVER A PREREQUISITE (2 January 2027, main). Every failure path returns '', so the
    RED line prints exactly as it did before this existed. A reader that fails when the API is slow is
    worse than a reader that says less, and the line already answers when, what, which commit and which
    run. This adds the one thing it could not answer: which gate refused.

    The annotation is where the failing step says why, and it is what a person would read by opening the
    run. Its message leads with the gate's own name - "mirror-copies: FAIL the build definition" - so
    that is what is taken. With no annotation, the failing step's name is still better than nothing.
    """
    import os as _os
    repo = repo or _os.environ.get('GITHUB_REPOSITORY') or 'apdullah111/nursegulf'
    token = token or _os.environ.get('GH_TOKEN') or _os.environ.get('GITHUB_TOKEN')
    if not run_id or not token:
        return ''
    try:
        jobs = _gh('/repos/%s/actions/runs/%s/jobs' % (repo, run_id), token).get('jobs') or []
        bad = [j for j in jobs if j.get('conclusion') == 'failure']
        for j in bad:
            anns = _gh('/repos/%s/check-runs/%s/annotations' % (repo, j.get('id')), token)
            for a in (anns if isinstance(anns, list) else []):
                msg = (a.get('message') or '').strip()
                title = (a.get('title') or '').strip()
                m = re.match(r'([a-z][a-z0-9-]{2,30}):', msg)
                if m:
                    return m.group(1)
                if title and title != 'failure':
                    return title[:40]
        for j in bad:
            for st in (j.get('steps') or []):
                if st.get('conclusion') == 'failure':
                    return (st.get('name') or '').strip()[:40]
    except Exception:
        return ''
    return ''


def red_note(last_run, stamp, gate=None):
    """The RED line's words. One line, because the whole value is that one line answers the question."""
    return ('the last run of this job failed at %s (sha %s, run %s)%s; last success %s'
            % (last_run.get('at') or 'unrecorded',
               (last_run.get('head_sha') or 'unrecorded')[:12],
               last_run.get('run_url') or 'unrecorded',
               (' at gate %s' % gate) if gate else '',
               (stamp or {}).get('last_success') or 'never'))


def pairing_fact(stamp, runs):
    """Does the stamp record the newest completed run of its own workflow?

    Returns (verdict, detail): 'paired', 'unpaired', or 'unknown' when the API gave nothing to compare.

    WHY THIS EXISTS, AND WHY IT IS NOT AN AGE CHECK (2 January 2027, main). build-and-smoke's
    stale_after is a week on purpose - smoke.yml is push-triggered, so a tight bound would fire on
    every quiet weekend until the column stopped being read. But that means a stamp that silently
    stopped landing would take a week to surface, and a week of a blind loop is exactly what this
    file exists to prevent. A pairing check is independent of cadence: the newest completed run must
    be the run the stamp names, with the conclusion the stamp records. A build that runs and is not
    stamped shows up on the very next build rather than seven days later.

    It compares two things and says which two: the run id the stamp carries against the newest
    completed run's id, and then the conclusion against the one recorded. A stamp with no run id is
    unpaired rather than unknown - it has a last_run and it cannot name it, which is the failure the
    comparison is for, not a limitation of the reader.
    """
    last_run = (stamp or {}).get('last_run') or {}
    if not runs:
        return 'unknown', 'the API returned no completed run of this workflow to pair against'
    newest = runs[0]
    rid = str(newest.get('id') or '')
    rec = str(last_run.get('run_id') or '')
    if not rec:
        return 'unpaired', ('the stamp records no run id, and the newest completed run is %s (%s, %s)'
                            % (rid, newest.get('conclusion'), newest.get('created_at')))
    if rid != rec:
        return 'unpaired', ('the newest completed run is %s (%s, %s) and the stamp records run %s (%s)'
                            % (rid, newest.get('conclusion'), newest.get('created_at'),
                               rec, last_run.get('conclusion') or 'no conclusion'))
    if (newest.get('conclusion') or '') != (last_run.get('conclusion') or ''):
        return 'unpaired', ('run %s concluded %s and the stamp records %s'
                            % (rid, newest.get('conclusion'), last_run.get('conclusion')))
    return 'paired', ('the newest completed run (%s, %s) is the one the stamp records'
                      % (rid, newest.get('conclusion')))


def pairing_runs(workflow, branch='source', repo=None, token=None, limit=5):
    """The newest completed runs of a workflow on a branch, newest first. [] when it cannot be read."""
    import os as _os
    repo = repo or _os.environ.get('GITHUB_REPOSITORY') or 'apdullah111/nursegulf'
    token = token or _os.environ.get('GH_TOKEN') or _os.environ.get('GITHUB_TOKEN')
    if not workflow or not token:
        return []
    try:
        got = _gh('/repos/%s/actions/workflows/%s/runs?branch=%s&per_page=%d'
                  % (repo, workflow, branch, limit), token).get('workflow_runs') or []
    except Exception:
        return []
    done = [r for r in got if r.get('status') == 'completed']
    # THE ORDER IS READ FROM created_at, NOT TAKEN FROM THE API. GitHub returns this list newest-first
    # today, and the whole pairing check rests on runs[0] being the newest, so the assumption is removed
    # here rather than trusted: an ordering change would otherwise present as a pairing bug - UNPAIRED
    # firing on a stamp that is correctly paired - and cost an afternoon to trace back to the API. A run
    # with no readable created_at sorts last rather than first, so a missing field can never promote
    # itself into the comparison.
    done.sort(key=lambda r: parse(r.get('created_at')) or datetime.min.replace(tzinfo=timezone.utc),
              reverse=True)
    return done


def scheduler_fact(workflow, since, repo=None, token=None):
    """What the workflow itself has done since the job last succeeded.

    Returns (verdict, detail). Verdicts: 'scheduler-late', 'stopped', 'not-stamping', 'running',
    'unknown'. A late scheduler and a stopped collector need different people to do different things.
    """
    import os as _os
    repo = repo or _os.environ.get('GITHUB_REPOSITORY') or 'apdullah111/nursegulf'
    token = token or _os.environ.get('GH_TOKEN') or _os.environ.get('GITHUB_TOKEN')
    if not workflow or not token:
        return 'unknown', 'the scheduler was not read (%s)' % (
            'no workflow named in the registry' if not workflow else 'no token in this run')
    try:
        wf = _gh('/repos/%s/actions/workflows/%s' % (repo, workflow), token)
        state = wf.get('state')
        runs = _gh('/repos/%s/actions/workflows/%s/runs?per_page=10' % (repo, workflow), token)
    except Exception as e:
        return 'unknown', 'the scheduler could not be read: %s' % e
    wf_runs = runs.get('workflow_runs') or []
    # THE RUN THAT IS ASKING IS NOT EVIDENCE ABOUT THE SCHEDULER. When this checker judges its own job,
    # its own run is in flight at that moment; without this line it would read as RUNNING LATE on every
    # run - a false red on the one run that is about to write the stamp, and a false one every day. The
    # id can only match when the job judged is this workflow, so nothing changes for any other job.
    own = _os.environ.get('GITHUB_RUN_ID')
    if own:
        wf_runs = [r for r in wf_runs if str(r.get('id')) != str(own)]
    if state != 'active' or not wf_runs:
        return 'stopped', ('the workflow %s is %s and has %d recorded run(s): nothing is delivering it'
                           % (workflow, state, len(wf_runs)))
    after = [r for r in wf_runs if (parse(r.get('created_at')) or since) > since]
    if not after:
        last = parse(wf_runs[0].get('created_at'))
        lag = (since - last).total_seconds() / 60.0 if last else None
        return 'scheduler-late', ('the workflow %s is active; its last run started %s%s and no run has '
                                  'started since the job last succeeded - the fire has not been delivered'
                                  % (workflow, wf_runs[0].get('created_at'),
                                     '' if lag is None else ' (%.0f minutes before the last success)' % lag))
    done = [r for r in after if r.get('status') == 'completed']
    if not done:
        return 'running', ('the workflow %s has a run in flight since the last success (%s)'
                           % (workflow, after[0].get('created_at')))
    r = done[0]
    return 'not-stamping', ('a run of %s started %s and concluded %s after the last success, so the job '
                            'ran and did not write its stamp (%s)'
                            % (workflow, r.get('created_at'), r.get('conclusion'), r.get('html_url')))


def self_test():
    """Every verdict, against a stubbed API. The red case is the one this change exists for."""
    global _gh
    real = _gh
    since = parse('2026-12-20T06:00:00Z')
    cases = [
        ('scheduler-late', dict(state='active'), [dict(created_at='2026-12-19T12:50:00Z', status='completed')]),
        ('stopped', dict(state='disabled_manually'), [dict(created_at='2026-12-19T12:50:00Z', status='completed')]),
        ('stopped', dict(state='active'), []),
        ('not-stamping', dict(state='active'), [dict(created_at='2026-12-21T05:00:00Z', status='completed', conclusion='success', html_url='u')]),
        ('running', dict(state='active'), [dict(created_at='2026-12-21T05:00:00Z', status='in_progress')]),
    ]
    bad = 0
    for want, wf, runs in cases:
        def fake(path, token, wf=wf, runs=runs):
            if path.endswith('/runs?per_page=10'):
                return {'workflow_runs': runs}
            return wf
        _gh = fake
        got, detail = scheduler_fact('liveness.yml', since, repo='x/y', token='t')
        ok = got == want
        print(('ok    ' if ok else 'FAIL  ') + '%-14s -> %s' % (want, got if ok else got + ' (' + detail[:80] + ')'))
        bad += 0 if ok else 1
    _gh = real
    # the control: with no token the fact is unread, and the gate must say so rather than guess
    got, detail = scheduler_fact('liveness.yml', since, repo='x/y', token=None)
    if got == 'unknown':
        print('ok    no token     -> unknown, and the note says the scheduler was not read')
    else:
        print('FAIL  no token     -> %s (must be unknown)' % got)
        bad += 1
    # the case that made the exclusion necessary: the checker's own run in flight must not be read as
    # the scheduler's fault, nor as a job that ran and did not stamp.
    import os as _os2
    prev_own = _os2.environ.get('GITHUB_RUN_ID')
    _os2.environ['GITHUB_RUN_ID'] = '999'
    def fake_own(path, token):
        if path.endswith('/runs?per_page=10'):
            return {'workflow_runs': [dict(id=999, created_at='2026-12-21T05:00:00Z', status='in_progress'),
                                      dict(id=1000, created_at='2026-12-19T12:50:00Z', status='completed')]}
        return dict(state='active')
    _gh = fake_own
    got, detail = scheduler_fact('liveness.yml', since, repo='x/y', token='t')
    _gh = real
    if prev_own is None:
        _os2.environ.pop('GITHUB_RUN_ID', None)
    else:
        _os2.environ['GITHUB_RUN_ID'] = prev_own
    if got == 'scheduler-late':
        print('ok    own run      -> scheduler-late (the run asking is not evidence about the scheduler)')
    else:
        print('FAIL  own run      -> %s (must be scheduler-late)' % got)
        bad += 1
    # THE ENRICHMENT AND ITS CONTROL (2 January 2027, main). The gate name must appear when the run can
    # be asked, and the line must be EXACTLY what it was when it cannot - an enrichment that can fail the
    # reader is worse than a reader that says less.
    def fake_ann(path, token):
        if path.endswith('/jobs'):
            return {'jobs': [dict(id=7, conclusion='failure', steps=[dict(name='build the site', conclusion='failure')])]}
        return [dict(title='build-site-failed', message='mirror-copies: FAIL the build definition (a copy differs)')]
    _gh = fake_ann
    gate = failed_gate('123', repo='x/y', token='t')
    if gate == 'mirror-copies':
        print('ok    gate name    -> mirror-copies, taken from the annotation the run carries')
    else:
        print('FAIL  gate name    -> %r (must be mirror-copies)' % gate)
        bad += 1
    def fake_step(path, token):
        if path.endswith('/jobs'):
            return {'jobs': [dict(id=7, conclusion='failure', steps=[dict(name='build the site', conclusion='failure')])]}
        return []
    _gh = fake_step
    gate2 = failed_gate('123', repo='x/y', token='t')
    if gate2 == 'build the site':
        print('ok    no annotation -> the failing step name, rather than nothing')
    else:
        print('FAIL  no annotation -> %r (must be the failing step name)' % gate2)
        bad += 1
    def fake_dead(path, token):
        raise RuntimeError('the API did not answer')
    _gh = fake_dead
    gate3 = failed_gate('123', repo='x/y', token='t')
    line = red_note(dict(at='2027-01-02T12:14:15Z', head_sha='3fdb671b4c6789ff', run_url='u'), dict(last_success='2027-01-02T11:31:42Z'), gate3)
    want = 'the last run of this job failed at 2027-01-02T12:14:15Z (sha 3fdb671b4c67, run u); last success 2027-01-02T11:31:42Z'
    if gate3 == '' and line == want:
        print('ok    dead API     -> no gate, and the line is word for word what it was before')
    else:
        print('FAIL  dead API     -> %r / %r' % (gate3, line))
        bad += 1
    _gh = real
    line2 = red_note(dict(at='2027-01-02T12:14:15Z', head_sha='3fdb671b4c6789ff', run_url='u'), dict(last_success='2027-01-02T11:31:42Z'), 'mirror-copies')
    if 'at gate mirror-copies;' in line2 and '\n' not in line2:
        print('ok    one line     -> the gate sits in the line, not on a second one')
    else:
        print('FAIL  one line     -> %r' % line2)
        bad += 1
    print('liveness self-test:', 'PASS' if bad == 0 else 'FAIL (%d)' % bad)
    return 0 if bad == 0 else 1

def main():
    if '--self-test' in sys.argv[1:]:
        return self_test()
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--root', default=DEFAULT_ROOT)
    ap.add_argument('--interval-minutes', type=int, default=1440,
                    help='how often this checker itself runs; the "once when it crosses" window')
    ap.add_argument('--now', default=None, help='ISO time to judge at (for testing)')
    ap.add_argument('--all', action='store_true', help='print a line for every job, healthy or not')
    ap.add_argument('--strict', action='store_true', help='exit 1 when a job has newly crossed')
    ap.add_argument('--json', action='store_true')
    ap.add_argument('--self-test', action='store_true',
                    help='prove the four scheduler verdicts against a stubbed API, then exit')
    args = ap.parse_args()

    root = os.path.abspath(args.root)
    now = parse(args.now) if args.now else datetime.now(timezone.utc)
    if now is None:
        print('liveness-check: --now is not a time', file=sys.stderr)
        return 2
    interval = args.interval_minutes

    reg_path = os.path.join(root, 'state', 'liveness', 'registry.json')
    registry = load_json(reg_path) if os.path.exists(reg_path) else {'jobs': []}
    known = {e['job']: e for e in registry.get('jobs', [])}

    stamps = {}
    for p in sorted(globmod.glob(os.path.join(root, 'state', 'liveness', '*.json'))):
        if os.path.basename(p) == 'registry.json':
            continue
        try:
            s = load_json(p)
        except Exception:
            continue
        if s.get('job'):
            stamps[s['job']] = s
    for job in known:
        stamps.setdefault(job, None)

    findings, recoveries, rows = [], [], []
    pairing_unread = []

    def judge(job, entry, stamp):
        # PAUSED IS CHECKED FIRST, and the order is the whole reason this line moved on 2 January 2027:
        # the check used to sit below the MISSING return, so a job paused precisely because it has not
        # run yet was still reported MISSING - the pause did nothing for the one case it was added for.
        # A job paused in the registry is not judged at all until it is unpaused.
        if (entry or {}).get('paused'):
            return ('PAUSED', 'paused in the registry: not judged until it is unpaused', None, False)
        paused = False
        # A FAILED LAST RUN IS A FACT, NOT AN ABSENCE (2 January 2027, main). Every other verdict here
        # is inferred from how long ago the last SUCCESS was, which means a red build is invisible: the
        # stamp simply stops moving, and a stamp that stops moving is indistinguishable from a quiet
        # repository. Twelve consecutive red builds on source sat for four hours that way on 2 January,
        # with the site healthy the whole time - the site being healthy is a different fact from the
        # build being green, and only the publisher ever read the second one. The build workflow now
        # writes last_run.conclusion into its own stamp, so the reader can say RED and name the run.
        #
        # RED IS CHECKED BEFORE MISSING on purpose. A job that has run and always failed carries
        # last_success: null, and calling that MISSING would fold "never ran" and "never passed" into
        # one word - the same fault as a check date standing in for a check.
        last_run = (stamp or {}).get('last_run') or {}
        # THE STAMP MUST RECORD THE NEWEST RUN (2 January 2027, main). Only for entries that declare
        # pair_with_runs: it costs an API call per read, and it is meaningless for a job whose stamp is
        # written by something other than the workflow's own runs. Placed before the age verdicts
        # because it is the sharper fact - a stale-but-paired stamp is healthy, and a fresh-looking
        # stamp that names an older run than the newest is the failure an age bound cannot see.
        if (entry or {}).get('pair_with_runs') and stamp:
            runs = pairing_runs((entry or {}).get('workflow'))
            verdict_pair, pair_why = pairing_fact(stamp, runs)
            if verdict_pair == 'unpaired':
                return ('UNPAIRED', pair_why, True, False)
            if verdict_pair == 'unknown':
                # NOT A FINDING, AND NOT A ROW (2 January 2027, main). A hand run has no token, so this
                # branch is taken by every daily pass; as a finding it would be a line that is always
                # there and never means anything, which is the wallpaper problem in a new suit. The
                # authoritative pairing runs in liveness.yml, which has a token. So the fact is kept and
                # printed once as a footer, the job is still judged on its age below, and it never
                # appears alongside real verdicts.
                pairing_unread.append('%s: %s' % (job, pair_why))
        if last_run.get('conclusion') == 'failure':
            # WHICH GATE REFUSED, when the run can be asked. failed_gate returns '' on every failure
            # path, so an unreadable or slow API costs the enrichment and nothing else.
            gate = failed_gate(last_run.get('run_id'))
            return ('RED', red_note(last_run, stamp, gate), True, False)
        if stamp is None:
            return ('MISSING', 'no stamp yet: this job has not recorded a success since the stamp '
                               'was introduced', None, False)
        last = parse(stamp.get('last_success'))
        if last is None:
            return ('MISSING', 'the stamp carries no readable last_success', None, False)
        tol = stamp.get('stale_after_minutes') or (entry or {}).get('stale_after_minutes') or 720
        age = (now - last).total_seconds() / 60.0
        stale = age > tol
        prev = parse(stamp.get('previous_success'))
        # No previous value means this stamp is the first one the checker has ever seen for the job:
        # nothing has been announced, so anything already over the line is reported now.
        crossed = stale and (prev is None or (age - interval) <= tol)
        recovered = (not stale) and prev is not None and ((now - prev).total_seconds() / 60.0 - interval) > tol

        st = stamp.get('state')
        stuck = stuck_crossed = stuck_recovered = False
        state_note = ''
        if st:
            as_of = parse(st.get('as_of'))
            allowed = st.get('stale_after_minutes') or tol
            if as_of is None:
                # UNPROVEN: the stamp cannot show the state it owns. Same class as MISSING - a
                # value that was empty and got read as a clean result - so it is reported until it
                # is fixed rather than once.
                return ('UNPROVEN', 'the state this job owns cannot be read: %s %s (%s)'
                        % (st.get('file'), st.get('field'),
                           st.get('error') or 'no value recorded'), True, False)
            else:
                sage = (now - as_of).total_seconds() / 60.0
                stuck = sage > allowed
                prev_as_of = parse(st.get('previous_as_of'))
                stuck_crossed = stuck and (prev_as_of is None or (sage - interval) <= allowed)
                stuck_recovered = (not stuck) and prev_as_of is not None and \
                    ((now - prev_as_of).total_seconds() / 60.0 - interval) > allowed
                state_note = '%s %s = %s (%s old; allowed %s)' % (
                    st.get('file'), st.get('field'), st.get('as_of'), hours(sage), hours(allowed))

        if paused:
            return ('PAUSED', 'paused in the registry: %s' % state_note, None, False)
        if stale:
            note = ('last success %s (%s old; tolerance %s, cadence %s)' % (
                stamp.get('last_success'), hours(age), hours(tol),
                hours(stamp.get('cadence_minutes') or 0)))
            wf = (entry or {}).get('workflow')
            if wf and wf.endswith('.yml'):
                verdict, detail = scheduler_fact(wf, last)
                if verdict == 'scheduler-late':
                    return ('SCHEDULER LATE', note + '; ' + detail, crossed, False)
                if verdict == 'stopped':
                    return ('STOPPED', note + '; ' + detail, crossed, False)
                if verdict == 'not-stamping':
                    return ('NOT STAMPING', note + '; ' + detail, crossed, False)
                if verdict == 'running':
                    return ('RUNNING LATE', note + '; ' + detail, crossed, False)
                note += '; ' + detail
            return ('STALE', note, crossed, False)
        if stuck:
            note = ('succeeding (last success %s, %s old) but the state it owns has not moved: %s'
                    % (stamp.get('last_success'), hours(age), state_note))
            return ('STUCK', note, stuck_crossed, False)
        note = 'last success %s (%s old; tolerance %s)' % (
            stamp.get('last_success'), hours(age), hours(tol))
        if state_note:
            note += '; %s' % state_note
        return ('OK', note, False, recovered or stuck_recovered)

    for job in sorted(set(known) | set(stamps)):
        status, note, crossed, recovered = judge(job, known.get(job), stamps.get(job))
        stamp = stamps.get(job) or {}
        row = dict(job=job, status=status, note=note, run_url=stamp.get('run_url'),
                   last_success=stamp.get('last_success'))
        rows.append(row)
        if status in ('STALE', 'STUCK', 'MISSING', 'UNPROVEN', 'RED', 'UNPAIRED'):
            if status in ('MISSING', 'UNPROVEN', 'RED', 'UNPAIRED') or crossed:
                findings.append(row)
        if recovered:
            recoveries.append(row)

    pairing_note = None
    if pairing_unread:
        # One line, once, below everything else - and in --json as its own field rather than as a row.
        pairing_note = ('note: the build-stamp pairing could not be checked here (%s); the authoritative '
                        'check runs in liveness.yml, which carries a token' % '; '.join(pairing_unread))
        if not args.json:
            print(pairing_note)
    if args.json:
        print(json.dumps(dict(now=now.strftime('%Y-%m-%dT%H:%M:%SZ'), interval_minutes=interval,
                              findings=findings, recoveries=recoveries, rows=rows,
                              pairing_not_checked=pairing_note), indent=2))
    else:
        print('liveness: %d stamps read, %d new finding(s), %d recovery(ies), at %s'
              % (len([r for r in rows if r['status'] != 'MISSING']), len(findings),
                 len(recoveries), now.strftime('%Y-%m-%dT%H:%M:%SZ')))
        for r in findings:
            print('%-7s %-36s %s' % (r['status'], r['job'], r['note']))
            if r['run_url']:
                print('%-7s %-36s %s' % ('', '', r['run_url']))
        for r in recoveries:
            print('%-7s %-36s %s' % ('RECOVERED', r['job'], r['note']))
        if args.all:
            for r in rows:
                if r in findings or r in recoveries:
                    continue
                print('%-7s %-36s %s' % (r['status'], r['job'], r['note']))
        if not findings and not recoveries and not args.all:
            print('liveness: nothing crossed and nothing recovered')

    # RED DOES NOT TURN THIS WORKFLOW RED (2 January 2027, main). A red run of the liveness check is
    # a GitHub notification to the owner's mailbox, and a red build must not arrive at him as mail: he
    # is nineteen, this is the sixtieth failure notice of the week, and the point of the stamp was to
    # take the signal away from a mailbox that is already wallpaper. So RED is printed, carried in
    # --json and written to the run summary - which is where the guardian reads it - and it does not
    # refuse anything. It is not a silent pass: it is a verdict routed to a reader, not to a red run.
    # Every other verdict still fails this workflow exactly as before.
    blocking = [f for f in findings if f['status'] not in ('RED', 'UNPAIRED')]
    return 1 if (args.strict and blocking) else 0


if __name__ == '__main__':
    sys.exit(main())
