#!/usr/bin/env python3
"""htmlparity.py - do the two hosts serve the same HTML for the same route?

Why this exists. On 16 Dec 2026 the two hosts stamped the same deploy-source (d7c2184c8aaa) and served
the same JavaScript bundle - all 34 asset sizes agreed after normalisation - while /mock/, /plan/,
/ready/ and /cases/ differed by 1,563 bytes of HTML. The splash fix lived in the INLINE BOOT SCRIPT
inside index.html, not in any chunk, so a build before d7c2184 shipped the old inline condition with a
byte-identical bundle. Every bundle-level guard agreed, including hostparity, and the designer-credit
splash kept rendering on the main host's exam page.

That is the gap this instrument closes: it compares the PRERENDERED HTML per route, and it hashes the
inline scripts separately because that is where this defect lived.

What it compares, and what it deliberately does not:
- The base path (/nursegulf/) and the hashed asset filenames are normalised, exactly as hostparity does,
  and nothing else. Those two are deployment artefacts: the same source built for two hosts differs in
  both, and a comparison that did not normalise them would be red on every run.
- Everything else in the HTML is compared as served, including the inline boot script, the meta tags,
  the inline JSON and the prerendered markup.

The LAG rule, same as hostparity: a two-phase publish serves the new build on one host before the other,
so a route that differs while the hosts are a generation apart on the sweep stamps is printed as LAG and
does not fail. When both hosts are on the same generation, a differing route FAILS.

Population. By default the nine routes that matter most: the four client-rendered routes that carry the
boot splash, the four that pageink covers, and the homepage. --all walks the served sitemap instead,
which is the right run for a daily pass rather than a half-hourly one: 248 routes is 496 requests.

Usage: python3 htmlparity.py [--all] [--json]
Exit: 0 same HTML everywhere at one generation, 1 a route differs, 3 NOT-RUN.
"""
import hashlib
import json
import os
import re
import sys
import time
import datetime
import urllib.request

HOSTS = (('pages.dev', 'https://nursegulf.pages.dev'),
         ('github.io', 'https://apdullah111.github.io/nursegulf'))
CORE = ('/', '/mock/', '/plan/', '/ready/', '/cases/',
        '/documents/', '/forms/', '/about/', '/credits/')
UA = {'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
                    '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'}
