#!/usr/bin/env python3
"""servedbytes.py - what each host serves for the files a page fetches, compared, every difference named.

WHY THE NAME CHANGED (main, 23 Dec 2026 10:28 Cairo). This was servedparity.py, and on the morning of
23 Dec it printed "served parity, 6 files" and exited 0 while /courses/index.json was diverged
between the hosts on the thing a reader sees: pages.dev served the pre-correction courses feed, 26
AchieveCE rows at half an hour, where github.io served the corrected one, 21 at half an hour and 11
at one. Both statements were true - the divergence was minutes old and had not yet passed the bound
that makes it a finding - and together they read as "the hosts agree". A name that claims more than
the check does is the same defect as a count taken from a subset: accurate about a narrow thing,
misleading about a broad one. So the name now says what is measured, and the LAST line of every run
states how many files differ, whatever the exit code says. Exit 0 means no divergence has outlived
its bound; it does not mean the hosts serve the same thing, and the closing line says so.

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

Usage: python3 servedbytes.py [repo]        exit 0 nothing confirmed; 1 a CONFIRMED divergence;
                                            3 NOT-RUN (a fetch failed or answered non-200)
       python3 servedbytes.py --self-test   the truth table, both clocks and the closing line, asserted;
                                           exit 1 on FAIL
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
STATE = os.environ.get('SERVEDBYTES_STATE') or os.environ.get('SERVEDPARITY_STATE') or (
    '/tmp/ng/uptime/served-parity-state.json')  # the old path is kept: a divergence in flight keeps
                                                # its first_seen across the rename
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
# What a reader would otherwise have to guess, printed on the line itself. A name that reads like
# another file is how a difference gets accepted for hours: "bank" in this list is the INTERVIEW bank,
# and the note says what its difference is.
NOTES = {
    '/interview/bank.json': 'the INTERVIEW bank, 245 items - main strips the answer key, cf-root carries '
                            '`correct` on every item, and both hosts serve the stripped one',
    '/bank/index.json': 'the PRACTICE bank index - every count printed on /practice/ and the home page '
                        'comes from this one file, so a difference here changes what readers are told',
    '/courses/index.json': 'the courses feed - build_at is the build clock and differs per host by design, '
                           'generated_at is the collector clock and is compared',
    '/documents/manifest.json': 'the documents manifest - its counts are what /documents/ claims',
    '/auth/ng-auth.js': 'the sign-in script - the file that was stale on 18 Dec when a publish died in '
                        'its cf-root phase',
    '/auth/ng-auth.css': 'the sign-in stylesheet, a control that has agreed every run so far',
}
CLOCK_KEYS = ('build_at', 'built_at')
MAX_SWEEP = 400
# Files that are a HOST'S OWN RECORD and are supposed to differ. Naming them here is not a mute: each
# one says why, and the sweep prints it, so a reader can argue with the reason instead of guessing at a
# silent exclusion.
BY_HOST = {
    'build-id.json': 'the host build record - its own commit, entry and source sha, by definition',
    'deploy-source.json': 'the host deploy stamp - its own host, source and written_at, by definition',
    'documents/cache/probe.json': 'the collector probe cache - each host probes at its own minute',
    'documents/state.json': 'the collector state - per-document last_verified moves when that host sweeps',
}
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


def differing_leaves(a, b, prefix=''):
    """Every leaf where two parsed JSON documents disagree, as dotted paths. Bounded, because a bank
    that lost its order would otherwise produce thousands of lines nobody reads."""
    out = []
    if type(a) is not type(b) and not (isinstance(a, (int, float)) and isinstance(b, (int, float))):
        return [prefix or '.']
    if isinstance(a, dict):
        for k in sorted(set(a) | set(b)):
            if k not in a or k not in b:
                out.append((prefix + '.' if prefix else '') + str(k))
            else:
                out.extend(differing_leaves(a[k], b[k], (prefix + '.' if prefix else '') + str(k)))
            if len(out) > 40:
                return out
        return out
    if isinstance(a, list):
        if len(a) != len(b):
            return [(prefix + '.length') if prefix else '.length']
        for i, (x, y) in enumerate(zip(a, b)):
            out.extend(differing_leaves(x, y, '%s[%d]' % (prefix, i)))
            if len(out) > 40:
                return out
        return out
    return [] if a == b else [prefix or '.']


def classify(a_body, b_body):
    """STAMP-ONLY when the only leaves that differ are the build clock, which is per host by design.
    Anything else is a real difference and gets named. Unparseable JSON is compared as bytes."""
    try:
        a = json.loads(a_body)
        b = json.loads(b_body)
    except Exception:
        return 'DIVERGED', ['.unparseable']
    leaves = differing_leaves(a, b)
    if not leaves:
        return 'SAME', []
    if all(l.rsplit('.', 1)[-1] in CLOCK_KEYS for l in leaves):
        return 'STAMP-ONLY', leaves
    return 'DIVERGED', leaves


def summary_line(rows, notrun, stamp):
    """The last line of every run: how many files differ, named. Pure, so --self-test can assert it.

    rows is [(path, verdict, first_seen_or_None, age_minutes_or_None)] for every file that was compared.
    TREE-ONLY-DIFFERS counts as identical: the served bytes agree, and the tree difference is context.
    A receipt that captures only the tail of this instrument must not be able to read as parity while
    the hosts differ, which is what the closing line is for.
    """
    if not rows:
        return 'verdict at %s: nothing was compared, so this run says nothing about either host' % stamp
    diff = [r for r in rows if r[1] not in ('SAME', 'TREE-ONLY-DIFFERS')]
    same = len(rows) - len(diff)
    if not diff and not notrun:
        return 'verdict at %s: all %d file(s) identical on both hosts' % (stamp, len(rows))
    parts = []
    for path, kind, first, age in diff:
        if age is None:
            parts.append('%s %s since %s (not yet confirmed)' % (path, kind, first))
        else:
            parts.append('%s %s CONFIRMED, first seen %s, %.1f min' % (path, kind, first, age))
    line = 'verdict at %s: %d of %d file(s) identical, %d differ - %s' % (
        stamp, same, len(rows), len(diff), '; '.join(parts))
    if notrun:
        line += '; NOT RUN for %s' % ', '.join(notrun)
    return line


def promotes(kind, age_minutes):
    return age_minutes >= PROMOTE_MINUTES.get(kind, 60)


KNOWN_FLAGS = ('--self-test', '--sweep')


def unknown_flags(argv):
    """Options this build does not implement. Pure, so --self-test can assert it.

    WHY THIS EXISTS. On 19 Dec 2026 this instrument was asked for --sweep on a build that had no sweep
    mode. The flag was ignored, the ordinary six-file comparison ran, and it exited 0 - a clean-looking
    result for a census that was never taken. An option that is not implemented must refuse, not fall
    through to whatever the script happens to do by default.
    """
    return [a for a in argv if a.startswith('-') and a not in KNOWN_FLAGS]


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
    print('classify (json field diff):')
    cases = [
        (b'{"a":1,"build_at":"x"}', b'{"a":1,"build_at":"y"}', 'STAMP-ONLY'),
        (b'{"a":1,"build_at":"x"}', b'{"a":2,"build_at":"y"}', 'DIVERGED'),
        (b'{"a":1}', b'{"a":1}', 'SAME'),
        (b'{"standalone":{"gulf":1587}}', b'{"standalone":{"gulf":1513}}', 'DIVERGED'),
        (b'not json', b'{"a":1}', 'DIVERGED'),
        (b'{"a":1,"built_at":"p","generated_at":"q"}', b'{"a":1,"built_at":"r","generated_at":"q"}', 'STAMP-ONLY'),
        (b'{"a":1,"built_at":"p","generated_at":"q"}', b'{"a":1,"built_at":"r","generated_at":"s"}', 'DIVERGED'),
    ]
    for a, b, want in cases:
        got, leaves = classify(a, b)
        good = got == want
        ok = ok and good
        print('  %-34s -> %-11s %s' % ((a[:32].decode('utf8', 'replace') + ' vs ' + b[:32].decode('utf8', 'replace'))[:34],
                                       got, 'ok' if good else 'WRONG, wanted ' + want))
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
    print('mode dispatch (an unimplemented option must refuse, never fall through):')
    for argv, want in ((['--sweep'], []), (['--self-test'], []), (['--swep'], ['--swep']),
                       (['--sweep', '--bogus'], ['--bogus']), ([], [])):
        got = unknown_flags(argv)
        good = got == want
        ok = ok and good
        print('  %-22s -> refused %-12s %s' % (' '.join(argv) or '(no option)', got or '-',
                                               'ok' if good else 'WRONG, wanted ' + str(want)))
    print('closing line (a tail-only receipt must not read as parity):')
    cases = [
        ([('/a', 'SAME', None, None), ('/b', 'TREE-ONLY-DIFFERS', None, None)], [],
         'all 2 file(s) identical'),
        ([('/a', 'SAME', None, None), ('/courses/index.json', 'DIVERGED', '2026-12-23T08:27:00Z', None)], [],
         '1 of 2 file(s) identical, 1 differ - /courses/index.json DIVERGED since 2026-12-23T08:27:00Z'),
        ([('/a', 'DIVERGED', '2026-12-23T08:00:00Z', 12.5)], [], 'CONFIRMED'),
        ([('/a', 'SAME', None, None)], ['/b'], 'NOT RUN for /b'),
        ([], [], 'nothing was compared'),
    ]
    for rows_, nr, want in cases:
        got = summary_line(rows_, nr, '2026-12-23T08:30:00Z')
        good = want in got
        ok = ok and good
        print('  %-58s -> %s %s' % (got[:58], 'ok' if good else 'WRONG, wanted ' + want, ''))
    print('SELFTEST %s' % ('PASS' if ok else 'FAIL'))
    return 0 if ok else 1


def sweep(tips):
    """Every .json either branch carries, fetched from BOTH hosts and hashed. A list of files is the same
    weakness as a list of rows: the one that bites is the one nobody put on the list. Hashes first, and
    only a file whose hashes differ is parsed and field-diffed, so the output stays readable.

    Cost: one request per host per path. That is why it belongs on the daily pass and not on the
    half-hourly one - 267 paths is 534 requests, which is a census and not a heartbeat.
    """
    from concurrent.futures import ThreadPoolExecutor

    def paths(ref, prefix):
        out = git('ls-tree', '-r', '--name-only', ref).stdout.decode().split()
        return {p[len(prefix):] if prefix and p.startswith(prefix) else p
                for p in out if p.endswith('.json') and (not prefix or p.startswith(prefix))}

    served = sorted(paths('origin/main', '') | paths('origin/cf-root', 'public/'))
    if len(served) > MAX_SWEEP:
        print('  sweep: %d json paths, capped at %d - the rest were NOT compared' % (len(served), MAX_SWEEP))
        served = served[:MAX_SWEEP]
    stamp = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    print('json sweep, %d paths, %s' % (len(served), stamp))

    def one(path):
        got = {}
        for host, base in HOSTS:
            code, body = fetch(base + '/' + path.lstrip('/'))
            got[host] = (code, body)
        return path, got

    results = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        for path, got in pool.map(one, served):
            results.append((path, got))

    same = stamp_only = diverged = not_served = 0
    for path, got in sorted(results):
        codes = [got[h][0] for h, _ in HOSTS]
        if codes[0] != 200 or codes[1] != 200:
            not_served += 1
            continue
        a, b = got['pages.dev'][1], got['github.io'][1]
        if hashlib.sha256(a).hexdigest() == hashlib.sha256(b).hexdigest():
            same += 1
            continue
        if path in BY_HOST:
            print('  %-44s PER-HOST     %s' % (path, BY_HOST[path]))
            continue
        kind_, leaves = classify(a, b)
        if kind_ == 'STAMP-ONLY':
            stamp_only += 1
            print('  %-44s STAMP-ONLY  %s' % (path, ', '.join(sorted({l.rsplit('.', 1)[-1] for l in leaves}))))
        else:
            diverged += 1
            print('  %-44s DIVERGED    %s' % (path, ', '.join(leaves[:6]) or 'bytes differ, not JSON'))
    print('  sweep: %d served on both, %d same, %d stamp-only, %d diverged, %d not served on both'
          % (same + stamp_only + diverged, same, stamp_only, diverged, not_served))
    return 1 if diverged else 0


def main():
    now = datetime.now(timezone.utc)
    stamp = now.strftime('%Y-%m-%dT%H:%M:%SZ')
    state = {}
    if os.path.exists(STATE):
        try:
            state = json.load(open(STATE))
        except Exception:
            state = {}

    if '--sweep' in sys.argv:
        return sweep(current_tips())

    tips = current_tips()
    if tips:
        print('served bytes, %d files, %s  (refs ls-remote-verified: main %s cf-root %s; a difference is '
              'named on its line and counted in the closing verdict)' % (
                  len(FILES), stamp, tips['main'][:10], tips['cf-root'][:10]))
    else:
        print('served bytes, %d files, %s  (refs NOT CURRENT: the branches could not be resolved, so the '
              'tree column is blank and a served divergence promotes at 60 minutes, not 10)' % (
                  len(FILES), stamp))

    confirmed = []
    notrun = []
    rows = []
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
        if path in NOTES:
            print('      %s' % NOTES[path])
        if kind_ in ('SAME', 'TREE-ONLY-DIFFERS'):
            state.pop(path, None)
            rows.append((path, kind_, None, None))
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
            rows.append((path, kind_, first, age if promotes(kind_, age) else None))
            if promotes(kind_, age):
                confirmed.append((path, kind_, first, age, ph, gh))
        else:
            rows.append((path, kind_, first, None))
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
    print('  ' + summary_line(rows, notrun, stamp))
    if confirmed:
        return 1
    if notrun and len(notrun) == len(FILES):
        return 3
    return 0


if __name__ == '__main__':
    _bad = unknown_flags(sys.argv[1:])
    if _bad:
        print('servedbytes: unknown option %s - this build does not implement it, so NOTHING was '
              'compared and this is not a pass. Implemented: %s' % (
                  ' '.join(_bad), ' '.join(KNOWN_FLAGS)))
        sys.exit(2)
    sys.exit(self_test() if '--self-test' in sys.argv else main())
