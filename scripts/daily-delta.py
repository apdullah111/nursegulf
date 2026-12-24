#!/usr/bin/env python3
"""How many rows did this sweep add and remove against the feed as it stood a day ago?

Written 24 December 2026 for main's ruling: the 03:00 Cairo refresh must report a daily number, not
the number since the last sweep. Until now every sweep counted against the copy it found, so a fire
at 02:29 Cairo made the 03:00 refresh report thirty-one minutes of change as if it were a day, and on
24 December that number was zero.

The baseline is the feed at the most recent commit to that path before (this run's start - 24 hours).
At a 03:00 Cairo run that is yesterday's 03:00 snapshot exactly, and the deploy lane's cron phase
change (feeds-refresh 29 1,6,11,16,21 * * *) guarantees no sweep of its own sits between the two. On
any other run the same arithmetic is still true and still labelled, so a number can never be read as
a day when it is not one.

A MISSING BASELINE IS NEVER A ZERO. If the day-old copy cannot be read - no commit that old, a
shallow clone, an unreadable blob - this prints that it could not be read, says why, and falls back
to the window since the previous commit to the file, labelled as a window. "No baseline" and
"nothing changed" must never print the same thing.

Usage:
  python3 scripts/daily-delta.py --feed courses/index.json [--feed events/index.json ...]
                                 [--hours 24] [--now 2026-12-24T01:00:00Z] [--repo .]

Exit status is 0 for every report, including one with no baseline: this is a report, not a gate. It
exits 1 only when the feed itself cannot be read, because then there is nothing to report at all.
"""
import argparse
import datetime as dt
import json
import os
import subprocess
import sys

# The list key each feed keeps its rows under. Named per path because the three feeds grew
# separately and renaming a served key is a bigger change than this script needs to make.
ROW_KEYS = {
    'courses/index.json': 'courses',
    'events/index.json': 'events',
    'scholarships/index.json': 'entries',
}
DEFAULT_ROW_KEY = 'entries'


def git(repo, *args):
    return subprocess.run(['git', '-C', repo, *args], capture_output=True, text=True)


def rows_of(doc, path):
    key = ROW_KEYS.get(os.path.basename(os.path.dirname(path)) + '/index.json', DEFAULT_ROW_KEY)
    if key not in doc:
        # Fall back to the only list of dicts carrying an id, so a renamed key reports numbers
        # rather than an exception - but say which key was used.
        for k, v in doc.items():
            if isinstance(v, list) and v and isinstance(v[0], dict) and 'id' in v[0]:
                return {r['id']: r for r in v if isinstance(r, dict) and 'id' in r}, k
        return None, None          # a shape this script cannot count; never an empty set
    return {r['id']: r for r in doc.get(key) or [] if isinstance(r, dict) and 'id' in r}, key


def commit_before(repo, path, when):
    out = git(repo, 'log', '-1', '--before', when, '--format=%H|%cI', '--', path)
    if out.returncode != 0 or not out.stdout.strip():
        return None, None, (out.stderr.strip() or 'no commit to this path before %s' % when)
    sha, _, iso = out.stdout.strip().partition('|')
    return sha, iso, None


def doc_at(repo, sha, path):
    out = git(repo, 'show', '%s:%s' % (sha, path))
    if out.returncode != 0:
        return None, (out.stderr.strip() or 'git show %s:%s failed' % (sha, path))
    try:
        return json.loads(out.stdout), None
    except json.JSONDecodeError as e:
        return None, 'the copy at %s is not JSON: %s' % (sha[:9], e)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--feed', action='append', required=True)
    ap.add_argument('--hours', type=int, default=24)
    ap.add_argument('--now', default=None, help='ISO instant; defaults to this moment in UTC')
    ap.add_argument('--repo', default='.')
    a = ap.parse_args()

    if a.now:
        now = dt.datetime.fromisoformat(a.now.replace('Z', '+00:00'))
    else:
        now = dt.datetime.now(dt.timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=dt.timezone.utc)
    baseline_at = now - dt.timedelta(hours=a.hours)
    when = baseline_at.strftime('%Y-%m-%dT%H:%M:%SZ')

    lines, bad = [], 0
    for path in a.feed:
        try:
            with open(os.path.join(a.repo, path)) as f:
                current = json.load(f)
        except Exception as e:                                   # noqa: BLE001 - report, do not raise
            print('daily %s: could not read this feed at all (%s)' % (path, e))
            bad += 1
            continue
        cur, key = rows_of(current, path)
        if cur is None:
            # THE SAME RULE AS A MISSING BASELINE: an unknown is not a zero. jobs/index.json nests its
            # postings inside countries[] rather than a flat list, and reporting that as "0 rows" would
            # read as "nothing changed" when nothing was counted at all.
            lines.append('daily %s: this feed keeps its rows in a shape this script does not count, so no '
                         'added or removed is reported. This is not zero.' % path)
            continue

        sha, iso, why = commit_before(a.repo, path, when)
        base, base_label, fell_back = None, None, None
        if sha is None:
            fell_back = why or 'no commit to this path before %s' % when
        else:
            doc, err = doc_at(a.repo, sha, path)
            if doc is None:
                fell_back = err
            else:
                base = rows_of(doc, path)[0]
                base_label = '%s (%s)' % (sha[:9], iso)

        if base is None:
            # Fall back to the window this sweep can actually see: the previous committed copy.
            prev_sha, prev_iso, _ = commit_before(a.repo, path, now.strftime('%Y-%m-%dT%H:%M:%SZ'))
            prev = None
            if prev_sha:
                doc, _err = doc_at(a.repo, prev_sha, path)
                if doc is not None:
                    prev = rows_of(doc, path)[0]
            if prev is None:
                lines.append('daily %s: BASELINE UNREADABLE (%s), and the previous copy is unreadable too, '
                             'so nothing can be said about added or removed. This is not zero.'
                             % (path, fell_back))
            else:
                added = sorted(set(cur) - set(prev))
                removed = sorted(set(prev) - set(cur))
                lines.append('daily %s: BASELINE UNREADABLE (%s). Window instead, and it is a WINDOW, '
                             'not a day: +%d added, -%d removed against the copy committed by the previous '
                             'sweep at %s (%d rows then, %d now).'
                             % (path, fell_back, len(added), len(removed), prev_iso, len(prev), len(cur)))
        else:
            added = sorted(set(cur) - set(base))
            removed = sorted(set(base) - set(cur))
            lines.append('daily %s: +%d added, -%d removed against the feed at %s, which is %d hours '
                         'before this run (%d rows then, %d now).'
                         % (path, len(added), len(removed), base_label, a.hours, len(base), len(cur)))
            for i in added[:20]:
                lines.append('  added    %s  %s' % (i, (cur[i].get('title') or cur[i].get('name') or '')[:90]))
            for i in removed[:20]:
                lines.append('  removed  %s  %s' % (i, (base[i].get('title') or base[i].get('name') or '')[:90]))
            if len(added) > 20 or len(removed) > 20:
                lines.append('  (%d more added, %d more removed not listed)'
                             % (max(0, len(added) - 20), max(0, len(removed) - 20)))

    text = '\n'.join(lines)
    print(text)
    summary = os.environ.get('GITHUB_STEP_SUMMARY')
    if summary:
        try:
            with open(summary, 'a') as f:
                f.write('\n### daily delta\n\n```\n%s\n```\n' % text)
        except OSError:
            pass
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
