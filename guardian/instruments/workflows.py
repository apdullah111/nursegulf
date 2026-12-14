#!/usr/bin/env python3
"""Scheduled-workflow watcher, unauthenticated.

Reads the public actions API: the workflow list, then the most recent 100 runs.
For every workflow with at least one scheduled run it reports the last scheduled run's
conclusion and age against that workflow's own observed cadence (median gap between its
recent scheduled runs), so a cron change does not need a new baseline.

Verdicts: FAILING (last scheduled run failure/cancelled/timed_out), QUIET (older than
2x its observed cadence plus 30 min), OK. A workflow with no scheduled run in the last
100 runs is reported as NOT-SEEN, which is not the same as failing, and one whose only
runs are non-scheduled is reported as NOT-SCHEDULED.
"""
import json, urllib.request, urllib.error, statistics, datetime, sys, time

REPO='apdullah111/nursegulf'
def api(path):
    req=urllib.request.Request('https://api.github.com/repos/%s%s'%(REPO,path),
        headers={'User-Agent':'nursegulf-guardian','Accept':'application/vnd.github+json'})
    try:
        with urllib.request.urlopen(req, timeout=25) as r:
            return json.loads(r.read()), r.headers.get('X-RateLimit-Remaining')
    except urllib.error.HTTPError as e:
        body=e.read().decode('utf-8','replace')[:200]
        return {'error':'HTTP %s'%e.code,'body':body}, e.headers.get('X-RateLimit-Remaining')
    except Exception as e:
        return {'error':str(e)}, None

def ts(s):
    return datetime.datetime.fromisoformat(s.replace('Z','+00:00'))

wfs, rem1 = api('/actions/workflows?per_page=100')
if 'error' in wfs:
    print('WORKFLOW LIST FAILED: %s %s (rate-limit remaining %s)'%(wfs['error'],wfs.get('body',''),rem1)); sys.exit(2)
names={w['id']:(w['name'],w['state'],w['path']) for w in wfs.get('workflows',[])}

runs, rem2 = api('/actions/runs?per_page=100')
if 'error' in runs:
    print('RUNS LIST FAILED: %s %s (rate-limit remaining %s)'%(runs['error'],runs.get('body',''),rem2)); sys.exit(2)

now=datetime.datetime.now(datetime.timezone.utc)
by={}
for r in runs.get('workflow_runs',[]):
    by.setdefault(r['workflow_id'],[]).append(r)

print('workflows %d | runs read %d | rate-limit remaining %s/%s'%(len(names),len(runs.get('workflow_runs',[])),rem1,rem2))
flagged=[]
for wid,(name,state,path) in sorted(names.items(), key=lambda kv: kv[1][0]):
    rs=by.get(wid,[])
    sched=[r for r in rs if r.get('event')=='schedule']
    if not rs:
        print('  %-28s %-10s NOT-SEEN (no run in the last 100)'%(name[:28],state)); continue
    if not sched:
        last=max(rs,key=lambda r:r['created_at'])
        print('  %-28s %-10s NOT-SCHEDULED (last run %s %s, event %s)'%(name[:28],state,last['created_at'],last['conclusion'],last['event'])); continue
    sched.sort(key=lambda r:r['created_at'])
    last=sched[-1]
    age=(now-ts(last['created_at'])).total_seconds()/3600.0
    gaps=[(ts(b['created_at'])-ts(a['created_at'])).total_seconds()/3600.0 for a,b in zip(sched,sched[1:])]
    cad=statistics.median(gaps) if gaps else None
    verdict='OK'
    if last['conclusion'] in ('failure','cancelled','timed_out'):
        verdict='FAILING'
    elif cad and age > 2*cad + 0.5:
        verdict='QUIET'
    line='  %-28s %-10s last scheduled %s %-9s age %.1fh cadence %s -> %s'%(name[:28],state,last['created_at'],last['conclusion'],age,('%.1fh'%cad if cad else 'unknown'),verdict)
    print(line)
    if verdict!='OK': flagged.append((name,last['created_at'],last['conclusion'],verdict,age,cad))
print()
if flagged:
    for name,when,conc,verdict,age,cad in flagged:
        print('FLAG %s: last scheduled run %s concluded %s (%s, age %.1fh, cadence %s)'%(name,when,conc,verdict,age,('%.1fh'%cad if cad else 'unknown')))
else:
    print('SCHEDULED WORKFLOWS: all healthy')
