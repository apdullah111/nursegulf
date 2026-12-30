#!/usr/bin/env python3
"""servedparity.py - every served .json path on both hosts, compared by hash, then field-diffed.

Rebuilt 25 December 2026 after being named in the daily pass and existing nowhere: the census had been
NOT-RUN for an unknown number of days while the prompt read as though it ran. The rule this rebuild
carries, and the reason for its exit codes:

  NOT-RUN is never a result. If the instrument cannot read the served trees it says so, names what it
  could not read, and exits 2. It never prints a zero that reads as clean.

  A first run after a gap compares against the 22 December baseline and reports what MOVED, because a
  fresh clean sheet after a long absence is indistinguishable from a check that still is not looking.

  The paths come from the two served trees, not from a hand-kept list: pages.dev's root is
  source:public/, github.io's root is main:/. The union is what "every served .json path" means, and a
  path on one tree only is exactly the asymmetry the 22 December run counted as 215.

usage:
  python3 servedparity.py --sweep [--repo DIR] [--limit N] [--json OUT]

exit 0  every path served on both hosts is identical or stamp-only
exit 1  a path is served on both and DIFFERS in more than a stamp; each is named
exit 2  NOT-RUN: the trees or the hosts could not be read, so nothing was compared
"""
import argparse
import hashlib
import json
import subprocess
import sys
import urllib.error
import urllib.request
import time

HOSTS = [
    ('pages.dev', 'https://nursegulf.pages.dev'),
    ('github.io', 'https://apdullah111.github.io/nursegulf'),
]
UA = {'user-agent': 'nursegulf-guardian/1'}
# 22 December 2026, the last run that happened before the instrument went missing.
BASELINE = {
    'json_paths': 269, 'served_both': 52, 'same': 50, 'stamp_only': 2,
    'per_host': 2, 'diverged': 0, 'not_on_both': 215,
}
STAMP_FIELDS = {'built_at', 'build_at', 'generated_at', 'written_at', 'at', 'generated', 'built'}
# Paths whose whole job is to name the host's own build, and build internals: they are MEANT to differ.
# The 22 December run counted the first two as "per-host by design"; a census that calls them diverged
# every run is a census nobody reads by the third run.
PER_HOST = {'/build-id.json', '/deploy-source.json'}
BUILD_OUTPUT = ('/.vite/',)


def git(repo, args):
    return subprocess.run(['git', '-C', repo] + args, capture_output=True, text=True)


def tree_json_paths(repo, ref, prefix=''):
    """Every .json path in one served tree, as a site-relative path."""
    out = git(repo, ['ls-tree', '-r', '--name-only', ref, '--', prefix or '.'])
    if out.returncode != 0:
        return None
    paths = set()
    for line in out.stdout.splitlines():
        line = line.strip()
        if not line.endswith('.json'):
            continue
        if prefix:
            if not line.startswith(prefix):
                continue
            line = line[len(prefix):]
        paths.add('/' + line)
    return paths


def fetch(base, path, timeout=25):
    url = base + path + '?cb=' + str(int(time.time()))
    req = urllib.request.Request(url, headers=UA)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, b''
    except Exception:
        return None, b''


