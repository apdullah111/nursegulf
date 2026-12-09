#!/usr/bin/env python3
"""Two helpers for the scheduled re-check, so the workflow stays a few lines of shell.

  python3 documents/ci.py fingerprint documents/manifest.json
      A hash of everything on the page a reader could notice: each document's id, status, sha256
      and download, and each notice's text hash. Timestamps are deliberately excluded, because a
      sweep that confirms 46 unchanged files moves every timestamp on the page and nothing else,
      and that must not produce a commit.

  python3 documents/ci.py stale documents/manifest.json
      true when the committed sweep date is an earlier UTC day than today, so the page's stamp
      cannot sit still through a quiet week and read as a mirror nobody has touched.

  python3 documents/ci.py message documents/log.jsonl 41 [refresh]
      A commit subject and body built from the transitions appended to the log since line 41.
      A history where every commit says "update forms" is a history nobody can read later.
"""
import datetime
import json
import os
import hashlib
import re
import sys

MEANINGFUL = ('mirror-start', 'quarantined', 'restored', 'adopted', 'retired', 'unverified',
              'notice-changed', 'missing', 'first-seen')
SHORT = {'mirror-start': 'first mirror', 'quarantined': 'quarantined', 'restored': 'restored', 'adopted': 'new version adopted',
         'retired': 'edition retired', 'unverified': 'could not re-check',
         'notice-changed': 'notice changed', 'missing': 'removed at the publisher',
         'first-seen': 'added to the mirror'}


def fingerprint(path):
    try:
        m = json.load(open(path, encoding='utf-8'))
    except FileNotFoundError:
        print('none')
        return
    rows = []
    for d in m.get('documents', []):
        rows.append([d.get('id'), d.get('status'), d.get('sha256'), d.get('download'),
                     d.get('previous_sha256')])
    for n in m.get('notices', []):
        rows.append([n.get('id'), 'notice', (n.get('text_sha') or '')])
    # The page links the site's stylesheet, whose filename carries a build hash. A deploy renames that
    # file, which leaves the page pointing at something that no longer exists, and an unstyled page is
    # about as noticeable as a change gets. Carrying the href here means the next sweep re-emits the
    # page with the current name and commits it, instead of the breakage sitting there unnoticed.
    page = os.path.join(os.path.dirname(path), 'index.html')
    try:
        html = open(page, encoding='utf-8').read(200000)
        found = re.search(r'<link rel="stylesheet" href="([^"]+)" data-site-css', html)
        rows.append(['page-css', found.group(1) if found else 'none'])
    except OSError:
        rows.append(['page-css', 'missing'])
    blob = json.dumps(sorted(rows), ensure_ascii=False, sort_keys=True).encode('utf-8')
    print(hashlib.sha256(blob).hexdigest())


def stale(path):
    """Is the last committed sweep on an earlier UTC calendar date than today?

    Dates, not ages, and that is deliberate. The re-check runs every five hours and a run that
    changes nothing commits nothing, so a quiet week leaves the committed sweep date untouched
    while every sweep still ran and the publisher was still checked. An age test would call that
    week stale and re-date a page whose sweep never stopped; a date test asks the only question the
    page's claim rests on, whether the stamp names today. A missing manifest still counts as stale:
    no stamp at all is not a claim we can support.
    """
    try:
        m = json.load(open(path, encoding='utf-8'))
    except (FileNotFoundError, ValueError):
        print('true')
        return
    stamp = m.get('probe_at') or m.get('generated_at')
    if not stamp:
        print('true')
        return
    try:
        when = datetime.datetime.fromisoformat(stamp)
    except ValueError:
        print('true')
        return
    if when.tzinfo is None:
        when = when.replace(tzinfo=datetime.timezone.utc)
    today = datetime.datetime.now(datetime.timezone.utc).date()
    print('true' if when.astimezone(datetime.timezone.utc).date() < today else 'false')


def counts_line(path):
    try:
        m = json.load(open(path, encoding='utf-8'))
    except (FileNotFoundError, ValueError):
        return ''
    c = m.get('counts') or {}
    total = len(m.get('documents') or [])
    return (f"{total} documents, {c.get('ok', 0)} verified, {c.get('unverified', 0)} awaiting "
            f"re-check, {c.get('changed', 0)} taken down, {c.get('missing', 0)} removed at the "
            f"publisher, {c.get('retired', 0)} retired editions")


def message(log_path, start, refresh=False):
    events = []
    with open(log_path, encoding='utf-8') as f:
        for i, line in enumerate(f):
            if i < int(start):
                continue
            line = line.strip()
            if not line:
                continue
            try:
                ev = json.loads(line)
            except ValueError:
                continue
            if ev.get('event') in MEANINGFUL:
                events.append(ev)
    if not events:
        if refresh:
            print('documents: scheduled re-date, no document changes\n')
            line = counts_line(os.path.join(os.path.dirname(log_path), 'manifest.json'))
            print('Every document and notice page was re-checked and none changed.')
            if line:
                print(line + '.')
            return
        print('documents: mirror state changed\n')
        return
    counts = {}
    for ev in events:
        counts[ev['event']] = counts.get(ev['event'], 0) + 1
    order = ['mirror-start', 'quarantined', 'missing', 'retired', 'unverified', 'adopted', 'restored',
             'notice-changed', 'first-seen']
    bits = [f"{counts[k]} {SHORT[k]}" for k in order if counts.get(k)]
    print('documents: ' + ', '.join(bits) + '\n')
    for ev in events[:40]:
        detail = (ev.get('detail') or '').strip()
        if len(detail) > 220:
            detail = detail[:217] + '...'
        print(f"- {SHORT.get(ev['event'], ev['event'])}: {ev.get('title') or ev.get('id')}"
              + (f" ({detail})" if detail else ''))
    if len(events) > 40:
        print(f'- ... and {len(events) - 40} more, see documents/log.jsonl')


if __name__ == '__main__':
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    if sys.argv[1] == 'fingerprint':
        fingerprint(sys.argv[2])
    elif sys.argv[1] == 'stale':
        stale(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else 7)
    elif sys.argv[1] == 'message':
        message(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else 0,
                refresh=(len(sys.argv) > 4 and sys.argv[4] == 'refresh'))
    else:
        raise SystemExit(__doc__)
