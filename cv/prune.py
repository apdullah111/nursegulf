#!/usr/bin/env python3
"""Publish-time prune for the CV requirement files (owner, 2026-12-10).

A requirement file is a promise that a country has postings to rank. When a country's postings
have all aged out of the feed, the file behind them has to go: a correct header on a file that
should not exist is the tidier-looking version of the same problem. rebuild.py prunes the tree it
builds; this script prunes a checkout that is about to be published, so the served tree cannot
carry a file the feed does not back.

Usage: python3 cv/prune.py <checkout-root> [<checkout-root> ...]
Exits 0 always; prints one line per file it looked at. Run it before the publish, not after.
"""
import glob, json, os, sys


def prune(root):
    feed_dir = os.path.join(root, 'jobs', 'countries')
    changed = []
    for f in sorted(glob.glob(os.path.join(root, 'cv', 'req-*.json'))):
        cc = os.path.basename(f)[4:-5]
        cf = os.path.join(feed_dir, cc + '.json')
        jobs = json.load(open(cf)).get('jobs', []) if os.path.exists(cf) else []
        ids = {j['id'] for j in jobs}
        try:
            doc = json.load(open(f))
        except Exception as e:
            print('%s: unreadable (%s), left alone' % (cc, e))
            continue
        recs = doc.get('postings') or []
        keep = [r for r in recs if r.get('posting_id', r.get('id')) in ids]
        if not keep:
            os.remove(f)
            changed.append(cc)
            print('%s: removed, %d record(s) and %d feed row(s) behind it' % (cc, len(recs), len(ids)))
        elif len(keep) < len(recs):
            doc['postings'] = keep
            doc['pruned_at'] = __import__('datetime').datetime.utcnow().isoformat() + 'Z'
            json.dump(doc, open(f, 'w'), ensure_ascii=False, indent=1)
            changed.append(cc)
            print('%s: %d of %d record(s) kept' % (cc, len(keep), len(recs)))
        else:
            print('%s: kept, %d record(s) all backed by the feed' % (cc, len(recs)))
    return changed


if __name__ == '__main__':
    roots = sys.argv[1:] or [os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
    for r in roots:
        print('== %s' % r)
        prune(r)
