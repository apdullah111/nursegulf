#!/usr/bin/env python3
"""Write the liveness stamp for one scheduled job.

A stamp answers one question: when did this job last succeed? It is written by the job itself, as
its last step, after the work and after the content commit, and it is written on every successful
run - a run that changed nothing still writes it, because the heartbeat is its own reason to commit.
Only on success, for every job that reports a heartbeat: a job that dies at step five leaves the
previous stamp standing, and that is the signal.

ONE EXCEPTION, ADDED 2 JANUARY 2027. A job that reports an OUTCOME rather than a heartbeat - the build
and smoke run on source - passes --outcome failure when its work failed, and then the stamp IS written
with last_run.conclusion=failure and last_success carried forward unchanged. Without it a red build is
invisible to every reader: the stamp simply does not move, which is indistinguishable from a quiet
repository, and on 2 January 2027 twelve consecutive red builds went four hours with nothing but an
unread mailbox to show for it.

The time is the provider's run timestamp in UTC, never the runner's clock. The caller passes it with
--timestamp; the workflows read it from the Actions API. If it cannot be read, the step fails and no
stamp is written, because a stamp with the wrong time is worse than no stamp.

The stamp also records the state the job owns - a file and a field inside it - and when that state
was last written. One field cannot carry both meanings: last_success is about the job, state.as_of
is about the data. A job can succeed every five hours while the page it owns has not moved since
Tuesday, and that is the failure this catches.

Contract: state/liveness/README.md. The registry of jobs is state/liveness/registry.json.

    python3 scripts/liveness_stamp.py --job forms-recheck.recheck \
        --timestamp 2026-12-12T06:13:24Z \
        --run-url https://github.com/apdullah111/nursegulf/actions/runs/48940388826 \
        --head-sha 40fde817f2 --commit
"""
import argparse
import glob as globmod
import json
import os
import subprocess
import time
import sys
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_ROOT = os.path.dirname(HERE)


def die(msg):
    print('liveness-stamp: ' + msg, file=sys.stderr)
    raise SystemExit(1)


