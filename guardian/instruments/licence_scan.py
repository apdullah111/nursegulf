#!/usr/bin/env python3
"""Licence scan over the sitemap: which pages carry restriction language.

Fetches every sitemap URL, strips script/style, and flags pages whose text carries a phrase that
asserts a restriction (all rights reserved, may not be reproduced, not open access, permission
required). A cited document that states no reuse terms is not a violation; a document whose own
text prohibits reproduction is. Reports the population it counted.

Not covered: the text inside the PDFs the pages serve. On 14 Dec this scan was clean on /documents/
while six of the 64 PDFs behind it carried an explicit prohibition - a page-level scan cannot see
inside a linked file. That is a separate instrument, not a wider regex.
"""
import re, sys, time, urllib.request, collections
from concurrent.futures import ThreadPoolExecutor
BASE='https://nursegulf.pages.dev'
# TIGHT rule (what we act on): a restriction phrase, or a copyright line that carries a year or an
# owner. A bare "copyright" word no longer flags - on 14 Dec it flagged /documents/ only because a
# card's Version field reads "Copyright 2015, 2023".
# A strong phrase asserts a restriction on its own.
PATS=[r'all rights reserved',r'may not be reproduced',r'shall not be copied',r'not open access',
      r'permission (is )?required',r'without (the )?(prior )?written permission',
      r'no part of this (publication|article|book) may',r'reproduction (is )?prohibited']
# A copyright line only counts when a restriction word sits near it. "Version Copyright 2015, 2023"
# in a card's metadata is a version label, not a restriction, and flagged /documents/ on 14 Dec.
COPY=re.compile(r'(©\s*\d{4}|copyright\s*(©|\(c\))?\s*\d{4})')
NEAR=re.compile(r'(reserved|reproduc|copied|permission|prohibit|disseminat|restrict)')
# LOOSE rule (what the earlier instrument used), reported alongside so the change of rule is visible
# and a future reader can see what tightening hid.
LOOSE=list(PATS)+[r'copyright']
WORKERS=3        # three, not ten: 248 URLs in one burst from one address is us hammering our own host
SPACING=0.12     # seconds between requests within a worker
def get(u):
    time.sleep(SPACING)
    try:
        r=urllib.request.Request(u, headers={'User-Agent':'nursegulf-guardian'})
        with urllib.request.urlopen(r, timeout=25) as x: return u, x.status, x.read().decode('utf-8','replace')
    except Exception as e: return u, getattr(e,'code',None), ''
sm=urllib.request.urlopen(urllib.request.Request(BASE+'/sitemap.xml',headers={'User-Agent':'ng'}),timeout=25).read().decode()
urls=re.findall(r'<loc>([^<]+)</loc>', sm)
print('licence_scan: population %d sitemap URLs'%len(urls))
hits=[]; throttled=[]; loose_only=[]
with ThreadPoolExecutor(max_workers=WORKERS) as ex:
    for u,st,h in ex.map(get,urls):
        if st in (429,503):
            throttled.append(u); continue
        if st!=200: continue
        body=re.sub(r'<script[\s\S]*?</script>|<style[\s\S]*?</style>','',h)
        txt=re.sub(r'<[^>]+>',' ',body).lower()
        found=[p for p in PATS if re.search(p, txt)]
        for m in COPY.finditer(txt):
            if NEAR.search(txt[max(0,m.start()-90):m.start()+120]): found.append('copyright line near a restriction word'); break
        if found: hits.append((u,found[:3]))
        loose=[p for p in LOOSE if re.search(p, txt)]
        if loose and not found: loose_only.append((u,loose[-1]))
if throttled:
    print('  NOT-RUN: %d of %d requests answered 429/503 - that is our own request rate, not a property'
          ' of the pages. Nothing below is a finding.'%(len(throttled),len(urls)))
    print('  throttled sample: %s'%', '.join(u.replace(BASE,'') for u in throttled[:3]))
    sys.exit(3)
print('  pages with restriction language: %d of %d'%(len(hits),len(urls)))
for u,f in hits[:20]: print('   %-70s %s'%(u.replace(BASE,''),f))
print('  loose rule (bare "copyright" counted too) would flag %d page(s)'%(len(hits)+len(loose_only)))
for u,f in loose_only[:10]: print('     loose only, not acted on: %-58s %s'%(u.replace(BASE,''),f))