HASH = re.compile(rb'([A-Za-z0-9_./-]*?)-[A-Za-z0-9_-]{8}\.(js|css)\b')
INLINE = re.compile(rb'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', re.S)
STAMPB = re.compile(rb'last sweep \d+ \w+ \d+, \d\d:\d\d UTC')
STAMP = re.compile(r'last sweep (\d+ \w+ \d+, \d\d:\d\d) UTC')
MONTHS = {m: i + 1 for i, m in enumerate(
    ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'])}
PUBLISH_WINDOW_MIN = 60   # a stamp skew younger than this is a publish in flight, not a divergence


def fetch(base, path):
    r = urllib.request.Request(base + path + ('&' if '?' in path else '?') + 'cb=%d' % int(time.time() * 1000),
                               headers=UA)
    with urllib.request.urlopen(r, timeout=45) as x:
        return x.read()


def normalise(body):
    """Base path and hashed asset names only. Anything else left in is a real difference."""
    b = body.replace(b'/nursegulf/', b'/')
    return HASH.sub(rb'\1.\2', b)


def inline_hash(norm):
    """Hash of the inline scripts, concatenated in document order.

    This is the field that would have caught 16 Dec: the splash fix changed the boot condition inside an
    inline script, so the bundle hash was identical on both hosts while this one was not.
    """
    # Of the NORMALISED body, for the same reason the body hash is: the inline scripts carry the base
    # path and the hashed asset names, so hashing them raw is red on every run for a difference that is
    # the deployment's own. Measured 16 Dec 2026: after pages.dev published the splash fix, every route
    # had identical normalised body hashes and identical block counts while the raw inline hashes still
    # differed - a false positive of exactly this kind, caught by the instrument contradicting itself.
    blocks = INLINE.findall(norm)
    return hashlib.sha256(b'\n'.join(blocks)).hexdigest()[:16], len(blocks)


def stamp_of(body):
    m = STAMP.search(body.decode('utf-8', 'replace'))
    return m.group(1) if m else None


def stamp_age_minutes(stamp, now_min):
    """Age of a page's own sweep stamp, or None when the route carries none."""
    m = re.match(r'(\d+) (\w+) (\d+), (\d\d):(\d\d)', stamp or '')
    if not m or m.group(2) not in MONTHS:
        return None
    t = datetime.datetime(int(m.group(3)), MONTHS[m.group(2)], int(m.group(1)),
                          int(m.group(4)), int(m.group(5)), tzinfo=datetime.timezone.utc)
    return (now_min - t).total_seconds() / 60.0


def main():
    routes = list(CORE)
    if '--all' in sys.argv:
        try:
            sm = fetch(HOSTS[0][1], '/sitemap.xml').decode('utf-8', 'replace')
            paths = re.findall(r'<loc>([^<]+)</loc>', sm)
            routes = sorted({re.sub(r'^https?://[^/]+(/nursegulf)?', '', p) or '/' for p in paths})
        except Exception as e:
            print('htmlparity: sitemap unreadable (%s) - NOT-RUN' % str(e)[:60])
            return 3
    now_min = datetime.datetime.now(datetime.timezone.utc)
    rows, gens, bad = [], {}, 0
    for path in routes:
        row = {'route': path}
        for name, base in HOSTS:
            try:
                body = fetch(base, path)
            except Exception as e:
                row[name] = {'error': str(e)[:60]}
                bad += 1
                continue
            norm = normalise(body)
            ih, nblocks = inline_hash(norm)
            st = stamp_of(body)
            row[name] = {'bytes': len(body), 'norm_bytes': len(norm),
                         'sha': hashlib.sha256(norm).hexdigest()[:16], 'inline': ih, 'inline_blocks': nblocks,
                         'sha_nostamp': hashlib.sha256(STAMPB.sub(b'last sweep X UTC', norm)).hexdigest()[:16],
                         'stamp': st, 'stamp_age': stamp_age_minutes(st, now_min)}
            if st and name not in gens:
                gens[name] = st
        rows.append(row)
    level = len(gens) == 2 and gens.get('pages.dev') == gens.get('github.io')
    now = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    print('htmlparity: question - does this route serve the same HTML on both hosts, and if not, is the'
          ' difference a publish in flight?')
    print('htmlparity: %d route(s), read %s' % (len(rows), now))
    print('  generations: %s' % (', '.join('%s %s' % (h, gens.get(h, 'no stamp')) for h, _ in HOSTS)))
    print('  %-16s %-22s %-22s %s' % ('route', 'pages.dev', 'github.io', 'verdict'))
    diffs = []
    for row in rows:
        a, b = row.get(HOSTS[0][0]) or {}, row.get(HOSTS[1][0]) or {}
        if 'error' in a or 'error' in b:
            print('  %-16s %-22s %-22s NOT-RUN (%s)' % (row['route'], a.get('error', '-')[:20], b.get('error', '-')[:20],
                                                        (a.get('error') or b.get('error'))[:40]))
            bad += 1
            continue
        same_html = a['sha'] == b['sha']
        same_inline = a['inline'] == b['inline']
        # A route that carries its own sweep stamp can explain its own difference: a publish moves one
        # host first, so a stamp skew younger than the publish window is LAG rather than a divergence.
        # This is the case main named: after a publish, pages.dev's /forms/ stamp is behind for a while
        # and the instrument must not cry wolf on a page behaving exactly as designed.
        skew = None
        if a.get('stamp_age') is not None and b.get('stamp_age') is not None:
            skew = abs(a['stamp_age'] - b['stamp_age'])
        # WHICH CAUSE. If the two pages are identical once the sweep-stamp sentence is masked, the
        # difference is that one host has not rebuilt since the last sweep - the page is the same, the
        # host is behind - and it must say so rather than reading as "these hosts serve different
        # builds". github.io builds on push and pages.dev builds on command, so this will be the common
        # case, and a reader who cannot tell the two apart will stop reading the line.
        stamp_only = a.get('sha_nostamp') == b.get('sha_nostamp')
        if same_html and same_inline:
            v = 'same'
        elif stamp_only and not same_html:
            behind = HOSTS[0][0] if (a.get('stamp_age') or 0) > (b.get('stamp_age') or 0) else HOSTS[1][0]
            v = ('STALE-HOST: %s not rebuilt since its sweep; same page otherwise (%s vs %s)'
                 % (behind, a.get('stamp') or 'no stamp', b.get('stamp') or 'no stamp'))
            diffs.append(row['route'])
        elif skew is not None and skew > 0 and skew <= PUBLISH_WINDOW_MIN:
            v = 'LAG (stamp skew %.0f min, inside the %d-min publish window)' % (skew, PUBLISH_WINDOW_MIN)
        elif same_html and not same_inline:
            v = 'INLINE DIFFERS'
            diffs.append(row['route'])
        elif level:
            v = 'DIFFERS'
            diffs.append(row['route'])
        else:
            v = 'LAG (a generation apart, informational)'
        # The inline block COUNT is on every line, agreeing or not: on 16 Dec the whole diagnosis was
        # six blocks against five, which is cheaper to read than any diff and would have caught it alone.
        print('  %-16s %-30s %-30s %s' % (
            row['route'],
            '%d B inl=%d %s' % (a['bytes'], a['inline_blocks'], a['sha'][:8]),
            '%d B inl=%d %s' % (b['bytes'], b['inline_blocks'], b['sha'][:8]),
            v))
        if not same_html:
            print('  %-16s inline hash %s/%s | normalised bytes %d vs %d (%+d)%s'
                  % ('', a['inline'], b['inline'], a['norm_bytes'], b['norm_bytes'],
                     b['norm_bytes'] - a['norm_bytes'],
                     '' if skew is None else ' | stamp skew %.1f min' % skew))
    if '--json' in sys.argv:
        json.dump({'at': now, 'rows': rows, 'generations': gens, 'diffs': diffs},
                  open('/tmp/htmlparity.json', 'w'), indent=1)
    if bad:
        print('htmlparity: %d route(s) could not be read - NOT-RUN for those' % bad)
        return 3
    if diffs:
        print('htmlparity: %d route(s) differ at one generation: %s' % (len(diffs), ', '.join(diffs)))
        print('  exit 1')
        return 1
    print('htmlparity: every route serves the same HTML at one generation')
    print('  exit 0')
    return 0


if __name__ == '__main__':
    sys.exit(main())
