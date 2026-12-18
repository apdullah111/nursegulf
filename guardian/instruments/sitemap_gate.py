#!/usr/bin/env python3
"""Does every URL the sitemap announces still answer as itself.

WHY THIS EXISTS: a retired page that answers 404 is finished. A retired page that answers 404 while
the sitemap still lists it is a crawl error against the property, and a URL that answers 200 by
redirecting somewhere else passes a status check while announcing a page it no longer serves. The
sitemap is the announcement half of a retirement, and this is the instrument that reads it.

WHAT IT REPORTS: the URL count, the ids (full URLs) of every non-200, and every URL that answers a
redirect with the location it points at - because the final URL matters as much as the code. A count
alone sends the next reader looking; the ids are already in hand when the fetch happens, so they are
printed.

WHAT IT DOES NOT COVER: whether a 200 page is the page it claims to be (that is the parity and
content instruments' ground), and whether Google has crawled any of it. This is the site's own
answer about its own announcement.

REDIRECTS ARE NOT FOLLOWED, deliberately: urllib follows them by default, which would turn a
redirecting URL into a silent 200 and hide exactly the case this instrument exists to find.

Usage: python3 sitemap_gate.py [host]              exit 0 all 200 and no redirects; exit 1 otherwise;
                                                   exit 3 when the sitemap itself cannot be read.
       python3 sitemap_gate.py [host] --selftest   append one URL that cannot exist and require the
                                                   instrument to report exactly one non-200. A gate
                                                   that has never been shown failing is a gate nobody
                                                   should trust, so this runs with the daily pass.
"""
import re
import sys
import urllib.request
import urllib.error
from concurrent.futures import ThreadPoolExecutor

HOSTS = {'pages': 'https://nursegulf.pages.dev', 'gh': 'https://apdullah111.github.io/nursegulf'}
HOST = sys.argv[1] if len(sys.argv) > 1 else 'pages'
BASE = HOSTS[HOST]


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = urllib.request.build_opener(NoRedirect)


def fetch(url, timeout=25):
    req = urllib.request.Request(url, headers={'User-Agent': 'nursegulf-guardian'})
    try:
        with OPENER.open(req, timeout=timeout) as r:
            body = r.read(8192).decode('utf-8', 'replace').lower()
            # A 200 IS NOT A PAGE. The site answers some withdrawn hospital paths with a 993-byte
            # tombstone carrying <meta name="robots" content="noindex">. A status check passes it,
            # which would let a sitemap entry point at a page the site tells crawlers to ignore - the
            # same failure as a 404 for a URL the sitemap ANNOUNCES.
            if 'noindex' in body or 'this hospital page has been removed' in body:
                return url, r.status, 'NOINDEX-OR-TOMBSTONE'
            return url, r.status, None
    except urllib.error.HTTPError as e:
        loc = e.headers.get('Location') if e.headers else None
        return url, e.code, loc
    except Exception:
        return url, None, None


def main():
    sm_url = BASE + '/sitemap.xml'
    try:
        with urllib.request.urlopen(urllib.request.Request(sm_url, headers={'User-Agent': 'nursegulf-guardian'}), timeout=30) as r:
            xml = r.read().decode('utf-8', 'replace')
    except Exception as e:
        print('NOT-RUN: could not read %s (%s)' % (sm_url, e))
        sys.exit(3)
    locs = [l.strip() for l in re.findall(r'<loc>([^<]+)</loc>', xml)]
    selftest = '--selftest' in sys.argv
    if selftest:
        locs = locs + [BASE + '/this-url-cannot-exist-%d/' % int(__import__('time').time())]
    if not locs:
        print('NOT-RUN: %s carried no <loc> entries' % sm_url)
        sys.exit(3)
    with ThreadPoolExecutor(max_workers=16) as ex:
        res = list(ex.map(fetch, locs))
    bad = [(u, c) for (u, c, loc) in res if c != 200]
    noindex = [(u, c) for (u, c, loc) in res if loc == 'NOINDEX-OR-TOMBSTONE']
    redirects = [(u, c, loc) for (u, c, loc) in res if c in (301, 302, 303, 307, 308)]
    print('sitemap: %d URLs, %d non-200, %d redirecting, %d noindex-or-tombstone (host %s)' %
          (len(locs), len(bad), len(redirects), len(noindex), BASE))
    for u, c in noindex:
        print('  NOINDEX/TOMBSTONE %s %s' % (c, u))
    for u, c in bad:
        print('  NON-200 %s %s' % (c, u))
    for u, c, loc in redirects:
        print('  REDIRECT %s -> %s (announced as %s)' % (c, loc, u))
    if selftest:
        if len(bad) == 1 and 'this-url-cannot-exist' in bad[0][0]:
            print('  SELFTEST PASS: the injected URL was the only non-200, so this gate can fail and says so')
            return
        print('  SELFTEST FAIL: expected exactly one non-200 and it to be the injected URL, got %d' % len(bad))
        sys.exit(1)
    if bad or redirects or noindex:
        sys.exit(1)


if __name__ == '__main__':
    main()
