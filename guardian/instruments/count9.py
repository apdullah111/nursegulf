#!/usr/bin/env python3
"""count9.py - a nine-route census of what the served HTML carries, without a browser.

WHY THIS EXISTS: the routes that matter most can all answer 200 while one of them loses its title,
its h1 or most of its text. This reads each route's served HTML and prints the things a page needs
to be a page: status, title, h1 count and text, visible characters and bytes.

WHAT IT PROVES: for nine routes, the served document has a title, exactly one h1, and visible text;
and the sitemap's declared URL count.

DOES NOT COVER: rendering (that is sweep.js and measure.js), whether the copy is right, whether a
page's content is complete after JavaScript, or whether any URL beyond the nine answers.

USAGE: python3 count9.py [base]
"""
import re
import sys
import urllib.request

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'https://nursegulf.pages.dev').rstrip('/')
ROUTES = ['/', '/interview/', '/cv/', '/jobs/', '/events/', '/plan/', '/scholarships/', '/credits/', '/sim/']
UA = {'User-Agent': 'Mozilla/5.0 Chrome/157'}


def fetch(path):
    req = urllib.request.Request(BASE + path, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.status, r.read().decode('utf-8', 'replace')


def strip_script(html):
    """Remove script, style and comments. An <h1> inside a JavaScript string is not a heading on
    the page. A draft of this instrument counted the stale-bundle overlay's own markup as the first
    h1 on all nine routes and called every one of them broken."""
    s = re.sub(r'<!--[\s\S]*?-->', ' ', html)
    s = re.sub(r'<script\b[\s\S]*?</script>', ' ', s, flags=re.I)
    s = re.sub(r'<style\b[\s\S]*?</style>', ' ', s, flags=re.I)
    return s


def visible_text(html):
    s = re.sub(r'<!--[\s\S]*?-->', ' ', html)
    s = re.sub(r'<script\b[\s\S]*?</script>', ' ', s, flags=re.I)
    s = re.sub(r'<style\b[\s\S]*?</style>', ' ', s, flags=re.I)
    s = re.sub(r'<[^>]+>', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()


print('nine-route census of the served HTML   %s' % BASE)
bad = []
for route in ROUTES:
    try:
        status, html = fetch(route)
    except Exception as e:
        print('%-15s FAIL %s' % (route, str(e)[:60]))
        bad.append(route)
        continue
    title = re.search(r'<title[^>]*>([\s\S]*?)</title>', html, flags=re.I)
    title = re.sub(r'\s+', ' ', title.group(1)).strip() if title else ''
    h1s = re.findall(r'<h1[^>]*>([\s\S]*?)</h1>', strip_script(html), flags=re.I)
    h1 = re.sub(r'<[^>]+>', ' ', h1s[0]).strip() if h1s else ''
    h1 = re.sub(r'\s+', ' ', h1)
    text = visible_text(html)
    flags = []
    if status != 200:
        flags.append('status %d' % status)
    if not title:
        flags.append('NO TITLE')
    if len(h1s) != 1:
        flags.append('h1 count %d' % len(h1s))
    if len(text) < 200:
        flags.append('thin text %d' % len(text))
    if flags:
        bad.append(route)
    print('%-15s %3d  title %-42s h1 %-34s chars %5d bytes %6d  %s'
          % (route, status, title[:42], (h1 or '-')[:34], len(text), len(html), ('FLAGS: ' + ', '.join(flags)) if flags else 'ok'))

try:
    status, sm = fetch('/sitemap.xml')
    locs = re.findall(r'<loc>([^<]+)</loc>', sm)
    print('sitemap.xml     %3d  %d URLs declared' % (status, len(locs)))
except Exception as e:
    print('sitemap.xml     FAIL %s' % str(e)[:60])

print('verdict: %d of %d routes clean%s' % (len(ROUTES) - len(bad), len(ROUTES), ('; flagged: ' + ', '.join(bad)) if bad else ''))
print('DOES NOT COVER: rendering, correctness of copy, content added by JavaScript, or any URL beyond these nine.')
