#!/usr/bin/env python3
"""servedparity.py - does the file a visitor downloads from one host match the other host's copy?

WHY THIS EXISTS. A publish has three phases - main assets, main pages, cf-root - and on 18 Dec 2026 the
third died after launching its build, with no push and no error: main carried the new
public/auth/ng-auth.js, cf-root kept the old one, pages.dev served the old script, and every gate that
reads a bundle name, a total or a stamp agreed with itself. Read at 14:59Z that day: pages.dev served
89,648 B (64695d88d3, the cf-root tree's blob) where github.io served 89,932 B (e10d61b877, main's),
both answering 200. A person reading cf-root by hand found the first one; this is the standing check
that finds the next.

WHY IT IS NOT hostparity OR htmlparity. hostparity compares the entry chunk's NAME after normalising
the hash, and the item totals; htmlparity compares the PRERENDERED HTML per route. Neither compares the
BYTES of a served script or feed, which is where the auth divergence lived: a bundle name can be
identical on both hosts while a file the page fetches at sign-in is a day old. The overlap is
deliberate and small - htmlparity owns the HTML routes (including /forms/, whose only cross-host
difference is a per-host asset hash) and hostparity reads /cv/sets.json's built_at as an informational
content clock - so this list carries neither.

WHAT IT COMPARES. The served bytes of a short list of files the site fetches at runtime, read from each
host's own response, never from a branch and never from a note:

  /auth/ng-auth.js          the sign-in script. The 18 Dec file. Exact bytes.
  /auth/ng-auth.css         exact bytes; a control that has agreed every run so far.
  /interview/bank.json      exact bytes, and the reason this instrument reads SERVED bytes rather than
                            trees. On 18 Dec the two trees disagreed on all 245 items - main's copy is
                            stripped of the answer key, cf-root's carries `correct` on every one - while
                            both hosts served 0 of 245, because each build strips it. A tree comparison
                            here would have reported an answer-key leak that does not exist.
  /courses/index.json       compared as JSON with `build_at` masked. That key is the build's own clock
                            and differs per host by definition - on 18 Dec pages.dev said 14:54:36Z and
                            github.io 13 Dec 14:26:54Z while the two files were otherwise identical.
                            `generated_at`, the collector's clock, is NOT masked, so a feed one host
                            failed to carry still shows.
  /documents/manifest.json  same JSON rule.
  /bank/index.json          same JSON rule. Every count printed on /practice/ and the home page comes
                            from this one file, so a host that half-published it tells a reader a
                            different total - the exact shape of the 18 Dec auth failure.

Every JSON comparison masks exactly two keys, `build_at` and `built_at`, named here so the mask can be
argued with. Nothing else in a JSON file is normalised.

THE TREE IS CONTEXT, AND IT IS READ THE ONLY WAY A TIP CAN BE. The branch hash beside each line says
which side of the publish a file belongs to, and it is resolved with ls-remote, fetched explicitly, and
used only when the local ref EQUALS the remote tip. On 18 Dec at 15:04Z this clone still held cf-root
db46e63b while the remote was 1a77c0675, six minutes after deploy had pushed the auth file, and a tree
column read from that ref said DIVERGED about a branch that had already been fixed. A cached ref is a
stale tip wearing a number's clothes; when the refs cannot be made current the column prints `-` and
says so, and the verdict is then taken on the served bytes alone with the slower clock below.

WHAT THE VERDICT NAMES, because a half-publish and a build in flight are not the same finding:

  SAME                      served bytes agree. The entry clears.
  TREE-ONLY-DIFFERS         served bytes agree, trees do not. A build that transforms the file (the
                            bank's answer-key strip) or a publish mid-flight. Informational, never a
                            finding, and it never accumulates.
  DIVERGED                  served bytes differ and so do the trees: the publish moved one side.
                            Promotes to CONFIRMED after 10 minutes of the same pair.
  HOST-LAGS-TREE            served bytes differ while the trees agree: the branch is right and the
                            host's build has not caught up. Promotes after 60 minutes.
  SERVED-DIFFERS-TREE-UNKNOWN  served bytes differ and the refs are not current, so a half-publish
                            cannot be told from a build lag. Promotes after 60 minutes.

A DIVERGENCE IS A READING, NOT A FINDING (main, 18 Dec 16:55 Cairo). A publish serves one host before
the other, so a divergence seen once is normal and brief. The state file keeps the minute it was first
seen and the pair of hashes, and the entry becomes CONFIRMED only when a later run sees the SAME pair
after the verdict's own bound - the same subject over time, because two readings ten minutes apart
about different bytes are not persistence. A pair whose bytes move takes a fresh first minute; a file
that agrees again clears its entry. On 18 Dec the real auth divergence was confirmed at 15:00:29Z and
cleared by 15:04:09Z without anyone touching it, which is what the bounds are for.

WHAT IT DOES NOT COVER: whether the served content is CORRECT, only whether the two hosts agree; the
reverse direction (a cf-root change main never received); any HTML route or the entry chunk's name,
which htmlparity and hostparity own; and /cv/sets.json, excluded because its built_at is a documented
content clock on github.io. src/App.tsx cannot be compared at all: main carries no such file and no
host serves it.

Usage: python3 servedparity.py [repo]       exit 0 all same; 1 a CONFIRMED divergence;
                                            3 NOT-RUN (a fetch failed or answered non-200)
       python3 servedparity.py --self-test  the truth table and both clocks, asserted; exit 1 on FAIL
"""
import hashlib
import json
import os
import subprocess
import sys
import urllib.request
from datetime import datetime, timezone

