#!/usr/bin/env python3
"""Served edge probe: every retired interview id that still answers 200 on a host."""
import urllib.request, urllib.error, json, time, sys
from concurrent.futures import ThreadPoolExecutor
import os
CAND=[os.path.join(os.path.dirname(os.path.abspath(__file__)),'edge-population.txt'),
      '/tmp/ngrepo/guardian/edge-population.txt','/tmp/guardian/guardian/edge-population.txt']
POP=next((c for c in CAND if os.path.exists(c)), None)
if not POP:
    print('NOT-RUN: edge-population.txt not found in %s'%CAND); sys.exit(2)
ids=[]; f=False
for line in open(POP):
    line=line.strip()
    if line.startswith('== STALE'): f=True; continue
    if line.startswith('== '): f=False; continue
    if f and line: ids.append(line)
HOSTS={'pages.dev':'https://nursegulf.pages.dev','github.io':'https://apdullah111.github.io/nursegulf'}
def probe(a):
    host,slug,bust=a
    url='%s/interview/%s/'%(HOSTS[host],slug)
    if bust: url+='?cb=%d'%int(time.time()*1000)
    req=urllib.request.Request(url, headers={'User-Agent':'nursegulf-guardian','Cache-Control':'no-cache','Pragma':'no-cache'})
    try:
        with urllib.request.urlopen(req, timeout=25) as r: return (host,slug,bust,r.status)
    except urllib.error.HTTPError as e: return (host,slug,bust,e.code)
    except Exception: return (host,slug,bust,None)
jobs=[(h,s,b) for h in HOSTS for s in ids for b in (False,True)]
t0=time.time()
with ThreadPoolExecutor(max_workers=16) as ex: res=list(ex.map(probe,jobs))
print('probed %d requests over %d ids on %d hosts in %.1fs'%(len(res),len(ids),len(HOSTS),time.time()-t0))
# THE BUCKET NAMES SAY WHAT THIS PROBE KNOWS, NOT WHAT THE EDGE IS (main's ruling, 18 Dec 09:59 Cairo).
# This probe asks from ONE vantage. On 18 Dec the same id read "404 at both" at 08:25Z and "200 here / 404 at
# origin" at 09:57Z with nothing changed at origin: pages.dev moved from 38 + 1 to 39 + 0 because one colo held a
# stale copy and another did not. A single-vantage probe cannot tell a per-POP cache from a uniformly stale edge,
# so the count is a fact about the vantage, never a statement about the whole edge. A flip in these numbers is not
# by itself a change in the world; check the origin (a cache-busted request) before saying anything moved.
for h in HOSTS:
    plain={s:c for (hh,s,b,c) in res if hh==h and not b}
    bust={s:c for (hh,s,b,c) in res if hh==h and b}
    here200=[s for s in ids if plain.get(s)==200 and bust.get(s)==404]
    both404=[s for s in ids if plain.get(s)==404 and bust.get(s)==404]
    other=[(s,plain.get(s),bust.get(s)) for s in ids if s not in here200 and s not in both404]
    print('%s: %d ids | this vantage saw 200 / origin said 404 %d | 404 at both %d | other %d'%(h,len(ids),len(here200),len(both404),len(other)))
    if here200: print('   ids this vantage saw 200 for: '+' '.join(here200))
    if other: print('   other: %s'%other[:5])
