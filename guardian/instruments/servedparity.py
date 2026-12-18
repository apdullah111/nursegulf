#!/usr/bin/env python3
"""servedparity.py - does the file a visitor downloads from one host match the other host's copy?

WHY THIS EXISTS. A publish has three phases - main assets, main pages, cf-root - and on 18 Dec 2026 the
third died after launching its build, with no push and no error: main carried the new
public/auth/ng-auth.js, cf-root still carried the old one, pages.dev served the old script and every
other gate passed. On 18 Dec at 14:59Z the two hosts were still serving different sign-in scripts -
pages.dev 89,648 B (sha 64695d88d3, the cf-root tree's blob) against github.io 89,932 B (sha
e10d61b877, main's blob) - while both answered 200. A person reading cf-root by hand found the first
one; this is the standing check that finds the next.

WHY IT IS NOT hostparity OR htmlparity. hostparity compares the entry chunk's NAME after normalising
the hash, and the item totals; htmlparity compares the PRERENDERED HTML per route. Neither compares the
BYTES of a served script or feed, which is exactly where the 18 Dec auth divergence lived: the bundle
name can be identical on both hosts while a file the page fetches at sign-in is a week old. The overlap
is deliberate and small - htmlparity already owns the HTML routes (including /forms/, whose only
difference is a per-host asset hash) and hostparity already reads /cv/sets.json's built_at as an
informational content clock - so this list carries neither.

WHAT IT COMPARES. The served bytes of a short list of files the site fetches at runtime, read from each
host's own response, never from a branch and never from a note:

  /auth/ng-auth.js          the sign-in script. The 18 Dec file. Exact bytes.
  /auth/ng-auth.css         exact bytes; a control that has agreed every run so far.
  /interview/bank.json      exact bytes. It is the strongest control in the list: the branch trees
                            disagree (main's copy is stripped of the answer key, cf-root's carries
                            `correct` on all 245 items) and the two SERVED copies agree at 0 of 245,
                            because each build strips it. A tree reading here is not a served reading.
  /courses/index.json       compared as JSON with `build_at` masked. That key is the build's own clock
                            and differs per host by definition; `generated_at`, the collector's clock,
                            is NOT masked, so a feed one host failed to carry still shows.
  /documents/manifest.json  same JSON rule.

Every JSON comparison masks exactly two keys, `build_at` and `built_at`, named here so the mask can be
argued with. Nothing else in a JSON file is normalised.

A DIVERGENCE IS A READING, NOT A FINDING (main, 18 Dec 16:55 Cairo). A publish serves one host before
the other, so a divergence seen once is normal and brief. It is recorded with the minute it was first
seen and the pair of hashes, and it becomes CONFIRMED only when a later run sees the SAME pair at least
ten minutes later - the same subject over time, because two readings ten minutes apart that are about
different bytes are not persistence. A file whose bytes move takes a fresh first_seen; a file that
agrees again clears its entry.

WHAT IT DOES NOT COVER: whether the served content is CORRECT, only whether the two hosts agree; the
reverse direction (a cf-root change main never received); and /cv/sets.json, whose built_at is a
documented content clock on github.io. src/App.tsx is not in the list and cannot be: main carries no
such file and it is never served.

Usage: python3 servedparity.py [repo]   exit 0 all same; 1 a CONFIRMED divergence;
                                        3 NOT-RUN (a fetch failed or answered non-200).
"""
import hashlib
import json
import os
import subprocess
import sys
import urllib.request
from datetime import datetime, timezone

REPO = sys.argv[1] if len(sys.argv) > 1 else (
    '/tmp/guardian' if os.path.isdir('/tmp/guardian/.git') else '/tmp/ngrepo')
# State lives outside the repo, the way dmca.py and hostparity.py keep theirs: a state file written into
# guardian/ would be an untracked file in the tree a publish walks. If /tmp does not survive to the next
# cycle the clock restarts, which delays a finding and never invents one.
STATE = os.environ.get('SERVEDPARITY_STATE', '/tmp/ng/uptime/served-parity-state.json')
MIN_PROMOTE_MINUTES = 10
UA = {'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15'}
HOSTS = (('pages.dev', 'https://nursegulf.pages.dev'),
         ('github.io', 'https://apdullah111.github.io/nursegulf'))
