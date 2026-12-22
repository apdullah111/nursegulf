#!/usr/bin/env python3
"""crossbranch.py - one file, two branches, one set of bytes.

WHY THIS EXISTS, 22 Dec 2026. main's scripts/courses_refresh.py had never carried the
English-only rule that source's copy has carried since 7b15df88c. The feeds-refresh workflow
checks out ref main and runs that copy, so the rule the owner asked for on 8 December was not
running on the branch that runs the collector, and nothing refused. It was found by a patch
failing on a content hunk, not by a check - the same way the audit-served pair was found twice
in five days. mirror-copies.json could not have caught it: every pair it holds is two paths in
ONE tree, and this is one path on two branches, which that gate cannot express.

WHAT IT READS. For each path in PAIRS: the blob on origin/main and the blob on origin/source,
read through git from the fetched refs. Two blob ids that match are two files that are the same
bytes - a git blob id is a hash of the content, not of the path or the commit.

WHAT IT WILL NOT DO. It does not report agreement it did not establish. A branch that does not
resolve, a fetch that fails, or a fetched ref that is not the tip ls-remote just reported is
REF-UNREADABLE or REF-STALE and exit 3, never a pass. That is the defect this kit spent 22
December removing from other people's checks, and it would be a poor joke to build it into this
one.

VERDICTS. SAME (both readable, equal), DIFF (both readable, different), MISSING (absent on one
branch, so the pair cannot be checked), REF-UNREADABLE, REF-STALE.
Exit: 0 every path SAME; 1 any DIFF or MISSING; 3 a ref could not be established.

EXTENDING THE LIST. PAIRS is the set of scripts a workflow that checks out main executes and
that exist on both branches. A new one is a new tuple, not a new instrument. --path adds one
for a single run without editing the list.

Usage:
    python3 crossbranch.py [REPO]
    python3 crossbranch.py --self-test
    python3 crossbranch.py --path scripts/whatever.py
"""
import subprocess
import sys
from datetime import datetime, timezone

REPO = '/tmp/guardian'
BRANCHES = ('main', 'source')
# Every script a workflow that checks out main executes, that exists on both branches, and that
# no pin covers. The count was measured on 22 Dec 2026: eight besides the courses sweep, all
# byte-identical that day, none of them refusing a future drift.
PAIRS = [
    ('scripts/courses_refresh.py', 'the courses sweep, feeds-refresh refresh-courses'),
    ('scripts/liveness_stamp.py', 'the liveness stamp, five workflows'),
    ('scripts/discover-candidates.mjs', 'discovery candidates'),
    ('scripts/discover-candidates-test.mjs', 'discovery candidates, test'),
    ('scripts/dispatch-forms-floor.sh', 'the forms floor dispatch, floors and documents-recheck'),
    ('forms/build.py', 'the forms generator'),
    ('forms/ci.py', 'the forms recheck'),
    ('scripts/forms-graph.mjs', 'the forms graph'),
    ('documents/ci.py', 'the documents recheck'),
]


def run(args, timeout=40):
    return subprocess.run(args, capture_output=True, text=True, timeout=timeout)


def ls_remote_tips(repo):
    """{branch: sha} from ls-remote, or None per branch when it cannot be read."""
    tips = {b: None for b in BRANCHES}
    try:
        r = run(['git', '-C', repo, 'ls-remote', '--heads', 'origin'])
    except Exception:
        return tips, 'ls-remote did not run'
    if r.returncode != 0:
        return tips, 'ls-remote exited %d' % r.returncode
    for line in r.stdout.splitlines():
        parts = line.split()
        if len(parts) != 2:
            continue
        sha, ref = parts
        for b in BRANCHES:
            if ref == 'refs/heads/' + b:
                tips[b] = sha
    return tips, None


