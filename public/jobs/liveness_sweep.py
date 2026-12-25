#!/usr/bin/env python3
"""Sweep every posting URL in the emitted feed and record its HTTP status.

Rules (owner, 2026-12-08): only a definite 404 or 410 is dead. A 403, 429, 5xx,
timeout or connection error is unknown and the row stays. Hosts behind a WAF answer
404 for live postings, so a 404 there is unknown too. Resumable: results persist in
liveness.json and each run spends a bounded budget.
"""
import json,time,sys,os,urllib.request,urllib.error,concurrent.futures as cf,datetime
from throttle import pace
BASE='/downloads/nursegulf'
OUT=f'{BASE}/liveness.json'
FEED=f'{BASE}/index.json'
UA={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36','Accept':'text/html,application/xhtml+xml','Accept-Language':'en'}
DEAD={404,410}
WAF_HOSTS=('jobs.lifepointhealth.net','jobs.chs.net','www.laumcrh.com')  # LAU answers 404 to one request and 200 to the next
def host(u):
    try: return urllib.parse.urlsplit(u).netloc
    except Exception: return ''
import urllib.parse
def probe(u):
    pace(u)
    for method in ('HEAD','GET'):
        try:
            req=urllib.request.Request(u,method=method,headers=UA)
            with urllib.request.urlopen(req,timeout=12) as r:
                return r.status
        except urllib.error.HTTPError as e:
            if method=='HEAD' and e.code in (400,403,405,429,501): continue
            return e.code
        except Exception:
            if method=='HEAD': continue
            return None
    return None
def classify(u,s):
    if s is None: return 'unknown'
    if s in DEAD:
        if s==404 and any(h in u for h in WAF_HOSTS): return 'unknown'
        return 'dead'
    if s in (403,429) or s>=500: return 'unknown'
    if 200<=s<400: return 'alive'
    return 'unknown'
def main():
    budget=float(os.environ.get('BUDGET','100')); workers=int(os.environ.get('WORKERS','12'))
    d=json.load(open(FEED))
    urls=[]
    for c in d['countries']:
        for j in c['jobs']:
            u=j.get('url')
            if u and u not in urls: urls.append(u)
    try: res=json.load(open(OUT))
    except Exception: res={}
    today=datetime.date.today().isoformat()
    todo=[u for u in urls if not (res.get(u,{}).get('t')==today and res[u].get('s') is not None)]
    if not todo:
        # re-check everything once a day; when today's pass is complete, report
        pass
    t0=time.time(); done=0
    def work(u):
        s=probe(u)
        if classify(u,s)=='dead':
            time.sleep(1.5); s2=probe(u)
            if s2 is not None: s=s2
        return u,s
    with cf.ThreadPoolExecutor(max_workers=workers) as ex:
        futs={ex.submit(work,u):u for u in todo}
        for f in cf.as_completed(futs):
            try: u,s=f.result()
            except Exception: continue
            res[u]={'t':today,'s':s,'c':classify(u,s)}
            done+=1
            if done%100==0:
                json.dump(res,open(OUT,'w'))
            if time.time()-t0>budget:
                for x in futs:
                    x.cancel()
                break
    json.dump(res,open(OUT,'w'))
    checked=[u for u in urls if u in res and res[u].get('t')==today]
    from collections import Counter
    cc=Counter(res[u].get('c') for u in checked)
    print(f'swept {done} this run, {len(checked)}/{len(urls)} checked today, {time.time()-t0:.0f}s')
    print('status:',dict(cc))
    left=len(urls)-len(checked)
    print('remaining',left)
    if left==0:
        dead=[u for u in urls if res[u].get('c')=='dead']
        print('DEAD',len(dead))
        for u in dead[:40]: print('  ',res[u].get('s'),u)
main()