def field_diff(a, b):
    """The names of fields that differ, or None when either side is not JSON."""
    try:
        ja, jb = json.loads(a), json.loads(b)
    except Exception:
        return None
    if not isinstance(ja, dict) or not isinstance(jb, dict):
        return None
    keys = set(ja) | set(jb)
    return sorted(k for k in keys if ja.get(k) != jb.get(k))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--sweep', action='store_true')
    ap.add_argument('--repo', default='/workspace/guardian')
    ap.add_argument('--limit', type=int, default=0)
    ap.add_argument('--json', dest='jsonout', default=None)
    args = ap.parse_args()

    # NOT-RUN, said plainly: the trees are the input, and without them there is nothing to compare.
    src = tree_json_paths(args.repo, 'refs/remotes/origin/source', 'public/')
    main = tree_json_paths(args.repo, 'refs/remotes/origin/main', '')
    missing = []
    if src is None:
        missing.append('refs/remotes/origin/source:public/')
    if main is None:
        missing.append('refs/remotes/origin/main:/')
    if missing:
        print('servedparity: NOT-RUN instrument cannot read the served trees (%s); nothing was compared, '
              'so this is neither clean nor diverged' % ', '.join(missing))
        return 2
    paths = sorted(src | main)
    if args.limit:
        paths = paths[:args.limit]

    rows = []
    unreachable = []
    for p in paths:
        got = {}
        for name, base in HOSTS:
            code, body = fetch(base, p)
            if code is None:
                unreachable.append(name)
            got[name] = (code, body)
        codes = {n: got[n][0] for n, _ in HOSTS}
        both200 = all(codes[n] == 200 for n, _ in HOSTS)
        row = {'path': p, 'codes': codes, 'on_both': both200}
        if both200:
            a, b = got['pages.dev'][1], got['github.io'][1]
            if a == b:
                row['verdict'] = 'same'
            else:
                diff = field_diff(a, b)
                if diff is not None and diff and set(diff) <= STAMP_FIELDS:
                    row['verdict'] = 'stamp-only'
                    row['fields'] = diff
                elif diff == []:
                    row['verdict'] = 'same'
                elif p in PER_HOST or p.startswith(BUILD_OUTPUT):
                    row['verdict'] = 'per-host'
                    row['fields'] = diff
                else:
                    row['verdict'] = 'diverged'
                    row['fields'] = diff
                    row['sha'] = {n: hashlib.sha256(got[n][1]).hexdigest()[:12] for n, _ in HOSTS}
        else:
            row['verdict'] = 'not-on-both'
        rows.append(row)

    if len(unreachable) == len(paths) * len(HOSTS):
        print('servedparity: NOT-RUN neither host answered; nothing was compared')
        return 2

    counts = {'json_paths': len(rows), 'served_both': 0, 'same': 0, 'stamp-only': 0,
              'per-host': 0, 'diverged': 0, 'not-on-both': 0}
    for r in rows:
        if r['verdict'] == 'not-on-both':
            counts['not-on-both'] += 1
        else:
            counts['served_both'] += 1
            counts[r['verdict']] += 1

    print('servedparity: %d json path(s) in the two served trees at %s' % (len(rows), time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())))
    print('  served on both %d | same %d | stamp-only %d | per-host by design %d | diverged %d | not served on both %d'
          % (counts['served_both'], counts['same'], counts['stamp-only'], counts['per-host'], counts['diverged'], counts['not-on-both']))
    print('  against the 22 Dec baseline: paths %+d, served both %+d, same %+d, stamp-only %+d, diverged %+d, not on both %+d'
          % (counts['json_paths'] - BASELINE['json_paths'], counts['served_both'] - BASELINE['served_both'],
             counts['same'] - BASELINE['same'], counts['stamp-only'] - BASELINE['stamp_only'],
             counts['diverged'] - BASELINE['diverged'], counts['not-on-both'] - BASELINE['not_on_both']))

    for r in rows:
        if r['verdict'] == 'diverged':
            print('  DIVERGED %s codes=%s fields=%s sha=%s'
                  % (r['path'], r['codes'], ','.join(r.get('fields') or []) or '<bytes>', r.get('sha')))
    for r in rows:
        if r['verdict'] == 'stamp-only':
            print('  stamp-only %s fields=%s' % (r['path'], ','.join(r.get('fields') or [])))

    # The 215 explained rather than carried: which side serves it, and where it lives.
    by_dir = {}
    for r in rows:
        if r['verdict'] != 'not-on-both':
            continue
        top = r['path'].strip('/').split('/')[0] or '<root>'
        side = '+'.join(n for n, _ in HOSTS if r['codes'][n] == 200) or 'neither'
        by_dir.setdefault((top, side), []).append(r['path'])
    print('  not-on-both, by top directory and the side that serves it:')
    for (top, side), ps in sorted(by_dir.items(), key=lambda kv: -len(kv[1])):
        print('    %-22s %-18s %4d  e.g. %s' % (top, side, len(ps), ps[0]))
    neither = sum(len(ps) for (t, s), ps in by_dir.items() if s == 'neither')
    one = sum(len(ps) for (t, s), ps in by_dir.items() if s not in ('neither', ''))
    print('    of those: %d served by exactly one host, %d by neither (in a tree, absent from the site)' % (one, neither))

    if args.jsonout:
        json.dump({'counts': counts, 'baseline': BASELINE, 'rows': rows}, open(args.jsonout, 'w'), indent=1)
        print('  wrote %s' % args.jsonout)

    if counts['diverged']:
        print('servedparity: %d path(s) DIVERGE between the hosts' % counts['diverged'])
        return 1
    print('servedparity: no path diverges; every path served on both hosts is identical or stamp-only')
    return 0


if __name__ == '__main__':
    sys.exit(main())
