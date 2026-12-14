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
for h in HOSTS:
    plain={s:c for (hh,s,b,c) in res if hh==h and not b}
    bust={s:c for (hh,s,b,c) in res if hh==h and b}
    stale=[s for s in ids if plain.get(s)==200 and bust.get(s)==404]
    both404=[s for s in ids if plain.get(s)==404 and bust.get(s)==404]
    other=[(s,plain.get(s),bust.get(s)) for s in ids if s not in stale and s not in both404]
    print('%s: %d ids | stale(200 plain/404 busted) %d | 404 both %d | other %d'%(h,len(ids),len(stale),len(both404),len(other)))
    if stale: print('   stale ids: '+' '.join(stale))
    if other: print('   other: %s'%other[:5])