def fetch_tip(repo, branch):
    """Fetch one branch to its tracking ref and return what the ref holds now."""
    r = run(['git', '-C', repo, 'fetch', '--depth=1', 'origin',
             'refs/heads/%s:refs/remotes/origin/%s' % (branch, branch), '--force'])
    if r.returncode != 0:
        return None, 'fetch exited %d' % r.returncode
    v = run(['git', '-C', repo, 'rev-parse', 'origin/%s' % branch])
    if v.returncode != 0:
        return None, 'rev-parse could not resolve origin/%s' % branch
    return v.stdout.strip(), None


def blob_and_sha(repo, branch, path):
    """(blob id, sha256 of the bytes) for one path on one branch, or (None, None)."""
    v = run(['git', '-C', repo, 'rev-parse', 'origin/%s:%s' % (branch, path)])
    if v.returncode != 0:
        return None, None
    blob = v.stdout.strip()
    c = run(['git', '-C', repo, 'cat-file', 'blob', blob])
    if c.returncode != 0:
        return blob, None
    import hashlib
    return blob, hashlib.sha256(c.stdout.encode() if isinstance(c.stdout, str) else c.stdout).hexdigest()


def evaluate(tips, refs, blobs, paths, now):
    """Pure: rows in, (lines, exit_code) out. blobs maps (path, branch) -> (blob, sha256)."""
    lines, code = [], 0
    stamp = now.strftime('%Y-%m-%dT%H:%M:%SZ')
    for b in BRANCHES:
        if tips.get(b) is None:
            lines.append('%-8s REF-UNREADABLE  ls-remote did not report %s, so nothing about this '
                         'branch is claimed (read %s)' % (b, b, stamp))
            code = 3
        elif refs.get(b) is None:
            lines.append('%-8s REF-UNREADABLE  origin/%s could not be resolved after a fetch, so '
                         'nothing about this branch is claimed (read %s)' % (b, b, stamp))
            code = 3
        elif refs.get(b) != tips.get(b):
            lines.append('%-8s REF-STALE  ls-remote said %s but the fetched ref is %s, so this run '
                         'did not read the tip it reported (read %s)'
                         % (b, tips[b][:12], refs[b][:12], stamp))
            code = 3
    if code == 3:
        return lines, code
    for path, why in paths:
        m_blob, m_sha = blobs.get((path, 'main'), (None, None))
        s_blob, s_sha = blobs.get((path, 'source'), (None, None))
        if m_blob is None or s_blob is None:
            missing = 'main' if m_blob is None else 'source'
            lines.append('%-44s %-7s absent on %s (%s)' % (path, 'MISSING', missing, why))
            code = 1
        elif m_blob == s_blob:
            lines.append('%-44s %-7s blob %s both, sha256 %s (%s)'
                         % (path, 'SAME', m_blob[:12], (m_sha or '?')[:16], why))
        else:
            lines.append('%-44s %-7s main blob %s sha256 %s | source blob %s sha256 %s (%s)'
                         % (path, 'DIFF', m_blob[:12], (m_sha or '?')[:16],
                            s_blob[:12], (s_sha or '?')[:16], why))
            code = 1
    return lines, code


