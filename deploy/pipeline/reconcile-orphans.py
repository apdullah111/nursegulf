#!/usr/bin/env python3
"""Reconcile served pages against the build that is being published.

The rule: the build is the source of truth for which pages exist.
  * a page in the served tree that the build no longer produces is an orphan -> deleted here,
    and named in the log, so a deletion is never silent
  * a page the build does produce that names a file the tree lacks -> audit-served.mjs refuses

Before this existed, a withdrawn record left its page behind for ever: the page kept loading a
chunk the asset prune had dropped, and the audit (correctly) refused every later publish until
somebody deleted the page by hand. One withdrawal cost a stopped deploy at a moment nobody chose.

Two families are reconciled:
  * interview/<set>/ pages, because that is where records come and go
  * cv/req-<CC>.json requirement records, because a country can be withdrawn and the rsync only
    adds and updates - a withdrawn country kept answering 200 with month-old records and no file
    in the build behind it
Other sections are generated whole on every build and their feeds are bot-owned, so a page missing
from one build there is a build fault to investigate, not an orphan to delete.

Usage: reconcile-orphans.py <tree> <dist> [--dry-run]
Exit 0 when the tree was reconciled, 2 when it cannot judge (missing dirs, empty dist page set).
"""
import hashlib
import json
import os
import shutil
import sys
import subprocess

FAMILY = "interview"
REQ_DIR = "cv"


def pages(root):
    base = os.path.join(root, FAMILY)
    if not os.path.isdir(base):
        return set()
    return {name for name in os.listdir(base)
            if os.path.isfile(os.path.join(base, name, "index.html"))}


def load_sets(dist):
    """The build's own list of countries, and the hash of the file it came from.

    The directory is not the authority on which countries exist: sets.json is, because it is what the
    page reads to decide which requirement sets to offer. A build that wrote twelve files and a
    thirteen-entry sets.json is a half-finished build, and deleting the thirteenth country from the
    served side would take a live requirement set off the site for a country with vacancies."""
    path = os.path.join(dist, REQ_DIR, "sets.json")
    if not os.path.isfile(path):
        return None, None, "the build has no %s/sets.json" % REQ_DIR
    try:
        with open(path, "rb") as fh:
            raw = fh.read()
        doc = json.loads(raw)
    except Exception as exc:
        return None, None, "sets.json does not parse: %s" % exc
    sets = doc.get("sets") if isinstance(doc, dict) else doc
    if not isinstance(sets, list) or not sets:
        return None, None, "sets.json lists no sets"
    codes = sorted({(s.get("code") or s.get("country") or "") if isinstance(s, dict) else str(s)
                    for s in sets} - {""})
    if not codes:
        return None, None, "sets.json lists no country codes"
    return codes, hashlib.sha256(raw).hexdigest(), None


# What the build reads. A commit that touches none of these cannot have changed the dist, so a
# stamp naming an ancestor of HEAD is still a true statement about this tree - and a commit that
# touches any of them makes it a false one, however new the stamp is.
#
# Two things learned the hard way on 16 December, kept here because they are why this list exists.
# THE BUNDLE AGREEING IS NOT EVIDENCE THE BUILD IS CURRENT: the splash fix lived in the inline boot
# script inside index.html, so the bundle was byte-identical between a build with the fix and one
# without, every normalised asset size agreed, and every bundle-level check passed while the served
# HTML was older than its stamp. And a workflow run head_sha names the commit that TRIGGERED it, not
# the tree that was built, whenever the build carries files from another branch - so the carried
# files are inputs too, alongside index.html and src/.
BUNDLE_INPUTS = (
    'src/', 'public/', 'bank-input/', 'scripts/', 'forms/', 'documents/', 'jobs/',
    'courses/', 'scholarships/', 'events/', 'cv/', 'index.html', 'package.json',
    'package-lock.json', 'vite.config', 'postcss.config', 'tsconfig',
)


def _run(argv, cwd=None):
    try:
        out = subprocess.run(argv, capture_output=True, text=True, cwd=cwd)
    except Exception as exc:
        return None, str(exc)
    if out.returncode != 0:
        return None, (out.stderr or '').strip()[:200]
    return out.stdout.strip(), None


def _git(tree, *args):
    return _run(('git', '-C', tree) + args)


def _is_bundle_input(path, owned):
    if path in owned:
        return True
    return any(path == p or path.startswith(p) for p in BUNDLE_INPUTS)


