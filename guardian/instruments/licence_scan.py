#!/usr/bin/env python3
"""Licence scan over the sitemap: which pages carry restriction language.

Fetches every sitemap URL, strips script/style, and flags pages whose text carries a phrase that
asserts a restriction (all rights reserved, may not be reproduced, not open access, permission
required). A cited document that states no reuse terms is not a violation; a document whose own
text prohibits reproduction is. Reports the population it counted.
"""
import re, sys, urllib.request, collections
from concurrent.futures import ThreadPoolExecutor
BASE='https://nursegulf.pages.dev'
PATS=[r'all rights reserved',r'may not be reproduced',r'not open access',r'permission (is )?required',
      r'no part of this (publication|article|book) may',r'©\s*\d{4}',r'copyright']
def get(u):
    try:
        r=urllib.request.Request(u, headers={'User-Agent':'nursegulf-guardian'})
        with urllib.request.urlopen(r, timeout=25) as x: return u, x.status, x.read().decode('utf-8','replace')
    except Exception as e: return u, getattr(e,'code',None), ''
sm=urllib.request.urlopen(urllib.request.Request(BASE+'/sitemap.xml',headers={'User-Agent':'ng'}),timeout=25).read().decode()
urls=re.findall(r'<loc>([^<]+)</loc>', sm)
print('licence_scan: population %d sitemap URLs'%len(urls))
hits=[]
with ThreadPoolExecutor(max_workers=10) as ex:
    for u,st,h in ex.map(get,urls):
        if st!=200: continue
        body=re.sub(r'<script[\s\S]*?</script>|<style[\s\S]*?</style>','',h)
        txt=re.sub(r'<[^>]+>',' ',body).lower()
        found=[p for p in PATS if re.search(p, txt)]
        if found: hits.append((u,found[:3]))
print('  pages with restriction language: %d of %d'%(len(hits),len(urls)))
for u,f in hits[:20]: print('   %-70s %s'%(u.replace(BASE,''),f))
