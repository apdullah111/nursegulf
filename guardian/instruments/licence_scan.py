import re, sys, urllib.request, xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

BASE = 'https://nursegulf.pages.dev'
UA = {'User-Agent': 'Mozilla/5.0 Chrome/157'}

def fetch(url, timeout=25):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, r.read().decode('utf-8', 'replace')

def text_of(html):
    s = re.sub(r'<!--[\s\S]*?-->', ' ', html)
    s = re.sub(r'<script\b[\s\S]*?</script>', ' ', s, flags=re.I)
    s = re.sub(r'<style\b[\s\S]*?</style>', ' ', s, flags=re.I)
    s = re.sub(r'<[^>]+>', ' ', s)
    s = s.replace('&nbsp;', ' ').replace('&amp;', '&').replace('&#39;', "'").replace('&quot;', '"')
    return re.sub(r'\s+', ' ', s).strip()

st, sm = fetch(BASE + '/sitemap.xml')
locs = re.findall(r'<loc>([^<]+)</loc>', sm)
print('sitemap %s  %d URLs' % (st, len(locs)))

def check(url):
    try:
        code, html = fetch(url)
        return url, code, html
    except Exception as e:
        return url, 'ERR:%s' % str(e)[:40], ''

bad = []
pages = {}
with ThreadPoolExecutor(max_workers=10) as ex:
    for url, code, html in ex.map(check, locs):
        if code != 200:
            bad.append((url, code))
        else:
            pages[url] = text_of(html)
print('sitemap URLs answering 200: %d of %d' % (len(pages), len(locs)))
for u, c in bad[:10]:
    print('  NOT 200:', u, c)

PHRASES = [
    r'all rights reserved',
    r'duplication or distribution prohibited',
    r'may not be reproduced',
    r'not open access',
    r'reproduction prohibited',
    r'without (?:prior )?(?:written )?permission',
    r'\(c\)',
    r'©',
]
hits = {}
for url, text in pages.items():
    for p in PHRASES:
        for m in re.finditer(p, text, flags=re.I):
            a = max(0, m.start() - 90)
            b = min(len(text), m.end() + 90)
            hits.setdefault(url, []).append((p, text[a:b]))
print('\npages carrying restriction-shaped language: %d' % len(hits))
for url in sorted(hits):
    for p, ctx in hits[url][:3]:
        print('  %s [%s] ... %s ...' % (url.replace(BASE, ''), p, ctx))
