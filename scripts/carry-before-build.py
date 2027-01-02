#!/usr/bin/env python3
"""Carry the collector's copies into the tree BEFORE the build.

Why this exists as a file rather than a scratch script: the build derives served files from the tree,
and the collector writes its copies to main. Whenever those two are allowed to disagree, a build
derives from a copy that has already moved and the derived file contradicts the file it was derived
from - on the host that serves both.

That is not hypothetical. On 18 December github.io served /cv/req-AE.json with 106 postings and
/cv/sets.json claiming 89 for the same country, because the build read the tree's public/cv/req-AE.json
(89, four days old) while the served file came from main (106). pages.dev was consistent because the
publication carries main's public/ copy into cf-root and the tree's copy never overwrote it.

Two kinds of entry, because the two hosts have different site roots:
  SAME   a path that is the same on both trees
  MAPPED main's served path -> the tree's build input for the same content

A carried file is verified by comparing bytes with main's after the write: a carry that copies without
checking is how the documents classifier drifted for three days.
"""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
from datetime import datetime, timezone

TREE = os.environ.get('CARRY_TREE', '/downloads/pub')
MAIN = os.environ.get('CARRY_MAIN', 'refs/remotes/origin/main')

SAME = [
    'documents/manifest.json', 'documents/state.json', 'documents/log.jsonl',
    'documents/catalog.json', 'forms/state.json',
    # forms/manifest.json LEFT THIS LIST on 22 December, with the file: it stopped being tracked
    # on main and became the sweep's diff base in the actions cache, so there is no committed
    # copy to carry and the collector's live file is already in the tree this carries into. A
    # carry of a path that no longer exists in git fails at the first build.
    'forms/log.jsonl', 'courses/index.json', 'scholarships/index.json',
    'public/documents/manifest.json',
    'jobs/index.json',
]

# A DIRECTORY THE COLLECTOR WRITES, CARRIED WHOLE. jobs/ is main's: the collector writes the index
# and every country file there, and the publish is forbidden to take the tree's copies
# (deploy/ownership.txt, `jobs main protect,dir`). On 19 December the Practice assets commit staged
# the tree's older country files over a newer index - the index named 20 files stamped 01:44:09Z
# while the files beside it were all 01:39:52Z - and check-jobs-freshness refused the next build for
# it. The protect row was not enough because the tree's copies were already stale when the build
# started. Carrying main's directory here means the build and the publish both see the same crawl,
# and there is no older snapshot in the tree to restage.
# ONLY THE FILES THE BUILD READS, never the whole directory. Carrying all of jobs/ was the first
# attempt and the deploy rsync refused it: main holds jobs/desc/, the dist does not reproduce it, and
# the dry run wanted to touch that bot-owned directory, which a publish is forbidden to write. The
# freshness check compares jobs/index.json with the country files it lists, so those are the paths
# that have to come from one crawl - nothing else under jobs/ needs carrying.
DIRS = [
    ('jobs/countries', 'public/jobs/countries'),
]

# main serves from the repo root, so its requirement files live at cv/req-XX.json; the build reads
# public/cv/req-XX.json. Same content, two paths - so the carry maps one to the other.
MAPPED_PREFIX = ('cv/req-', 'public/cv/req-')