# path, tree path on main, tree path on cf-root, kind ('raw' or 'json')
FILES = [
    ('/auth/ng-auth.js',         'auth/ng-auth.js',            'public/auth/ng-auth.js',         'raw'),
    ('/auth/ng-auth.css',        'auth/ng-auth.css',           'public/auth/ng-auth.css',        'raw'),
    ('/interview/bank.json',     'interview/bank.json',        'public/interview/bank.json',     'raw'),
    ('/courses/index.json',      'courses/index.json',         'public/courses/index.json',      'json'),
    ('/documents/manifest.json', 'documents/manifest.json',    'public/documents/manifest.json', 'json'),
]
CLOCK_KEYS = ('build_at', 'built_at')


def fetch(url):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=25) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, b''
    except Exception as e:
        return 0, str(e).encode()


def normalise(body, kind):
    """The bytes a comparison is about: JSON with the build clock masked, everything else as served."""
    if kind != 'json':
        return body
    try:
        doc = json.loads(body)
    except Exception:
        return body  # unparseable is compared as bytes, and will show as a divergence, not a crash
    if isinstance(doc, dict):
        for k in CLOCK_KEYS:
            doc.pop(k, None)
    return json.dumps(doc, sort_keys=True, separators=(',', ':')).encode()


def tree_sha(repo, ref, path):
    r = subprocess.run(['git', '-C', repo, 'show', '%s:%s' % (ref, path)], capture_output=True)
    if r.returncode != 0:
        return '-'
    return hashlib.sha256(r.stdout).hexdigest()[:10]


def main():
    now = datetime.now(timezone.utc)
    stamp = now.strftime('%Y-%m-%dT%H:%M:%SZ')
    state = {}
    if os.path.exists(STATE):
        try:
            state = json.load(open(STATE))
        except Exception:
            state = {}

    print('served parity, %d files, %s' % (len(FILES), stamp))
    confirmed = []
    notrun = []
    tree_missing = False
    new_state = {}
    for path, mpath, cpath, kind in FILES:
        got = {}
        for host, base in HOSTS:
            code, body = fetch(base + path)
            got[host] = (code, body)
        bad = [h for h, (c, b) in got.items() if c != 200]
        if bad:
            # a file that answered non-200 on either host is a reading that could not be taken
            line = '  %-26s NOT-RUN    %s answered %s' % (
                path, ' and '.join(bad), ' and '.join(str(got[h][0]) for h in bad))
            print(line)
            notrun.append(path)
            if path in state:
                new_state[path] = state[path]
            continue
        ph = hashlib.sha256(normalise(got['pages.dev'][1], kind)).hexdigest()
        gh = hashlib.sha256(normalise(got['github.io'][1], kind)).hexdigest()
        same = ph == gh
        tm, tc = tree_sha(REPO, 'origin/main', mpath), tree_sha(REPO, 'origin/cf-root', cpath)
        if '-' in (tm, tc):
            tree_missing = True
        verdict = 'SAME    ' if same else 'DIVERGED'
        print('  %-26s %s pages.dev %s github.io %s  (tree main %s cf-root %s)' % (
            path, verdict, ph[:10], gh[:10], tm, tc))
        if same:
            state.pop(path, None)
            continue
        prev = state.get(path) or {}
        same_subject = (prev.get('pages_dev') == ph and prev.get('github_io') == gh)
        first = prev.get('first_seen') if same_subject else None
        if not first:
            first = stamp
        new_state[path] = {'pages_dev': ph, 'github_io': gh, 'first_seen': first,
                           'kind': 'DIVERGED', 'path': path}
        if same_subject:
            seen = datetime.strptime(first, '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=timezone.utc)
            age = (now - seen).total_seconds() / 60.0
            if age >= MIN_PROMOTE_MINUTES:
                confirmed.append((path, first, age, ph, gh))
    try:
        os.makedirs(os.path.dirname(STATE), exist_ok=True)
        with open(STATE, 'w') as f:
            json.dump(new_state, f, indent=1, sort_keys=True)
    except Exception as e:
        print('  WARNING: state not written (%s); a divergence will not be remembered' % e)
    if tree_missing:
        # a branch-less clone has no tree to show, and a bare dash would read as "the file is absent"
        print('  tree - means that branch is not in this clone: the tree is context and never decides '
              'a verdict, so this run compared the served bytes only')
    for path, first, age, ph, gh in confirmed:
        print('  CONFIRMED DIVERGENCE: %s has served different bytes since %s (%.1f minutes), '
              'pages.dev %s github.io %s' % (path, first, age, ph[:10], gh[:10]))
    if notrun:
        print('  NOT-RUN for %d file(s): %s - those comparisons were not taken, so this run does not '
              'say they agree.' % (len(notrun), ', '.join(notrun)))
    if confirmed:
        return 1
    if notrun and len(notrun) == len(FILES):
        return 3
    return 0


if __name__ == '__main__':
    sys.exit(main())
