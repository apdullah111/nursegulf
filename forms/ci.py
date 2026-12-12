#!/usr/bin/env python3
"""Two helpers for the scheduled re-check, so the workflow stays a few lines of shell.

  python3 forms/ci.py fingerprint forms/manifest.json
      A hash of everything on the page a reader could notice: each document's id, status, sha256
      and download, and each notice's text hash. Timestamps are deliberately excluded, because a
      sweep that confirms 46 unchanged files moves every timestamp on the page and nothing else,
      and that must not produce a commit.

  python3 forms/ci.py stale forms/manifest.json
      true when the committed sweep date is an earlier UTC day than today, so the page's stamp
      cannot sit still through a quiet week and read as a mirror nobody has touched.

  python3 forms/ci.py message forms/log.jsonl 41 [refresh]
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
    """The page the build just wrote must carry the stylesheet the build resolved.

    build.py writes forms/index.html from the href it resolves in the same run, so the only way the
    two can disagree is if the page was not rewritten at all - and then the page is styled by a block
    no one is editing, which no other check on this page would notice. The workflow step that calls
    this was added on 8 December without the command behind it, so every scheduled run since died
    here, and the liveness gate then refused every publish for want of the job's stamp. This is that
    command: it reads the href out of the built page and compares it with the href the resolver
    answers now, in this checkout, and names both when they differ.
    """
    here = os.path.dirname(os.path.abspath(__file__))
    page = os.path.join(here, 'index.html')
    if not os.path.exists(page):
        raise SystemExit('REFUSED: forms/index.html is not there, so there is no built page to read '
                         'back. The step that calls this runs after forms/build.py writes it.')
    html = open(page, encoding='utf-8').read()
    hrefs = re.findall(r'href="(/nursegulf/assets/index-[^"]+\.css)"', html)
    if not hrefs:
        raise SystemExit('REFUSED: the built page carries no site stylesheet link, so it would ship '
                         'unstyled. Expected an href matching /nursegulf/assets/index-*.css.')
    sys.path.insert(0, here)
    import build as forms_build  # build.py guards its work behind __main__, so importing it is inert
    want = forms_build.site_stylesheet()
    got = sorted(set(hrefs))
    if got != [want]:
        raise SystemExit('REFUSED: the built page carries a stylesheet the build did not resolve.\n'
                         f'  page holds:  {", ".join(got)}\n'
                         f'  build holds: {want}\n'
                         'The page is styled by a block no one is editing; rebuild it with forms/build.py.')
    print(f'twocopy: the built page carries the stylesheet the build holds ({want})')


if __name__ == '__main__':
    # twocopy takes no argument: it reads the built page and the resolver, both already in the tree.
    if len(sys.argv) < 3 and sys.argv[1:2] != ['twocopy']:
        raise SystemExit(__doc__)
    if sys.argv[1] == 'fingerprint':
        fingerprint(sys.argv[2])
    elif sys.argv[1] == 'stale':
        stale(sys.argv[2])
    elif sys.argv[1] == 'twocopy':
        twocopy()
    elif sys.argv[1] == 'message':
        message(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else 0,
                refresh=(len(sys.argv) > 4 and sys.argv[4] == 'refresh'))
    else:
        raise SystemExit(__doc__)