# THE PAGE'S FEED AND THE SERVED FEED ARE ONE FILE. /courses/ carries the feed inside its own HTML,
# in the ng-courses-feed tag, and the build fills that tag from dist/courses/index.json, which comes
# from the tree's public/courses/index.json - a tracked copy the collector's source carry rewrites
# only when that job runs. On 22 December that copy was one sweep behind main: the tree held 128 rows
# stamped 02:21:42, six of them Hindi, while main served 122 rows stamped 02:24:49. The page's first
# paint and its crawler view therefore carried rows the feed it fetches no longer had, which is the
# same two-sources-one-fact defect the cv/ mapping above exists for. Carrying main's courses/index.json
# to the path the build reads makes the tag and the served feed the same bytes by construction.
MAPPED = [
    ('courses/index.json', 'public/courses/index.json'),
    # The same defect one directory over, found on the 22 December refresh: the build reads
    # public/scholarships/index.json for the page, main's patched feed (44 entries, with the DAAD
    # record in unwatchable_sources) sat in the root copy, and the tree's tracked public copy was
    # still the 43-entry file from before the patch. The page would have published without it.
    ('scholarships/index.json', 'public/scholarships/index.json'),
    # AND THE HEADER OF THE SAME GENERATION, found on 23 December when a publish stopped at
    # profile-generations: the tree held main's requirement records (11:31Z) beside a header from the
    # source commit (01:54Z), so the page would have published a header and a body from different days
    # while looking internally consistent - worse than either being stale alone. cv/req-* was mapped on
    # 18 December for exactly this class; the header was simply not on the list.
    ('cv/profile.json', 'public/cv/profile.json'),
]

# THE CYCLE RECORDS WHAT IT WRITES, so the tree-clean check never has to be given a list of paths to
# excuse. On 23 December a version of that check allowed "the paths the carry owns" from
# deploy/build-inputs.json, and refused a real publish because a built tree also carries what the BUILD
# wrote - 25 tracked files - and build-inputs.json names none of them. A second hand-kept list would
# drift the way the first one did, so the record is generated: this script appends each file it writes
# with its sha256, the build appends the tracked paths it left modified, and the check accepts a path
# only when the record is about this tree at this HEAD and the file still hashes to what the cycle left.
# THE RECORD LIVES BESIDE THE TREE, not at a sandbox path. It was '/downloads/.build-dirt-<tree>.json',
# which is right where the tree is /downloads/pub and fatal anywhere else: on a GitHub runner the first
# write raised "PermissionError: [Errno 13] Permission denied: '/downloads'" and the carry died before it
# carried anything, so scripts/test-resume-recarry.sh could never prove its GREEN case in CI. The parent
# of the tree is the same directory in the sandbox and a writable one everywhere else, and the build's
# own writer (scripts/build-cycle.sh) now derives it the same way, so the two still agree on the file.
RECORD = os.environ.get('NG_CYCLE_RECORD') or os.path.join(
    os.path.dirname(os.path.abspath(TREE.rstrip('/'))) or '.',
    '.build-dirt-%s.json' % os.path.basename(TREE.rstrip('/')))


def _record_write(rec):
    # A RECORD THAT CANNOT BE WRITTEN IS NOT A CARRY THAT FAILED. The record exists so the tree-clean
    # check can tell this carry's writes from someone else's; losing it costs that check its evidence, not
    # the carry its work. So this warns and returns, and the carry carries.
    try:
        d = os.path.dirname(os.path.abspath(RECORD)) or '.'
        os.makedirs(d, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=d, prefix='.cycle-record-')
        with os.fdopen(fd, 'w', encoding='utf-8') as fh:
            json.dump(rec, fh, indent=2, sort_keys=True)
            fh.write('\n')
        os.replace(tmp, RECORD)
    except OSError as e:
        sys.stderr.write('carry: WARN could not write the cycle record at %s (%s); the carry itself is '
                         'unaffected, but the tree-clean check loses its evidence for this run\n'
                         % (RECORD, e))


def _record_load():
    try:
        with open(RECORD, encoding='utf-8') as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return None


def note_written(dst, path_on_disk, sha=None):
    """Append what this carry wrote, so a later run can tell it from someone else's change."""
    head = (git('rev-parse', 'HEAD') or '').strip()
    rec = _record_load()
    if not rec or os.path.abspath(str(rec.get('tree', ''))) != os.path.abspath(TREE) or str(rec.get('head', '')) != head:
        # No usable record for this tree at this HEAD. Write one that is honest about that: it excuses
        # nothing until the build completes it.
        rec = {
            'tree': os.path.abspath(TREE),
            'head': head,
            'started_at': datetime.now(timezone.utc).isoformat(timespec='seconds'),
            'complete': False,
            'written': [],
        }
    entries = {w.get('path'): w for w in rec.get('written', []) if isinstance(w, dict)}
    if sha is None and path_on_disk is None:
        entries[dst] = {'path': dst, 'sha256': None, 'deleted': True, 'by': 'carry'}
    else:
        entries[dst] = {'path': dst, 'sha256': sha, 'by': 'carry'}
    rec['written'] = list(entries.values())
    _record_write(rec)


