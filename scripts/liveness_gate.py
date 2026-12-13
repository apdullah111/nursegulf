#!/usr/bin/env python3
"""The deploy audit's hard refusal: a publish does not proceed while a site job is not provably alive.

Run this before a publish builds anything, against the tree the publish will build from, after
fetching origin/main - the stamps land on main, so a stale clone judges an old state.

It refuses, with a non-zero exit, when any job in state/liveness/registry.json that has
"gates": true is:

  * MISSING  - no stamp at all, or a stamp with no readable time. A stamp someone deleted is a
               refusal, not a silent pass.
  * STALE    - its last success is past its tolerance. The job stopped: cron, failure, or a push
               that never landed.
  * STUCK    - it is succeeding, but the state it owns has not moved past its own tolerance. This is
               the forms-recheck case on 12 December: green every five hours, and forms/state.json
               still said 10 December.

There is deliberately no --force and no --warn-only. A gate that can be muted by a flag gets muted,
and this is the one reader whose refusal cannot be accidental. If a job is paused on purpose, pause
it in registry.json with "paused": true and commit that - the pause is then an edit someone makes
and sees, not a silence.

    python3 scripts/liveness_gate.py            # exit 0 proceed, exit 2 refuse
    python3 scripts/liveness_gate.py --json     # the same decision as JSON, for the audit's log
"""
import argparse
import glob as globmod
import json
import os
import sys
from datetime import datetime, timezone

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
    ap.add_argument('--now', default=None, help='ISO time to judge at (for testing)')
    ap.add_argument('--json', action='store_true')
    args = ap.parse_args()

    root = os.path.abspath(args.root)
    now = parse(args.now) if args.now else datetime.now(timezone.utc)

    reg_path = os.path.join(root, 'state', 'liveness', 'registry.json')
    if not os.path.exists(reg_path):
        print('liveness-gate: REFUSED - no state/liveness/registry.json, so nothing can prove a '
              'site job is alive. A publish without that proof is the failure this gate exists for.',
              file=sys.stderr)
        return 2
    registry = load_json(reg_path)
    stamps = {}
    unreadable = []
    for p in sorted(globmod.glob(os.path.join(root, 'state', 'liveness', '*.json'))):
        if os.path.basename(p) == 'registry.json':
            continue
        try:
            s = load_json(p)
        except Exception as e:
            # A stamp file that will not parse used to be skipped in silence, so the job it belongs
            # to then read as MISSING - which is the right refusal for the wrong reason, and it sends
            # whoever is on the publish looking for a job that never ran instead of a file that is
            # broken. The jobs-refresh writer hit exactly this on 13 December with an unquoted null.
            # Held deliberately at a warning for now, decided 13 Dec 2026: this exits 0, so a broken
            # stamp on a job that does not gate stays broken through a green run until someone reads
            # the output. Acceptable while the gating set is small and the publish prints the whole
            # gate result. If it starts being ignored, the answer is to fail on an unparseable stamp
            # for a gating job and warn only for unwatched ones - not to widen the warning.
            unreadable.append('%s (%s)' % (os.path.relpath(p, root), str(e).splitlines()[0][:80]))
            continue
        if s.get('job'):
            stamps[s['job']] = s
    if unreadable:
        print('liveness-gate: WARNING %d stamp file(s) could not be read, so their jobs read as '
              'having no stamp: %s' % (len(unreadable), '; '.join(unreadable)), file=sys.stderr)

    refused, watched, ok = [], [], []

    for entry in registry.get('jobs', []):
        job = entry['job']
        if entry.get('paused'):
            watched.append(dict(job=job, why='paused in the registry'))
            continue
        gates = bool(entry.get('gates', True))
        stamp = stamps.get(job)
        reasons = []
        if stamp is None:
            reasons.append('no stamp: this job has not recorded a success since the stamp was '
                           'introduced')
        else:
            last = parse(stamp.get('last_success'))
            tol = stamp.get('stale_after_minutes') or entry.get('stale_after_minutes') or 720
            if last is None:
                reasons.append('the stamp carries no readable last_success')
            else:
                age = (now - last).total_seconds() / 60.0
                if age > tol:
                    reasons.append('last success %s is %s ago, past its %s tolerance'
                                   % (stamp.get('last_success'), hours(age), hours(tol)))
            st = stamp.get('state')
            if st:
                as_of = parse(st.get('as_of'))
                allowed = st.get('stale_after_minutes') or tol
                if as_of is None:
                    reasons.append('the state it owns (%s %s) cannot be read: %s'
                                   % (st.get('file'), st.get('field'),
                                      st.get('error') or 'no value recorded'))
                else:
                    sage = (now - as_of).total_seconds() / 60.0
                    if sage > allowed:
                        reasons.append('it is succeeding, but the state it owns has not moved: %s '
                                       'still says %s (%s old, past its %s tolerance)'
                                       % (st.get('file'), st.get('as_of'), hours(sage),
                                          hours(allowed)))
        if reasons:
            item = dict(job=job, gates=gates, reasons=reasons,
                        run_url=(stamp or {}).get('run_url'))
            (refused if gates else watched).append(item)
        else:
            ok.append(job)

    decision = dict(now=now.strftime('%Y-%m-%dT%H:%M:%SZ'), proceed=not refused,
                    refused=refused, watched=watched, ok=ok)

    if args.json:
        print(json.dumps(decision, indent=2))
    else:
        for item in refused:
            for r in item['reasons']:
                print('liveness-gate: REFUSED %s - %s' % (item['job'], r), file=sys.stderr)
            if item.get('run_url'):
                print('liveness-gate:          last run %s' % item['run_url'], file=sys.stderr)
        for item in watched:
            for r in item.get('reasons', [item.get('why', '')]):
                print('liveness-gate: WATCH   %s - %s (this job does not gate a publish)'
                      % (item['job'], r), file=sys.stderr)
        if refused:
            print('liveness-gate: publish refused. Repair the job and let it write a stamp, or pause '
                  'it in state/liveness/registry.json with a commit that says why.', file=sys.stderr)
        else:
            print('liveness-gate: PROCEED - %d job(s) inside their tolerance%s'
                  % (len(ok), (', %d watched' % len(watched)) if watched else ''))

    return 2 if refused else 0


if __name__ == '__main__':
    sys.exit(main())
