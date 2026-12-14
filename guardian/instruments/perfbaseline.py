#!/usr/bin/env python3
"""Run perf.py and record the result as a durable baseline line in the repo.

Why: a performance baseline that lives only in a transcript is not a baseline. The wipe on
14 Dec took the recorded figures with it, so the next comparison was against a memory. This
appends one JSON line per run to guardian/perf-baseline.jsonl and prints the diff against the
previous line for the same route and label.

The entry name is read from the served index.html here rather than parsed out of perf.py,
which does not print it: a field this file could not fill would have been recorded as null.

Usage: python3 perfbaseline.py [route] [runs] [label]
"""
import json, os, re, subprocess, sys, datetime, urllib.request

HERE=os.path.dirname(os.path.abspath(__file__))
REPO=next((c for c in ('/tmp/ngrepo','/tmp/guardian') if os.path.isdir(os.path.join(c,'.git'))), None)
BASELINE=os.path.join(REPO,'guardian','perf-baseline.jsonl') if REPO else os.path.join(HERE,'perf-baseline.jsonl')
PERF=os.path.join(HERE,'perf.py')
BASE='https://nursegulf.pages.dev'

route=sys.argv[1] if len(sys.argv)>1 else '/'
runs=sys.argv[2] if len(sys.argv)>2 else '3'
label=sys.argv[3] if len(sys.argv)>3 else 'home'

def entry_now():
    try:
        h=urllib.request.urlopen(urllib.request.Request('%s/?cb=%d'%(BASE,int(datetime.datetime.now().timestamp()*1000)),
            headers={'User-Agent':'nursegulf-guardian','Cache-Control':'no-cache'}),timeout=25).read().decode('utf-8','replace')
        m=re.search(r'assets/(index-[A-Za-z0-9_-]+\.js)',h)
        return m.group(1) if m else None
    except Exception:
        return None

out=subprocess.run([sys.executable,PERF,route,'390','844',runs,label],capture_output=True,text=True,timeout=600).stdout
print(out.strip().splitlines()[-1] if out.strip() else 'perf.py produced no output')
med=re.search(r'MEDIAN\s+(\S+)\s+390x844\s+LCP\s+(\d+)\s+TBT\s+(\d+)\s+longtasks\s+(\d+)\s+entry_wire\s+(\d+)\s+page_wire\s+(\d+)', out)
if not med:
    print('NOT-RECORDED: could not parse the MEDIAN line, nothing written'); sys.exit(2)
entry=entry_now()
if not entry:
    print('NOT-RECORDED: could not read the served entry name from index.html - that is a broken instrument, not a run without an entry. Nothing written.'); sys.exit(2)
rec={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'),
     'label':label,'profile':'390x844 DPR2 4xCPU 1.6Mbps 150msRTT cold','route':route,
     'fcp':[int(x) for x in re.findall(r'FCP\s+(\d+)', out)],
     'lcp':int(med.group(2)),'tbt':int(med.group(3)),'longtasks':int(med.group(4)),
     'entry_wire':int(med.group(5)),'page_wire':int(med.group(6)),'entry':entry}
prev=[]
if os.path.exists(BASELINE):
    for line in open(BASELINE):
        line=line.strip()
        if not line: continue
        try: r=json.loads(line)
        except Exception: continue
        if r.get('route')==route and r.get('label')==label: prev.append(r)
with open(BASELINE,'a') as f: f.write(json.dumps(rec,sort_keys=True)+'\n')
print('recorded %s %s entry %s -> %s'%(route,label,rec['entry'],BASELINE))
if prev:
    p=prev[-1]
    print('previous %s entry %s'%(p['at'],p.get('entry')))
    for k in ('lcp','tbt','longtasks','entry_wire','page_wire'):
        d=rec[k]-p[k]
        print('  %-11s %8d  %+7d  (%s)'%(k,rec[k],d,'better' if d<0 else ('same' if d==0 else 'worse')))
else:
    print('first recorded line for this route and label - the baseline starts here')