REPO = next((a for a in sys.argv[1:] if not a.startswith('-')), None) or (
    '/tmp/guardian' if os.path.isdir('/tmp/guardian/.git') else '/tmp/ngrepo')
# State lives outside the repo, the way dmca.py and hostparity.py keep theirs: a state file written into
# guardian/ would be an untracked file in the tree a publish walks. If /tmp does not survive to the next
# cycle the clock restarts, which delays a finding and never invents one.
STATE = os.environ.get('SERVEDPARITY_STATE', '/tmp/ng/uptime/served-parity-state.json')
UA = {'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15'}
HOSTS = (('pages.dev', 'https://nursegulf.pages.dev'),
         ('github.io', 'https://apdullah111.github.io/nursegulf'))
# served path, tree path on main, tree path on cf-root, kind ('raw' or 'json')
FILES = [
    ('/auth/ng-auth.js',         'auth/ng-auth.js',         'public/auth/ng-auth.js',         'raw'),
    ('/auth/ng-auth.css',        'auth/ng-auth.css',        'public/auth/ng-auth.css',        'raw'),
    ('/interview/bank.json',     'interview/bank.json',     'public/interview/bank.json',     'raw'),
    ('/courses/index.json',      'courses/index.json',      'public/courses/index.json',      'json'),
    ('/documents/manifest.json', 'documents/manifest.json', 'public/documents/manifest.json', 'json'),
    ('/bank/index.json',         'bank/index.json',         'public/bank/index.json',         'json'),
]
CLOCK_KEYS = ('build_at', 'built_at')
PROMOTE_MINUTES = {'DIVERGED': 10, 'HOST-LAGS-TREE': 60, 'SERVED-DIFFERS-TREE-UNKNOWN': 60}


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
        return body  # unparseable is compared as bytes, and shows as a divergence rather than a crash
    if isinstance(doc, dict):
        for k in CLOCK_KEYS:
            doc.pop(k, None)
    return json.dumps(doc, sort_keys=True, separators=(',', ':')).encode()


def git(*args):
    return subprocess.run(['git', '-C', REPO] + list(args), capture_output=True)


def current_tips():
    """ls-remote decides what the tips are; the fetch is only how the bytes get here; equality is required."""
    r = git('ls-remote', 'origin', 'refs/heads/main', 'refs/heads/cf-root')
    if r.returncode != 0:
        return None
    tips = {}
    for line in r.stdout.decode().splitlines():
        sha, ref = line.split('\t')
        tips[ref.rsplit('/', 1)[-1]] = sha
    if len(tips) != 2:
        return None
    git('fetch', '-q', '--depth=1', 'origin',
        '+refs/heads/main:refs/remotes/origin/main',
        '+refs/heads/cf-root:refs/remotes/origin/cf-root')
    for b in ('main', 'cf-root'):
        if git('rev-parse', 'origin/' + b).stdout.decode().strip() != tips[b]:
            return None
    return tips


def blob(ref, path):
    r = git('show', '%s:%s' % (ref, path))
    if r.returncode != 0:
        return None
    return hashlib.sha256(r.stdout).hexdigest()


def verdict(served_same, tm, tc):
    """Pure, so --self-test can assert the table without pretending a comparison was taken."""
    if served_same:
        if tm and tc and tm != tc:
            return 'TREE-ONLY-DIFFERS'
        return 'SAME'
    if tm and tc:
        return 'DIVERGED' if tm != tc else 'HOST-LAGS-TREE'
    return 'SERVED-DIFFERS-TREE-UNKNOWN'


def promotes(kind, age_minutes):
    return age_minutes >= PROMOTE_MINUTES.get(kind, 60)


