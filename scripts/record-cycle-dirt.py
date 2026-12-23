#!/usr/bin/env python3
"""Record what a build cycle dirtied, so the next cycle can tell its own output from someone else's change.

Why a generated record rather than a list: the repo already had one hand-kept list of what the build
READS (deploy/build-inputs.json) and it drifted twice in a week. A second hand-kept list of what the
build WRITES would drift the same way, and the day it is wrong the tree-clean check refuses correct work
- which is exactly how this check was reverted the first time, on 22 December.

So the cycle records itself. carry-before-build.py appends every file it writes, and this script appends
every tracked path the build left modified, then marks the record complete. The record names the tree
and the HEAD it was made at, because a record that does not is a record that can excuse a change made
after it: the check accepts a path only when the record is about this tree, at this HEAD, and the file
still hashes to what the cycle left.

usage:
  python3 scripts/record-cycle-dirt.py --begin  --record <file> --tree <dir>
  python3 scripts/record-cycle-dirt.py --finish --record <file> --tree <dir>

--begin writes a fresh, incomplete record for this tree and HEAD; a cycle that dies before --finish
leaves it incomplete, and an incomplete record excuses nothing.
"""
import argparse
import hashlib
import json
import os
import subprocess
import tempfile
from datetime import datetime, timezone


def git(tree, *args):
    out = subprocess.run(('git', '-C', tree) + args, capture_output=True)
    if out.returncode != 0:
        return None
    return out.stdout.decode('utf-8', 'replace')


def sha256_of(path):
    h = hashlib.sha256()
    try:
        with open(path, 'rb') as fh:
            for chunk in iter(lambda: fh.read(1 << 20), b''):
                h.update(chunk)
    except OSError:
        return None
    return h.hexdigest()


def write_atomic(path, data):
    d = os.path.dirname(os.path.abspath(path)) or '.'
    os.makedirs(d, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=d, prefix='.cycle-record-')
    with os.fdopen(fd, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, indent=2, sort_keys=True)
        fh.write('\n')
    os.replace(tmp, path)


def load(path):
    try:
        with open(path, encoding='utf-8') as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--begin', action='store_true')
    ap.add_argument('--finish', action='store_true')
    ap.add_argument('--record', required=True)
    ap.add_argument('--tree', default='/downloads/pub')
    args = ap.parse_args()

    tree = os.path.abspath(args.tree)
    head = (git(tree, 'rev-parse', 'HEAD') or '').strip()
    if not head:
        print(f'record-cycle-dirt: cannot read HEAD in {tree}', flush=True)
        return 2

    if args.begin:
        write_atomic(args.record, {
            'tree': tree,
            'head': head,
            'started_at': datetime.now(timezone.utc).isoformat(timespec='seconds'),
            'complete': False,
            'written': [],
        })
        print(f'record-cycle-dirt: began {args.record} for {tree} at {head[:9]}', flush=True)
        return 0

    rec = load(args.record) or {}
    if os.path.abspath(str(rec.get('tree', ''))) != tree or str(rec.get('head', '')) != head:
        # The cycle moved under us. Start the record again rather than write a half-truth: an incomplete
        # record excuses nothing, which is the safe direction.
        print(f'record-cycle-dirt: the record was for {rec.get("tree")} at {str(rec.get("head"))[:9]}, '
              f'this is {tree} at {head[:9]} - starting a fresh one that excuses nothing', flush=True)
        write_atomic(args.record, {
            'tree': tree,
            'head': head,
            'started_at': datetime.now(timezone.utc).isoformat(timespec='seconds'),
            'complete': False,
            'written': [],
        })
        return 0

    have = {w.get('path'): w for w in rec.get('written', []) if isinstance(w, dict)}
    status = git(tree, 'status', '--porcelain') or ''
    added = 0
    for line in status.splitlines():
        if not line.strip():
            continue
        code = line[:2]
        path = line[3:].strip().strip('"')
        if code == '??':
            continue
        entry = have.get(path)
        if entry and entry.get('by') == 'carry':
            # The carry wrote it and the build may have rewritten it; the hash the cycle left is what the
            # check compares, so update it and say both touched the path.
            entry['sha256'] = sha256_of(os.path.join(tree, path))
            entry['by'] = 'carry+build'
            continue
        have[path] = {'path': path, 'sha256': sha256_of(os.path.join(tree, path)), 'by': 'build'}
        added += 1

    rec['written'] = list(have.values())
    rec['finished_at'] = datetime.now(timezone.utc).isoformat(timespec='seconds')
    rec['complete'] = True
    write_atomic(args.record, rec)
    print(f'record-cycle-dirt: completed {args.record} with {len(rec["written"])} path(s), {added} from the build', flush=True)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
