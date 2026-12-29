#!/usr/bin/env python3
"""Print the newest built_at stamp across one cv generation, from a directory or a git ref.

The cv rebuild writes its generation to main, and cf-root - which Cloudflare builds pages.dev from -
is otherwise written only by a publish. Between a rebuild and the next publish the two hosts can serve
two generations, and the build re-derives sets.json with a fresh built_at, which hides the lag in the
file dates. The rebuild now carries its generation to cf-root too, and this is the stamp that decides
whether that is safe: a push must never roll a host backwards.

  generation-stamp.py tree <dir>          newest built_at across <dir>/req-*.json
  generation-stamp.py ref <ref> <prefix>  the same, reading <prefix>req-*.json out of a git ref

Exit 0 with the stamp on stdout; exit 2 when the generation cannot be read, because an unreadable
generation is not a comparison anyone should act on.
"""
import glob
import json
import os
import subprocess
import sys


def newest(stamps):
    stamps = [s for s in stamps if s]
    return max(stamps) if stamps else ''


def from_tree(d):
    return [json.load(open(f)).get('built_at') or '' for f in sorted(glob.glob(os.path.join(d, 'req-*.json')))]


def from_ref(ref, prefix):
    listing = subprocess.run(['git', 'ls-tree', '--name-only', ref, prefix],
                             capture_output=True, text=True, check=True).stdout.split()
    out = []
    for path in listing:
        base = os.path.basename(path)
        if not base.startswith('req-') or not base.endswith('.json'):
            continue
        blob = subprocess.run(['git', 'show', '%s:%s' % (ref, path)],
                              capture_output=True, text=True, check=True).stdout
        out.append(json.loads(blob).get('built_at') or '')
    return out


def main(argv):
    try:
        if len(argv) == 3 and argv[1] == 'tree':
            stamps = from_tree(argv[2])
        elif len(argv) == 4 and argv[1] == 'ref':
            stamps = from_ref(argv[2], argv[3])
        else:
            print('usage: generation-stamp.py tree <dir> | ref <ref> <prefix>', file=sys.stderr)
            return 2
    except (OSError, ValueError, subprocess.CalledProcessError) as e:
        print('generation-stamp: could not read the generation: %s' % e, file=sys.stderr)
        return 2
    if not stamps:
        print('generation-stamp: no req-*.json found, so there is no generation to compare', file=sys.stderr)
        return 2
    print(newest(stamps))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