def load_json(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def parse_utc(s):
    try:
        d = datetime.fromisoformat(str(s).strip().replace('Z', '+00:00'))
    except Exception:
        die('--timestamp %r is not an ISO 8601 time' % (s,))
    if d.tzinfo is None:
        die('--timestamp %r carries no offset; a stamp time is UTC and says so' % (s,))
    return d.astimezone(timezone.utc)


def iso(d):
    return d.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def _last_line(text):
    """The last non-empty line of a git command's stderr, so a failure message says something."""
    lines = [ln for ln in (text or '').strip().splitlines() if ln.strip()]
    return lines[-1].strip() if lines else ''


def git(root, *args, check=True):
    return subprocess.run(['git', '-C', root] + list(args),
                          capture_output=True, text=True, check=check)


def state_witness(root, spec):
    """When was the state this job owns last written? None when the job owns no state."""
    if not spec:
        return None
    field = spec['field']
    allowed = spec.get('stale_after_minutes')
    if spec.get('glob'):
        values = []
        for p in sorted(globmod.glob(os.path.join(root, spec['glob']))):
            try:
                v = load_json(p).get(field)
            except Exception:
                v = None
            if v:
                values.append((v, os.path.relpath(p, root)))
        if not values:
            return dict(file=spec['glob'], field=field, as_of=None, stale_after_minutes=allowed,
                        error='no file matched %s with a %s value' % (spec['glob'], field))
        as_of, rel = min(values) if spec.get('mode', 'oldest') == 'oldest' else max(values)
        return dict(file=rel, field=field, as_of=as_of, stale_after_minutes=allowed)
    path = os.path.join(root, spec['file'])
    try:
        as_of = load_json(path).get(field)
    except Exception as exc:
        return dict(file=spec['file'], field=field, as_of=None, stale_after_minutes=allowed,
                    error='could not read %s: %s' % (spec['file'], exc))
    return dict(file=spec['file'], field=field, as_of=as_of or None, stale_after_minutes=allowed,
                **({} if as_of else {'error': '%s carries no %s' % (spec['file'], field)}))


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--job', required=True, help='workflow.job-id, as named in registry.json')
    ap.add_argument('--timestamp', required=True,
                    help="the provider's run time, UTC (the workflow reads the run's created_at)")
    ap.add_argument('--run-url', default=os.environ.get('NG_RUN_URL', ''))
    ap.add_argument('--run-id', default=os.environ.get('GITHUB_RUN_ID', ''))
    ap.add_argument('--head-sha', default=os.environ.get('GITHUB_SHA', ''))
    ap.add_argument('--root', default=DEFAULT_ROOT)
    ap.add_argument('--gate', action='append', default=[], metavar='NAME@REF',
                    help='a gate this run executed and passed, and the ref it graded; '
                         'repeatable. Recorded as gates_run so the stamp says what ran '
                         'rather than only whether the stamp itself gates.')
    ap.add_argument('--dispatch', choices=['pushed', 'failed'],
                    help="for publish.publish only: whether this publish's refresh dispatch "
                         "reached main. Additive field, added 17 December 2026, because the "
                         "stamp used to carry a dispatch instant even when the push failed.")
    ap.add_argument('--commit', action='store_true',
                    help='commit and push the stamp; the step fails if it does not land')
    ap.add_argument('--outcome', choices=['success', 'failure'], default='success',
                    help='what this run concluded. success advances last_success. failure records '
                         'the run WITHOUT advancing last_success, so a red build is a fact in the '
                         'stamp rather than an absence the reader has to infer (2 January 2027).')
    ap.add_argument('--dry-run', action='store_true', help='print the stamp, write and commit nothing')
    ap.add_argument('--push-url', default=os.environ.get('NG_PUSH_URL') or 'origin',
                    help='the remote the stamp is pushed to. Default origin, which is right inside a '
                         'workflow where the checkout carries a token; the deploy box sets this to '
                         'the ssh url, because its origin is https and has no credentials - which is '
                         'why the publish stamp failed eight times running on 13 December')
    args = ap.parse_args()

    root = os.path.abspath(args.root)
    reg_path = os.path.join(root, 'state', 'liveness', 'registry.json')
    if not os.path.exists(reg_path):
        die('no %s; the registry is what says which jobs exist' % reg_path)
    registry = load_json(reg_path)
    entries = {e['job']: e for e in registry.get('jobs', [])}
    if args.job not in entries:
        die('%r is not in the registry; a job name that is not registered would write a stamp '
            'nothing reads, which is the same silence as no stamp' % args.job)
    entry = entries[args.job]

    ts = parse_utc(args.timestamp)
    now = datetime.now(timezone.utc)
    if (ts - now).total_seconds() > 300:
        die('the run timestamp %s is in the future; refusing to stamp it' % iso(ts))

    out_path = os.path.join(root, 'state', 'liveness', args.job + '.json')
    previous = None
    if os.path.exists(out_path):
        try:
            previous = load_json(out_path)
        except Exception:
            previous = None

    failed = args.outcome == 'failure'
    witness = state_witness(root, entry.get('state'))
    # A job that cannot show the state it owns has not proved it did its work, and a stamp saying
    # "succeeded" would be the crash-read-as-a-value failure with a signature on it: an empty or
    # unreadable value consumed as a clean result. So this step fails, no stamp is written, and the
    # previous stamp stands - which is what a dead job looks like to the checker and the gate.
    if entry.get('state') and not (witness or {}).get('as_of') and not failed:
        die('the state this job owns cannot be read (%s); no stamp written. %s'
            % (witness.get('file') if witness else 'no state spec',
               (witness or {}).get('error') or 'it carries no value'))
    last_run = dict(conclusion=args.outcome, at=iso(ts), run_id=args.run_id or None,
                    run_url=args.run_url or None, head_sha=args.head_sha or None)
    stamp = dict(
        job=args.job,
        workflow=entry.get('workflow'),
        # A FAILED RUN IS NOT A SUCCESS AND MUST NOT MOVE last_success. It is written anyway, because
        # the alternative is that a red build leaves the previous stamp standing and reads as an old
        # success - which is exactly how nine red runs went unnoticed on 2 January 2027. last_success
        # carries the previous value forward unchanged (null if there has never been one, which is how
        # "ran and has never passed" stays distinguishable from "never ran" - the latter has no file).
        last_success=((previous or {}).get('last_success') if failed else iso(ts)),
        last_run=last_run,
        previous_success=(previous or {}).get('last_success'),
        run_id=args.run_id or None,
        run_url=args.run_url or None,
        head_sha=args.head_sha or None,
        cadence_minutes=entry.get('cadence_minutes'),
        stale_after_minutes=entry.get('stale_after_minutes'),
        gates=bool(entry.get('gates', True)),
        state=witness,
        written_at=iso(now),
    )
    if args.gate:
        stamp['gates_run'] = [{'name': g.split('@', 1)[0], 'ref': g.split('@', 1)[1],
                               'result': 'pass'} for g in args.gate]
    if args.dispatch:
        stamp['dispatch'] = args.dispatch
    if witness is not None:
        stamp['state']['previous_as_of'] = ((previous or {}).get('state') or {}).get('as_of')

    body = json.dumps(stamp, indent=2, sort_keys=True) + '\n'
    if args.dry_run:
        print(body, end='')
        return

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    tmp = out_path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        f.write(body)
    os.replace(tmp, out_path)
    rel = os.path.relpath(out_path, root)
    if failed:
        print('liveness-stamp: wrote %s (FAILED run at %s; last_success left at %s, state %s)' %
              (rel, stamp['last_run']['at'], stamp['last_success'] or 'never',
               (witness or {}).get('as_of') or 'none'))
    else:
        print('liveness-stamp: wrote %s (%s, state %s)' %
              (rel, stamp['last_success'], (witness or {}).get('as_of') or 'none'))

    if not args.commit:
        return

    who = ['-c', 'user.name=nursegulf liveness bot',
           '-c', 'user.email=liveness-bot@users.noreply.github.com']
    git(root, *who, 'add', '--', rel)
    staged = git(root, 'diff', '--cached', '--quiet', check=False)
    if staged.returncode == 0:
        print('liveness-stamp: nothing staged; the stamp on disk is already in the commit')
        return
    msg = ('liveness: %s FAILED at %s' % (args.job, stamp['last_run']['at']) if failed
           else 'liveness: %s succeeded at %s' % (args.job, stamp['last_success']))
    detail = ['', 'Run: %s' % (stamp['run_url'] or 'unknown'),
              'State this job owns: %s' % (
                  ('%s %s = %s' % (witness['file'], witness['field'], witness['as_of']))
                  if witness and witness.get('as_of') else 'none recorded')]
    git(root, *who, 'commit', '-m', msg + '\n' + '\n'.join(detail))

    # The stamp must land. A green job whose push failed leaves the previous stamp standing, which
    # reads as a dead job - true enough, but only if the run is red so somebody looks.
    # THE RETRY SAYS WHY IT RETRIED (28 December 2026). Until today it printed "attempt N did not
    # push" and nothing else, so the one log line the next person gets names neither the failing
    # command nor its error - and the run that exposed it failed three times in a row with that
    # sentence as the whole evidence. The last line of stderr from the command that failed goes in.
    # EVERY COMMAND IN THIS LOOP CARRIES THE IDENTITY (1 January 2027). `who` was passed to add and
    # commit but not to the pull, so a pull that had to REBASE - which happens only when main moved
    # under the checkout - needed a committer ident and git refused it:
    #   fatal: empty ident name (for <runner@ip-...>) not allowed
    # Three attempts, the same fatal each time, the job red, and the stamp never landed. Every earlier
    # run was green because main had not moved, so the pull fast-forwarded and never asked. It went red
    # at 17:38:25 on 1 January in the minute the floors pushed their own stamps. A command that needs an
    # identity it does not have is the defect, so the flags go on every command here, not just the ones
    # that needed them the day this was written.
    # FIVE ATTEMPTS, AND A BACKOFF BETWEEN THEM (2 January 2027). Three attempts with no pause at all
    # is a thin race against the four other writers that share this minute - the floors, the collectors,
    # the a11y sweep and a person's own commits all push to main, and three pull-rebase-push attempts
    # inside a second are really one attempt written three times. On 37050b46b all three failed and the
    # stamp for that build never landed, while the build itself was green: the previous stamp simply
    # stood, and the run went red on the reporter rather than on the site. So the attempts spread out
    # instead of repeating, and the pause doubles, which is what makes a second attempt different from
    # the first rather than a copy of it.
    BACKOFF = (0, 3, 8, 20, 40)
    for attempt in range(1, len(BACKOFF) + 1):
        pause = BACKOFF[attempt - 1]
        if pause:
            time.sleep(pause)
        pull = git(root, *who, 'pull', '--rebase', '--autostash', args.push_url, 'main', check=False)
        why = ''
        if pull.returncode == 0:
            push = git(root, 'push', args.push_url, 'HEAD:main', check=False)
            if push.returncode == 0:
                print('liveness-stamp: pushed on attempt %d' % attempt)
                return
            why = _last_line(push.stderr) or 'push failed with no output'
        else:
            git(root, 'rebase', '--abort', check=False)
            why = _last_line(pull.stderr) or 'pull --rebase failed with no output'
        print('liveness-stamp: attempt %d did not push (%s); retrying' % (attempt, why), file=sys.stderr)
        # A shallow checkout (actions/checkout fetch-depth 1) has no base to rebase onto, so the
        # next attempt needs ancestry before it can do anything. Deepening is cheap and idempotent.
        git(root, *who, 'fetch', '--deepen=50', args.push_url, 'main', check=False)
    die('the stamp did not reach main after %d attempts; the job is red on purpose' % len(BACKOFF))


if __name__ == '__main__':
    main()
