#!/usr/bin/env python3
"""Cross-host data stamps: for each served data file, read its own generated/probe/built
stamp on both hosts and report the gap. A gap inside the window is the two hosts building
at different moments; beyond it is DRIFT. Compares content stamps only - a field a build
rewrites is a build clock and is not a cross-host comparison (see COVERAGE.md)."""
import json, urllib.request, datetime, sys, re
WINDOW_H=6.0
FILES=['courses/index.json','events/index.json','scholarships/index.json','jobs/index.json',
       'jobs/demonstrator/index.json','jobs/manifest.json','documents/manifest.json',
       'interview/bank.json','cv/sets.json','cv/profile.json','bank/index.json','feeds.json']
KEYS=('generated_at','probe_at','built_at','updated_at','last_verified')
HOSTS=[('pages.dev','https://nursegulf.pages.dev'),('github.io','https://apdullah111.github.io/nursegulf')]
def get(u):
    r=urllib.request.Request(u, headers={'User-Agent':'nursegulf-guardian','Cache-Control':'no-cache'})
    return urllib.request.urlopen(r, timeout=25).read()
def iso(s):
    try: return datetime.datetime.fromisoformat(s.replace('Z','+00:00'))
    except Exception: return None
def stamp(base,path,cb):
    try:
        d=json.loads(get('%s/%s?cb=%d'%(base,path,cb)).decode())
    except Exception as e:
        return ('ERR',None)
    for k in KEYS:
        if isinstance(d.get(k),str): return (k,iso(d[k]))
    return ('NO DATE FIELD',None)
cb=int(datetime.datetime.now().timestamp()*1000)
drift=[]
for f in FILES:
    vals={}
    for name,base in HOSTS: vals[name]=stamp(base,f,cb)
    k=vals['pages.dev'][0]
    if vals['pages.dev'][1] and vals['github.io'][1]:
        gap=abs((vals['pages.dev'][1]-vals['github.io'][1]).total_seconds())/3600.0
        state='OK' if gap<=WINDOW_H else 'DRIFT'
        if state=='DRIFT': drift.append(f)
        print('%-32s %-12s pages.dev %-26s github.io %-26s %.1fh %s'%(f,k,vals['pages.dev'][1].isoformat(),vals['github.io'][1].isoformat(),gap,state))
    else:
        print('%-32s %-12s pages.dev %-26s github.io %-26s (one side unreadable or undated)'%(f,k,str(vals['pages.dev'][1]),str(vals['github.io'][1])))
print('hostdates %d files compared | window %.1fh | %s'%(len(FILES),WINDOW_H,('DRIFT: '+', '.join(drift)) if drift else 'CLEAN'))
