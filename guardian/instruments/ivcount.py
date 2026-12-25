#!/usr/bin/env python3
"""ivcount.py - does the interview index promise more than the interview pages deliver?

WHY THIS EXISTS: the /interview/ intro told readers they would get "the questions with the reasoning
behind the right answer, and the same set as a test you can take one question at a time". Some sets
are reported only: a list of what was asked, with no reasoning block and no test. A promise the pages
do not keep is a copy defect, and it is invisible unless both sides are counted.

WHAT IT PROVES, per interview page: how many question items carry a reasoning block (iv-q with
iv-why), how many are a bare asked-question list (iv-asked-q), and whether the page offers a Test
yourself link. It then prints the pages that are reported-only, and the intro paragraph as served.

DOES NOT COVER: whether the reasoning is correct, whether a set that renders is complete, or anything
behind the auth gate. Counts only, from the served HTML.

USAGE: python3 ivcount.py [base]        exit 0 always; the finding is in the printed lists
"""
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'https://nursegulf.pages.dev').rstrip('/')
UA = {'User-Agent': 'Mozilla/5.0 Chrome/157'}


def fetch(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode('utf-8', 'replace')


def count(html, cls):
    return len(re.findall(r'class="[^"]*\b%s\b[^"]*"' % re.escape(cls), html))


sm = fetch(BASE + '/sitemap.xml')
urls = [u for u in re.findall(r'<loc>([^<]+)</loc>', sm) if re.search(r'/interview/[^/]+/?$', u)]
print('interview pages in the sitemap: %d' % len(urls))


def audit(u):
    try:
        html = fetch(u)
    except Exception as e:
        return (u, None, None, None, str(e)[:40])
    return (u, count(html, 'iv-q'), count(html, 'iv-asked-q'), len(re.findall(r'Test yourself', html, flags=re.I)), None)


rows = []
with ThreadPoolExecutor(max_workers=10) as ex:
    for r in ex.map(audit, urls):
        rows.append(r)

errs = [r for r in rows if r[1] is None]
if errs:
    print('  fetch failures: %d' % len(errs))
    for u, _, _, _, e in errs[:5]:
        print('   ', u, e)

reported_only = [(u, asked) for u, q, asked, t, e in rows if q == 0 and asked and asked > 0]
with_reasoning = [(u, q) for u, q, asked, t, e in rows if q]
no_test = [(u, q) for u, q, asked, t, e in rows if q and t == 0]
empty = [(u,) for u, q, asked, t, e in rows if not q and not asked]

print('  pages with reasoning blocks: %d' % len(with_reasoning))
print('  pages REPORTED ONLY (asked questions, zero reasoning blocks): %d' % len(reported_only))
for u, asked in sorted(reported_only, key=lambda x: -x[1]):
    print('    %-46s %d asked questions, 0 reasoning blocks' % (u.replace(BASE, ''), asked))
print('  pages with reasoning but no Test yourself link: %d' % len(no_test))
for u, q in sorted(no_test)[:10]:
    print('    %-46s %d items' % (u.replace(BASE, ''), q))
if empty:
    print('  pages with neither: %d  %s' % (len(empty), ' '.join(u.replace(BASE, '') for (u,) in empty[:5])))

idx = fetch(BASE + '/interview/')
# strip scripts first: the stale-bundle overlay's own markup is a <p> inside a JavaScript string, and a
# draft of this instrument quoted that as the intro paragraph
idx = re.sub(r'<script\b[\s\S]*?</script>', ' ', idx, flags=re.I)
idx = re.sub(r'<style\b[\s\S]*?</style>', ' ', idx, flags=re.I)
m = re.search(r'(<p[^>]*>)([^<]{80,400})(</p>)', idx)
print('\nintro paragraph as served:')
print('  ' + (re.sub(r'\s+', ' ', m.group(2)).strip() if m else 'NOT FOUND in the served HTML (client-rendered)'))
print('DOES NOT COVER: whether the reasoning is right, whether a set is complete, or anything behind the gate.')
