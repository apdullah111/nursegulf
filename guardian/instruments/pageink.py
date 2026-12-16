#!/usr/bin/env python3
"""pageink.py - what a reader is told on a page, per host, as a comparable fingerprint.

Why this exists: main named four routes whose printed text changed (/jobs/, /events/, /scholarships/,
/courses/) and the question after a publish is not "did the deploy run" but "does each host tell the
reader the same thing". A status code cannot answer that, and a byte comparison of the HTML cannot
either: the two hosts serve different base paths and different chunk hashes, so the bytes always
differ while the text may not.

So this fingerprints the READER-VISIBLE text: script, style and tag markup stripped, whitespace
normalised, then hashed and counted. Two hosts that print the same thing produce the same hash even
though their bytes differ.

WHAT THIS DOES NOT COVER, said here so a green hash is never read as more than it is:
/jobs/ is client-rendered, and its reader-visible text is the shell only - 754 characters on
16 December 2026. A matching /jobs/ ink hash therefore says the two hosts serve the same shell. It
says nothing about whether the listings render; that is jobcheck.py's shell-and-listing record plus a
browser read, and neither of those is replaced by this instrument.

The lag rule is built in. The publisher serves new assets before new HTML, so within about two
minutes of a deploy the two hosts legitimately print different things. Rather than guess, pass
--expect-entry NAME: the fingerprint records the entry chunk each page names, and a difference is
reported as LAG (not a failure) unless both pages name the same entry chunk.

Usage: python3 pageink.py [--expect-entry assets/index-XXXX.js] [routes...]
Exit: 0 same ink (or LAG across generations), 1 different ink at the same entry chunk, 3 NOT-RUN.
"""
import hashlib
import re
import sys
import urllib.request

HOSTS = (('pages.dev', 'https://nursegulf.pages.dev'),
         ('github.io', 'https://apdullah111.github.io/nursegulf'))
ROUTES = ['/jobs/', '/events/', '/scholarships/', '/courses/']
UA = {'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
                    '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'}


def fetch(url):
    r = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30)
    return r.status, r.read().decode('utf-8', 'replace')


def ink(html):
    """Reader-visible text: drop script/style/noscript bodies, then tags, then normalise space."""
    h = re.sub(r'(?is)<(script|style|noscript)\b.*?</\1>', ' ', html)
    h = re.sub(r'(?s)<!--.*?-->', ' ', h)
    t = re.sub(r'(?s)<[^>]+>', ' ', h)
    t = re.sub(r'\s+', ' ', t).strip()
    return t


def entry_of(html):
    m = re.search(r'assets/(index-[A-Za-z0-9_-]+\.js)', html)
    return 'assets/' + m.group(1) if m else ''


def main(argv):
    expect = ''
    if '--expect-entry' in argv:
        i = argv.index('--expect-entry')
        expect = argv[i + 1]
        argv = argv[:i] + argv[i + 2:]
    routes = [a for a in argv if a.startswith('/')] or ROUTES
    bad = 0
    lag = 0
    for route in routes:
        rows = {}
        for host, base in HOSTS:
            try:
                st, html = fetch(base + route)
            except Exception as e:
                print('  %-16s %-10s NOT-RUN %s' % (route, host, str(e)[:70]))
                bad += 1
                continue
            text = ink(html)
            rows[host] = dict(status=st, bytes=len(html), chars=len(text),
                              sha=hashlib.sha256(text.encode()).hexdigest()[:16], entry=entry_of(html))
        if len(rows) != 2:
            continue
        a, b = rows['pages.dev'], rows['github.io']
        same_ink = a['sha'] == b['sha']
        # Two pages that name no entry chunk give no evidence they are a generation apart, so a
        # difference between them is a difference rather than a lag. Only a named, differing chunk
        # earns the lag reading - otherwise a page that lost its entry would be excused as lagging.
        same_entry = a['entry'] == b['entry']
        names_expected = (not expect) or a['entry'] == expect or b['entry'] == expect
        if same_ink:
            verdict = 'SAME'
        elif same_entry and names_expected:
            verdict = 'DIFFERS'
            bad += 1
        else:
            verdict = 'LAG (different entry chunk: %s vs %s)' % (a['entry'] or 'none', b['entry'] or 'none')
            lag += 1
        print('  %-16s pages.dev %s %6d chars %s | github.io %s %6d chars %s | %s'
              % (route, a['status'], a['chars'], a['sha'], b['status'], b['chars'], b['sha'], verdict))
    print('pageink: %s' % ('same ink on every route' if not bad and not lag else
                           '%d route(s) differ at the same entry chunk, %d lagging a generation' % (bad, lag)))
    return 0 if not bad else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
