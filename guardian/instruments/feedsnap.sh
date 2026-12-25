#!/bin/sh
# snapshot the academic feed each cycle so generation-to-generation row moves are diffable
cd /tmp/ngrun || exit 1
mkdir -p feeds
ts=$(date -u +%Y%m%dT%H%M%SZ)
curl -s "https://nursegulf.pages.dev/jobs/demonstrator/index.json?cb=$ts" -o "feeds/feed-$ts.json" || exit 1
python3 - "$ts" <<'PY'
import json,sys,collections,glob,os
ts=sys.argv[1]
f=f'/tmp/ngrun/feeds/feed-{ts}.json'
try: d=json.load(open(f))
except Exception as e: print('snap parse fail',e); raise SystemExit
jobs=d.get('jobs') or []
print('gen',d.get('generated_at'),'rows',len(jobs),'employers',len({j.get('employer') for j in jobs}))
print('countries',dict(collections.Counter(j.get('country') for j in jobs)))
issues=[]
if d.get('count') not in (None,len(jobs)): issues.append('count=%s rows=%d'%(d.get('count'),len(jobs)))
cc=d.get('country_counts') or {}
rc=collections.Counter(j.get('country') for j in jobs)
if cc:
    if sum(cc.values())!=len(jobs): issues.append('country_counts sum=%d rows=%d'%(sum(cc.values()),len(jobs)))
    for k in set(cc)|set(rc):
        if cc.get(k,0)!=rc.get(k,0): issues.append('%s declared=%s rows=%s'%(k,cc.get(k,0),rc.get(k,0)))
print('CONSISTENCY','OK' if not issues else '; '.join(issues))
prev=[p for p in sorted(glob.glob('/tmp/ngrun/feeds/feed-*.json')) if p!=f]
if prev:
    p=json.load(open(prev[-1]))
    a={j.get('id') for j in jobs}; b={j.get('id') for j in (p.get('jobs') or [])}
    print('since',os.path.basename(prev[-1]),'added',sorted(a-b),'gone',sorted(b-a))
PY
