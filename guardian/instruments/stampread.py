#!/usr/bin/env python3
"""stampread.py - read a liveness stamp without ever trusting a local ref.

WHY THIS EXISTS, 18 Dec 2026. At 05:03:15Z a heartbeat reported documents last_success
2026-12-17T23:40:30Z and forms 23:41:39Z, 5h12m and 5h11m stale, and reported the bound as
crossed. The records on main at that moment said 04:53:37Z and 04:53:34Z: both collectors had
run nine minutes earlier. The two numbers published were the previous_success fields of the
newer records, read from a local origin/main that had not moved since 04:52:44Z - the cycle's
multi-refspec fetch returned success and updated nothing, and the same fetch in single-ref
forced form worked seconds later. So a monitor can report a false alarm, and the same bug can
report a false all-clear, which is worse.

WHAT IT DOES DIFFERENTLY. It resolves the tip with ls-remote FIRST, fetches, and then requires
the local ref to equal that tip before it prints anything. If they disagree after one retry it
refuses and exits 3 rather than printing an age. It prints previous_success beside last_success
so a stale copy is visible at a glance, and it names the writer commit and run id.

USAGE: python3 stampread.py [repo]        exit 0 ok, 3 refused (ref could not be verified)
"""
import json
import subprocess
import sys
from datetime import datetime, timezone

REPO = sys.argv[1] if len(sys.argv) > 1 else '/tmp/guardian'
BRANCH = 'main'
FILES = ('forms-recheck.recheck.json', 'documents-recheck.recheck.json')
REGISTRY = 'state/liveness/registry.json'
# The cadence and the staleness bound are the site's own numbers, declared in state/liveness/
# registry.json. They used to be constants here (300 and 360), and on 20 Dec 2026 they disagreed with
# the registry this file was describing - 300 where the registry says stale_after 720 - so a report
# from this instrument carried a bound no other part of the system used. A copy of a rule is a rule
# that falls behind; read it instead.


def run(args):
    return subprocess.run(args, capture_output=True, text=True)


def remote_tip():
    r = run(['git', '-C', REPO, 'ls-remote', 'origin', 'refs/heads/%s' % BRANCH])
    if r.returncode != 0 or not r.stdout.strip():
        return None, (r.stderr.strip() or 'ls-remote returned nothing')[:140]
    return r.stdout.split()[0], None


def fetch():
    return run(['git', '-C', REPO, 'fetch', '--depth=1', 'origin',
                '%s:refs/remotes/origin/%s' % (BRANCH, BRANCH), '--force'])


def local_tip():
    r = run(['git', '-C', REPO, 'rev-parse', 'origin/%s' % BRANCH])
    return r.stdout.strip() if r.returncode == 0 else None


def when(s):
    try:
        return datetime.strptime(str(s), '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=timezone.utc)
    except Exception:
        return None


def main():
    remote, err = remote_tip()
    if err:
        print('stampread: REFUSING - %s' % err)
        return 3
    f = fetch()
    local = local_tip()
    if local != remote:
        fetch()
        local = local_tip()
    if local != remote:
        print('stampread: REFUSING - local origin/%s %s != remote %s; the fetch output was: %s'
              % (BRANCH, (local or '?')[:8], remote[:8], (f.stderr.strip() or '(empty)')[:160]))
        return 3
    print('stampread: origin/%s %s verified against ls-remote (fetch exit %d)'
          % (BRANCH, remote[:8], f.returncode))
    reg = run(['git', '-C', REPO, 'show', 'origin/%s:%s' % (BRANCH, REGISTRY)])
    bounds = {}
    if reg.returncode == 0:
        try:
            for job in json.loads(reg.stdout).get('jobs', []):
                bounds[job['job']] = (job.get('cadence_minutes'), job.get('stale_after_minutes'))
        except Exception:
            bounds = {}
    if not bounds:
        print('stampread: REFUSING - %s unreadable, so the cadence and stale bound would have to be '
              'invented; this instrument does not hold its own copy of them' % REGISTRY)
        return 3
    now = datetime.now(timezone.utc)
    for name in FILES:
        r = run(['git', '-C', REPO, 'show', 'origin/%s:state/liveness/%s' % (BRANCH, name)])
        if r.returncode != 0:
            print('  %-34s UNREADABLE at this ref: %s' % (name, (r.stderr.strip() or 'no output')[:100]))
            continue
        d = json.loads(r.stdout)
        ls, prev = d.get('last_success'), d.get('previous_success')
        t = when(ls)
        age = (now - t).total_seconds() / 60.0 if t else None
        print('  %-34s last_success %s (age %.1f min at %s) previous_success %s written_at %s run_id %s'
              % (name, ls, age if age is not None else -1, now.strftime('%Y-%m-%dT%H:%M:%SZ'),
                 prev, d.get('written_at'), d.get('run_id')))
        if t:
            cadence, stale = bounds.get(name[:-5], (None, None))
            if cadence is None:
                print('  %-34s NOT IN THE REGISTRY - no cadence to hold it to' % '')
                continue
            cad = datetime.fromtimestamp(t.timestamp() + cadence * 60, timezone.utc)
            stale_at = (datetime.fromtimestamp(t.timestamp() + stale * 60, timezone.utc)
                        .strftime('%Y-%m-%dT%H:%M:%SZ') if stale else '-')
            print('  %-34s cadence +%d = %s | stale_after +%s = %s (both from %s)'
                  % ('', cadence, cad.strftime('%Y-%m-%dT%H:%M:%SZ'), stale, stale_at, REGISTRY))
    return 0


if __name__ == '__main__':
    sys.exit(main())