def git(*args, binary=False):
    out = subprocess.run(('git', '-C', TREE) + args, capture_output=True)
    if out.returncode != 0:
        return None
    return out.stdout if binary else out.stdout.decode('utf-8', 'replace').strip()


def carry(src, dst):
    data = git('show', f'{MAIN}:{src}', binary=True)
    if data is None:
        return None
    # A carried directory can name a path the tree does not have yet: main's jobs/ carries
    # country-requirements/, which the source tree never held. Make the parent, or the carry dies on
    # a FileNotFoundError that says nothing about the file it was trying to carry.
    os.makedirs(os.path.dirname(f'{TREE}/{dst}'), exist_ok=True)
    with open(f'{TREE}/{dst}', 'wb') as fh:
        fh.write(data)
    after = git('hash-object', f'{TREE}/{dst}')
    want = git('rev-parse', f'{MAIN}:{src}')
    note_written(dst, f'{TREE}/{dst}', sha=hashlib.sha256(data).hexdigest())
    return after == want


def main():
    carried, missing, failed = [], [], []
    pairs = [(p, p) for p in SAME] + list(MAPPED)
    for src_dir, dst_dir in DIRS:
        for path in (git('ls-tree', '-r', '--name-only', MAIN, src_dir + '/') or '').splitlines():
            pairs.append((path, path.replace(src_dir + '/', dst_dir + '/', 1)))
    for path in (git('ls-tree', '-r', '--name-only', MAIN, 'cv/') or '').splitlines():
        if path.startswith(MAPPED_PREFIX[0]) and path.endswith('.json'):
            pairs.append((path, path.replace(MAPPED_PREFIX[0], MAPPED_PREFIX[1], 1)))

    for src, dst in pairs:
        ok = carry(src, dst)
        if ok is None:
            missing.append(src)
        elif ok:
            carried.append(dst)
        else:
            failed.append(dst)

    # AND THE OTHER DIRECTION, for the requirement files only. The build derives cv/sets.json from the
    # directory it can see, so a file the tree still holds but main has pruned is a country the index
    # will list and the host will not serve. That is not hypothetical either: on 19 December the tree
    # held public/cv/req-LB.json while main had pruned cv/req-LB.json, so the derived index named
    # Lebanon and the mirror answered its picker with nothing - the row was there, the set was not.
    # Carrying main's files in without taking main's prunings out leaves the index describing a
    # directory that no longer exists on the host. Only cv/req-*.json is pruned: everything else in
    # the tree is either ours or carried above.
    pruned = []
    main_cv = set()
    for path in (git('ls-tree', '-r', '--name-only', MAIN, 'cv/') or '').splitlines():
        if path.startswith('cv/req-') and path.endswith('.json'):
            main_cv.add(path[len('cv/'):])
    tree_cv = os.path.join(TREE, 'public', 'cv')
    if os.path.isdir(tree_cv):
        for name in sorted(os.listdir(tree_cv)):
            if name.startswith('req-') and name.endswith('.json') and name not in main_cv:
                os.remove(os.path.join(tree_cv, name))
                note_written(f'public/cv/{name}', None, sha=None)
                pruned.append(name)

    print(f'carry-before-build: carried {len(carried)}, not on main {len(missing)}, FAILED {len(failed)}, pruned {len(pruned)}')
    for f in failed:
        print(f'  FAILED {f}: the tree copy does not match main after the write', file=sys.stderr)
    if missing:
        print('  not on main: ' + ', '.join(missing))
    if pruned:
        print('  pruned (main does not have them): ' + ', '.join(pruned))
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
