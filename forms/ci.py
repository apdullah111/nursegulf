#!/usr/bin/env python3
"""Three helpers for the scheduled re-check, so the workflow stays a few lines of shell.

  python3 forms/ci.py fingerprint forms/manifest.json
      A hash of everything on the page a reader could notice: each document's id, status, sha256
      and download, and each notice's text hash. Timestamps are deliberately excluded, because a
      sweep that confirms 46 unchanged files moves every timestamp on the page and nothing else,
      and that must not produce a commit.

  python3 forms/ci.py stale forms/manifest.json 7
      true when the last committed sweep is older than seven days, so the page's sweep date cannot
      sit still through a quiet fortnight and read as a mirror nobody has touched.

  python3 forms/ci.py message forms/log.jsonl 41 [refresh]
      A commit subject and body built from the transitions appended to the log since line 41.
      A history where every commit says "update forms" is a history nobody can read later.

  python3 forms/ci.py twocopy
      The page links the stylesheet the rest of the site is serving, and that file is in the tree.
      The build hashes the CSS filename, so the page can carry a hash that no longer exists after a
      publish; this is the check that stops such a page being committed as if it were right.
"""
import datetime
import json
import os
import hashlib
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))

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
    blob = json.dumps(sorted(rows), ensure_ascii=False, sort_keys=True).encode('utf-8')
    print(hashlib.sha256(blob).hexdigest())


def stale(path, days):
    """Is the last committed sweep older than `days`? A missing manifest counts as stale."""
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
    age = datetime.datetime.now(datetime.timezone.utc) - when
    print('true' if age.days >= int(days) else 'false')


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
            print('forms: scheduled re-date, no document changes\n')
            line = counts_line(os.path.join(os.path.dirname(log_path), 'manifest.json'))
            print('Every document and notice page was re-checked and none changed.')
            if line:
                print(line + '.')
            return
        print('forms: mirror state changed\n')
        return
    counts = {}
    for ev in events:
        counts[ev['event']] = counts.get(ev['event'], 0) + 1
    order = ['mirror-start', 'quarantined', 'missing', 'retired', 'unverified', 'adopted', 'restored',
             'notice-changed', 'first-seen']
    bits = [f"{counts[k]} {SHORT[k]}" for k in order if counts.get(k)]
    print('forms: ' + ', '.join(bits) + '\n')
    for ev in events[:40]:
        detail = (ev.get('detail') or '').strip()
        if len(detail) > 220:
            detail = detail[:217] + '...'
        print(f"- {SHORT.get(ev['event'], ev['event'])}: {ev.get('title') or ev.get('id')}"
              + (f" ({detail})" if detail else ''))
    if len(events) > 40:
        print(f'- ... and {len(events) - 40} more, see forms/log.jsonl')


def twocopy():
    """The page links the stylesheet the site is serving, and that file exists in the tree.

    The page carries the site's hashed CSS href. If that hash is not the one the site's own pages
    carry, or the file it names is not in the tree, a stylesheet edit never reached the served page
    and the commit must not go out looking as though it had.
    """
    page = os.path.join(HERE, 'index.html')
    try:
        html = open(page, encoding='utf-8').read()
    except OSError as e:
        raise SystemExit(f'twocopy: cannot read {page}: {e}')
    linked = sorted(set(re.findall(r'href="(/nursegulf/assets/index-[^"]+\.css)"', html)))
    if not linked:
        raise SystemExit('twocopy: the page carries no site stylesheet href')
    if len(linked) > 1:
        raise SystemExit('twocopy: the page carries more than one site stylesheet: ' + ', '.join(linked))
    import build
    want = build.site_stylesheet()
    if linked[0] != want:
        raise SystemExit(f'twocopy: the page links {linked[0]} but the site is serving {want}')
    on_disk = os.path.join(HERE, '..', want[len('/nursegulf/'):])
    if not os.path.exists(on_disk):
        raise SystemExit(f'twocopy: {want} is linked but not in the tree ({on_disk})')
    print(f'twocopy: the page and the site agree on {want}, and it is in the tree')


if __name__ == '__main__':
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    if sys.argv[1] == 'twocopy':
        twocopy()
    elif len(sys.argv) < 3:
        raise SystemExit(__doc__)
    elif sys.argv[1] == 'fingerprint':
        fingerprint(sys.argv[2])
    elif sys.argv[1] == 'stale':
        stale(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else 7)
    elif sys.argv[1] == 'message':
        message(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else 0,
                refresh=(len(sys.argv) > 4 and sys.argv[4] == 'refresh'))
    else:
        raise SystemExit(__doc__)