def self_test():
    ok = True

    def check(name, got, want):
        nonlocal ok
        good = got == want
        ok = ok and good
        print('  %s %-58s want %r, got %r' % ('PASS' if good else 'FAIL', name, want, got))

    now = datetime(2026, 12, 22, 11, 30, 0, tzinfo=timezone.utc)
    tips = {'main': 'a' * 40, 'source': 'b' * 40}
    refs = dict(tips)
    paths = [('p/one.py', 'one'), ('p/two.py', 'two')]
    same = {('p/one.py', 'main'): ('111', 's1'), ('p/one.py', 'source'): ('111', 's1'),
            ('p/two.py', 'main'): ('222', 's2'), ('p/two.py', 'source'): ('222', 's2')}
    one_diff = dict(same)
    one_diff[('p/two.py', 'source')] = ('333', 's3')
    missing = {('p/one.py', 'main'): ('111', 's1'), ('p/one.py', 'source'): ('111', 's1'),
               ('p/two.py', 'main'): ('222', 's2'), ('p/two.py', 'source'): (None, None)}

    lines, code = evaluate(tips, refs, same, paths, now)
    check('identical copies pass', (code, [l.split()[1] for l in lines]), (0, ['SAME', 'SAME']))
    lines, code = evaluate(tips, refs, one_diff, paths, now)
    check('one differing copy fails and names it',
          (code, [l.split()[0] for l in lines if 'DIFF' in l]), (1, ['p/two.py']))
    # The control that this line is not carried by a neighbour: the same fixture with both copies
    # equal passes, so the red above came from the differing file and not from the fixture.
    check('and the control with both equal passes', evaluate(tips, refs, same, paths, now)[1], 0)
    lines, code = evaluate(tips, refs, missing, paths, now)
    check('a copy absent on one branch fails',
          (code, [l.split()[0] for l in lines if 'MISSING' in l]), (1, ['p/two.py']))
    lines, code = evaluate({'main': None, 'source': 'b' * 40}, refs, same, paths, now)
    check('an unreadable branch is exit 3 and claims no verdict',
          (code, [l for l in lines if 'SAME' in l or 'DIFF' in l]), (3, []))
    lines, code = evaluate(tips, {'main': 'c' * 40, 'source': 'b' * 40}, same, paths, now)
    check('a fetched ref that is not the reported tip is exit 3',
          (code, [l for l in lines if 'REF-STALE' in l] != []), (3, True))
    lines, code = evaluate(tips, {'main': 'a' * 40, 'source': None}, same, paths, now)
    check('an unresolved ref after fetch is exit 3',
          (code, [l for l in lines if 'REF-UNREADABLE' in l] != []), (3, True))
    # The list is a list, not one path: a fixture with three entries reports three verdicts.
    three = [('p/one.py', 'one'), ('p/two.py', 'two'), ('p/three.py', 'three')]
    blobs3 = dict(same)
    blobs3[('p/three.py', 'main')] = ('333', 's3')
    blobs3[('p/three.py', 'source')] = ('333', 's3')
    check('every path in the list is reported',
          len(evaluate(tips, refs, blobs3, three, now)[0]), 3)
    src = open(__file__).read()
    calls = [c.strip()[:24] for c in __import__('re').findall(r"run\(\[([^\]]*)\]", src)
             if c.strip() and not c.strip().startswith("'git'")]
    check('every shell command it runs is git', calls, [])
    print('self-test: %s' % ('PASS' if ok else 'FAIL'))
    return 0 if ok else 1


def main(argv):
    global REPO
    args = [a for a in argv[1:] if not a.startswith('--')]
    if args:
        REPO = args[0]
    if '--self-test' in argv:
        return self_test()
    extra = []
    for i, a in enumerate(argv):
        if a == '--path' and i + 1 < len(argv):
            extra.append((argv[i + 1], 'named on the command line'))
    paths = PAIRS + [p for p in extra if p[0] not in {q[0] for q in PAIRS}]
    now = datetime.now(timezone.utc)
    tips, err = ls_remote_tips(REPO)
    refs = {}
    for b in BRANCHES:
        if tips.get(b) is None:
            refs[b] = None
            continue
        sha, ferr = fetch_tip(REPO, b)
        refs[b] = sha
    blobs = {}
    for path, _ in paths:
        for b in BRANCHES:
            if refs.get(b):
                blobs[(path, b)] = blob_and_sha(REPO, b, path)
    lines, code = evaluate(tips, refs, blobs, paths, now)
    print('crossbranch: main %s source %s (read %s)'
          % ((tips.get('main') or 'unreadable')[:12], (tips.get('source') or 'unreadable')[:12],
             now.strftime('%Y-%m-%dT%H:%M:%SZ')))
    for l in lines:
        print('  ' + l)
    same = sum(1 for l in lines if ' SAME ' in l)
    print('crossbranch: %d path(s), %d SAME, %d DIFF, %d MISSING -> exit %d'
          % (len(paths), same, sum(1 for l in lines if ' DIFF ' in l),
             sum(1 for l in lines if ' MISSING ' in l), code))
    return code


if __name__ == '__main__':
    sys.exit(main(sys.argv))
