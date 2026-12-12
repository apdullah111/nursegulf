#!/usr/bin/env python3
"""Read every liveness stamp and say which jobs have stopped.

Read-only by design: it reads state/liveness/*.json, compares the times against the tolerances the
stamps carry, and prints. It writes nothing, calls nothing, needs no token. Run it anywhere with a
clone.

Two conditions per job:

  STALE   the job has not succeeded within its tolerance. Something stopped it - the cron stopped
          firing, the job started failing, or its push stopped landing.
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


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--root', default=DEFAULT_ROOT)
    ap.add_argument('--interval-minutes', type=int, default=1440,
                    help='how often this checker itself runs; the "once when it crosses" window')
    ap.add_argument('--now', default=None, help='ISO time to judge at (for testing)')
    ap.add_argument('--all', action='store_true', help='print a line for every job, healthy or not')
    ap.add_argument('--strict', action='store_true', help='exit 1 when a job has newly crossed')
    ap.add_argument('--json', action='store_true')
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

    def judge(job, entry, stamp):
        paused = bool((entry or {}).get('paused'))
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
        if status in ('STALE', 'STUCK', 'MISSING', 'UNPROVEN'):
            if status in ('MISSING', 'UNPROVEN') or crossed:
                findings.append(row)
        if recovered:
            recoveries.append(row)

    if args.json:
        print(json.dumps(dict(now=now.strftime('%Y-%m-%dT%H:%M:%SZ'), interval_minutes=interval,
                              findings=findings, recoveries=recoveries, rows=rows), indent=2))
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

    return 1 if (args.strict and findings) else 0


if __name__ == '__main__':
    sys.exit(main())
