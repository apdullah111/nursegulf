#!/usr/bin/env python3
"""Two helpers for the scheduled re-check, so the workflow stays a few lines of shell.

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
      The page's CSS exists twice on purpose: BASE_CSS in forms/build.py, which bakes it into every
      rebuilt document, and the same block inlined in forms/index.html, which is what a reader
      actually loads. They are kept byte-identical by hand, and a hand edit to one of them is the
      one change no other check on this page would notice - the fingerprint watches the documents,
      not the stylesheet. This fails when they differ and names the first line that differs.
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


# The opening tag is matched loosely on purpose: a copy whose <style> tag picked up an attribute
# still has a style block, and reporting it as "no style block at all" would send the reader
# looking for a deleted stylesheet. The tag itself is inside the compared text, so the
# attribute then shows up as line 1 differing, which is what it is.
STYLE = re.compile(r'<style[^>]*>.*?</style>', re.S)


def style_block(text, where):
    """The inline <style> block of one copy, or exit: a missing block is the failure, not a pass."""
    m = STYLE.search(text)
    if not m:
        raise SystemExit(f'two-copy: FAILED - {where} has no <style> block at all')
    return m.group(0)


def two_copy_problem(build_text, served_text):
    """None when the two copies agree, else a one-line account of the first difference.

    Compares the whole block including the tags, because a stray attribute on <style> is the same
    class of hand edit as a stray rule inside it.
    """
    a = style_block(build_text, 'forms/build.py')
    b = style_block(served_text, 'forms/index.html')
    if a == b:
        return None
    al, bl = a.splitlines(), b.splitlines()
    for i, (x, y) in enumerate(zip(al, bl), 1):
        if x != y:
            return (f'line {i} differs: build.py has {x.strip()[:70]!r}, '
                    f'index.html has {y.strip()[:70]!r}')
    return (f'the copies differ after line {min(len(al), len(bl))} but every line matches up to '
            f'there, which a plain text edit should not produce; compare the two blocks by hand '
            f'(build.py has {len(al)} lines, index.html has {len(bl)})')


def two_copy(here=None):
    here = here or os.path.dirname(os.path.abspath(__file__))
    with open(os.path.join(here, 'build.py'), encoding='utf-8') as f:
        build_text = f.read()
    with open(os.path.join(here, 'index.html'), encoding='utf-8') as f:
        served_text = f.read()
    problem = two_copy_problem(build_text, served_text)
    if problem:
        print(f'two-copy: FAILED - the inline CSS differs between the two copies. {problem}')
        print('Both are edited by hand and both are served: build.py bakes it into every rebuilt '
              'document, index.html is what a reader loads today. Make the same edit in both.')
        raise SystemExit(1)
    print(f'two-copy: ok - {len(style_block(build_text, "build.py"))} bytes identical in '
          f'forms/build.py and forms/index.html')


if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == 'twocopy':
        two_copy()
        raise SystemExit(0)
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