def build_ok(marker, dist):
    # Was the whole build reported successful, and does its stamp name the tree it was cut from?
    # Nothing is deleted on a partial or failed build, and nothing is deleted on a build whose stamp
    # names a tree this one has moved past in a way that changes what the build would produce.
    if not marker:
        return False, 'no --build-ok marker was given'
    if not os.path.isfile(marker):
        return False, 'the build-success marker %s is missing' % marker
    with open(marker) as fh:
        text = fh.read().strip()
    if 'EXIT=0' not in text:
        return False, 'the marker does not report EXIT=0 (%s)' % text[:80]
    index = os.path.join(dist, 'index.html')
    if os.path.isfile(index) and os.path.getmtime(marker) < os.path.getmtime(index):
        return False, 'the marker is older than the build output, so it describes another run'

    fields = dict(part.split('=', 1) for part in text.split() if '=' in part)
    sha, tree = fields.get('sha'), fields.get('tree')
    if not sha:
        return False, 'the marker names no sha=, so it cannot say which tree was built (%s)' % text[:80]
    if not tree or not os.path.isdir(tree):
        return False, 'the marker names tree=%s, which is not here, so its sha cannot be checked' % tree
    head, err = _git(tree, 'rev-parse', 'HEAD')
    if not head:
        return False, 'cannot read HEAD of %s: %s' % (tree, err)
    if head.startswith(sha) or sha.startswith(head):
        return True, text + ' (built from HEAD)'
    found, err = _git(tree, 'merge-base', '--is-ancestor', sha, head)
    if found is None:
        return False, 'the sha in the stamp (%s) is not an ancestor of HEAD (%s): %s' % (sha[:10], head[:10], err)

    changed, err = _git(tree, 'diff', '--name-only', '%s..%s' % (sha, head))
    if changed is None:
        return False, 'cannot diff %s..%s: %s' % (sha[:10], head[:10], err)
    paths = [p for p in changed.splitlines() if p.strip()]
    owned = set()
    reader = os.path.join(tree, 'scripts', 'ownership.mjs')
    if os.path.isfile(reader):
        for role in ('protect-plain', 'carry!'):
            out, _ = _run(('node', reader, '--paths', role), cwd=tree)
            owned.update(p.strip() for p in (out or '').splitlines() if p.strip())
    touched = [p for p in paths if _is_bundle_input(p, owned)]
    # Name the code first: src/ and index.html are what a reader meets, and a message that
    # lists 388 cache files before src/App.tsx tells the reader the wrong thing about why.
    touched.sort(key=lambda p: (0 if p.startswith('src/') else 1 if p == 'index.html' else 2, p))
    if touched:
        return False, ('the stamp names %s but the tree is at %s, and the difference changes what the '
                       'build would produce: %s' % (sha[:10], head[:10], ', '.join(touched[:6])))
    if paths:
        return True, text + ' (behind HEAD by %d path(s), none a build input: %s)' % (
            len(paths), ', '.join(paths[:6]))
    return True, text + ' (built from HEAD)'


def req_files(root):
    base = os.path.join(root, REQ_DIR)
    if not os.path.isdir(base):
        return set()
    return {name for name in os.listdir(base)
            if name.startswith("req-") and name.endswith(".json")
            and os.path.isfile(os.path.join(base, name))}


def main(argv):
    args = []
    marker = None
    log_path = None
    dry = False
    rest = argv[1:]
    i = 0
    while i < len(rest):
        a = rest[i]
        if a == "--dry-run":
            dry = True
        elif a == "--build-ok":
            i += 1
            marker = rest[i] if i < len(rest) else None
        elif a == "--log":
            i += 1
            log_path = rest[i] if i < len(rest) else None
        elif a.startswith("--"):
            pass
        else:
            args.append(a)
        i += 1
    if len(args) < 2:
        print("usage: reconcile-orphans.py <tree> <dist> [--dry-run]", file=sys.stderr)
        return 2
    tree, dist = args[0], args[1]
    for d in (tree, dist):
        if not os.path.isdir(d):
            print("reconcile: not a directory: %s" % d, file=sys.stderr)
            return 2

    built = pages(dist)
    served = pages(tree)
    if not built:
        print("reconcile: the build has no %s pages; refusing to treat every served page as an "
              "orphan" % FAMILY, file=sys.stderr)
        return 2

    orphans = sorted(served - built)
    for name in orphans:
        print("orphan page removed: %s/%s/ (the build does not produce it)" % (FAMILY, name))
        if not dry:
            shutil.rmtree(os.path.join(tree, FAMILY, name))

    if log_path:
        with open(log_path, "a") as fh:
            fh.write("%s pages %d/%d orphans %d\n" % (FAMILY, len(built), len(served), len(orphans)))
    print("reconcile: %s pages built %d, served %d, orphan(s) %d %s"
          % (FAMILY, len(built), len(served), len(orphans), "found" if dry else "removed"))

    # Requirement records: same rule, one level down. A country the feed no longer publishes must
    # stop answering, and the withdrawal has to be named here because nothing else would say it.
    built_req = req_files(dist)
    served_req = req_files(tree)
    if not built_req:
        print("reconcile: the build has no %s/req-*.json records; refusing to treat every served "
              "record file as an orphan" % REQ_DIR, file=sys.stderr)
        return 2

    codes, sets_sha, err = load_sets(dist)
    if err:
        print("reconcile: %s; deleting nothing" % err, file=sys.stderr)
        return 2
    dir_codes = sorted({name[len("req-"):-len(".json")] for name in built_req})
    if dir_codes != codes:
        print("reconcile: the build disagrees with itself - sets.json lists %s, the directory holds "
              "%s. Deleting nothing until they agree." % (",".join(codes), ",".join(dir_codes)),
              file=sys.stderr)
        return 2

    orphan_req = sorted(served_req - built_req)
    if orphan_req:
        ok, why = build_ok(marker, dist)
        if not ok:
            print("reconcile: %d served record file(s) are not in the build, but %s. Deleting "
                  "nothing." % (len(orphan_req), why), file=sys.stderr)
            return 2
    for name in orphan_req:
        path = os.path.join(tree, REQ_DIR, name)
        size = os.path.getsize(path)
        print("orphan record file %s: %s/%s (%d bytes, country absent from sets.json %s)"
              % ("removed" if not dry else "would be removed", REQ_DIR, name, size, sets_sha[:16]))
        if not dry:
            os.remove(path)
    print("reconcile: %s/req records built %d, served %d, orphan(s) %d %s, sets.json %s (%d countries)"
          % (REQ_DIR, len(built_req), len(served_req), len(orphan_req),
             "found" if dry else "removed", sets_sha[:16], len(codes)))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