def self_test():
    table = [
        (True,  'aa', 'aa', 'SAME'),
        (True,  'aa', 'bb', 'TREE-ONLY-DIFFERS'),
        (True,  'aa', None, 'SAME'),
        (False, 'aa', 'bb', 'DIVERGED'),
        (False, 'aa', 'aa', 'HOST-LAGS-TREE'),
        (False, None, None, 'SERVED-DIFFERS-TREE-UNKNOWN'),
        (False, 'aa', None, 'SERVED-DIFFERS-TREE-UNKNOWN'),
    ]
    ok = True
    print('truth table (served same, main blob, cf-root blob -> verdict):')
    for served_same, tm, tc, want in table:
        got = verdict(served_same, tm, tc)
        good = got == want
        ok = ok and good
        print('  %-5s %-5s %-5s -> %-27s %s' % (served_same, tm or '-', tc or '-', got,
                                                'ok' if good else 'WRONG, wanted ' + want))
    print('clocks:')
    for kind, ages in (('DIVERGED', (0, 9.9, 10.1)), ('HOST-LAGS-TREE', (30, 59.9, 60.1)),
                       ('SERVED-DIFFERS-TREE-UNKNOWN', (30, 60.1))):
        for age in ages:
            want = age >= PROMOTE_MINUTES[kind]
            got = promotes(kind, age)
            good = got == want
            ok = ok and good
            print('  %-27s at %5.1f min -> %-9s %s' % (kind, age, 'CONFIRMED' if got else 'reading',
                                                       'ok' if good else 'WRONG'))
    print('SELFTEST %s' % ('PASS' if ok else 'FAIL'))
    return 0 if ok else 1


def main():
    now = datetime.now(timezone.utc)
    stamp = now.strftime('%Y-%m-%dT%H:%M:%SZ')
    state = {}
    if os.path.exists(STATE):
        try:
            state = json.load(open(STATE))
        except Exception:
            state = {}

    tips = current_tips()
    if tips:
        print('served parity, %d files, %s  (refs ls-remote-verified: main %s cf-root %s)' % (
            len(FILES), stamp, tips['main'][:10], tips['cf-root'][:10]))
    else:
        print('served parity, %d files, %s  (refs NOT CURRENT: the branches could not be resolved, so the '
              'tree column is blank and a served divergence promotes at 60 minutes, not 10)' % (
                  len(FILES), stamp))

    confirmed = []
    notrun = []
    new_state = {}
    for path, mpath, cpath, kind in FILES:
        got = {}
        for host, base in HOSTS:
            code, body = fetch(base + path)
            got[host] = (code, body)
        bad = [h for h, (c, b) in got.items() if c != 200]
        if bad:
            print('  %-26s NOT-RUN    %s answered %s' % (
                path, ' and '.join(bad), ' and '.join(str(got[h][0]) for h in bad)))
            notrun.append(path)
            if path in state:
                new_state[path] = state[path]
            continue
        ph = hashlib.sha256(normalise(got['pages.dev'][1], kind)).hexdigest()
        gh = hashlib.sha256(normalise(got['github.io'][1], kind)).hexdigest()
        served_same = ph == gh
        tm = blob('origin/main', mpath) if tips else None
        tc = blob('origin/cf-root', cpath) if tips else None
        kind_ = verdict(served_same, tm, tc)
        print('  %-26s %-26s pages.dev %s github.io %s  (tree main %s cf-root %s)' % (
            path, kind_, ph[:10], gh[:10], tm[:10] if tm else '-', tc[:10] if tc else '-'))
        if kind_ in ('SAME', 'TREE-ONLY-DIFFERS'):
            state.pop(path, None)
            continue
        prev = state.get(path) or {}
        same_subject = (prev.get('pages_dev') == ph and prev.get('github_io') == gh)
        first = prev.get('first_seen') if same_subject else None
        if not first:
            first = stamp
        new_state[path] = {'pages_dev': ph, 'github_io': gh, 'first_seen': first, 'kind': kind_,
                           'path': path}
        if same_subject:
            seen = datetime.strptime(first, '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=timezone.utc)
            age = (now - seen).total_seconds() / 60.0
            if promotes(kind_, age):
                confirmed.append((path, kind_, first, age, ph, gh))
    try:
        os.makedirs(os.path.dirname(STATE), exist_ok=True)
        with open(STATE, 'w') as f:
            json.dump(new_state, f, indent=1, sort_keys=True)
    except Exception as e:
        print('  WARNING: state not written (%s); a divergence will not be remembered' % e)
    if not tips:
        print('  tree - means that branch is not current in this clone: the tree is context and never '
              'decides a verdict, so this run compared the served bytes only')
    for path, kind_, first, age, ph, gh in confirmed:
        print('  CONFIRMED %s: %s has served different bytes since %s (%.1f minutes), pages.dev %s '
              'github.io %s' % (kind_, path, first, age, ph[:10], gh[:10]))
    if notrun:
        print('  NOT-RUN for %d file(s): %s - those comparisons were not taken, so this run does not '
              'say they agree.' % (len(notrun), ', '.join(notrun)))
    if confirmed:
        return 1
    if notrun and len(notrun) == len(FILES):
        return 3
    return 0


if __name__ == '__main__':
    sys.exit(self_test() if '--self-test' in sys.argv else main())
