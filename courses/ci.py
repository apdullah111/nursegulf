#!/usr/bin/env python3
"""Two helpers for the courses build job, so the workflow stays a few lines of shell.

  python3 courses/ci.py fingerprint public/courses/index.json
      A hash of everything on the page a reader could notice: each row's id, title, provider,
      hours, certificate line, accreditation, cost, url and last_checked, plus the provider rows'
      stated/unknown statuses. `generated_at` is deliberately excluded, so a rebuild that re-dates
      the file without changing a row cannot produce a commit.

  python3 courses/ci.py message old.json new.json
      A commit subject and body built by comparing two feed files: rows added, rows removed, and
      rows whose price, certificate line, hours or accreditation moved. A history where every
      commit says "update courses" is a history nobody can read later.
"""
import hashlib
import json
import sys

WATCHED = ('id', 'title', 'provider', 'duration_hours', 'certificate', 'certificate_free',
           'accredited_by', 'cost', 'url', 'last_checked', 'level')


def _rows(doc):
    return {r['id']: r for r in doc.get('courses', [])}


def fingerprint(path):
    try:
        doc = json.load(open(path, encoding='utf-8'))
    except FileNotFoundError:
        print('none')
        return
    rows = []
    for rid, r in sorted(_rows(doc).items()):
        rows.append([r.get(k) for k in WATCHED])
    blob = json.dumps(rows, ensure_ascii=False, sort_keys=True).encode()
    print(hashlib.sha256(blob).hexdigest()[:16])


def message(old_path, new_path):
    old = _rows(json.load(open(old_path, encoding='utf-8')))
    new = _rows(json.load(open(new_path, encoding='utf-8')))
    added = sorted(set(new) - set(old))
    removed = sorted(set(old) - set(new))
    changed = []
    for rid in sorted(set(old) & set(new)):
        diffs = [k for k in WATCHED if old[rid].get(k) != new[rid].get(k)]
        if diffs:
            changed.append((rid, diffs))
    bits = []
    if added:
        bits.append('+%d' % len(added))
    if removed:
        bits.append('-%d' % len(removed))
    if changed:
        bits.append('~%d' % len(changed))
    subject = 'courses feed: %d rows (%s)' % (len(new), ', '.join(bits) or 'no row change')
    body = []
    for rid in added:
        body.append('added: %s' % new[rid].get('title') or rid)
    for rid in removed:
        body.append('removed: %s' % (old[rid].get('title') or rid))
    for rid, diffs in changed:
        body.append('changed: %s (%s)' % (new[rid].get('title') or rid, ', '.join(diffs)))
    print(subject)
    if body:
        print()
        print('\n'.join(body))


if __name__ == '__main__':
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    if sys.argv[1] == 'fingerprint':
        fingerprint(sys.argv[2])
    elif sys.argv[1] == 'message':
        message(sys.argv[2], sys.argv[3])
    else:
        raise SystemExit('unknown command %r' % sys.argv[1])
