#!/usr/bin/env python3
"""Deployment identity by build clock, never by entry chunk name.
pages.dev: cv/sets.json built_at is rewritten at build time (the served value exists in
no committed file) -> a deployment clock, compared with the cf-root tip commit time.
github.io: GitHub Pages publishes committed bytes, so built_at there is a content clock;
its deployment time is UNKNOWN from served bytes and is printed as such.

The deploy-source stamp is a claim, so it is never quoted on its own: servedstamp.py compares the
served entry chunk and the served stamp against the branch's own build, and a stamp the served entry
does not corroborate is withheld here rather than reported as a deploy time."""
import json, subprocess, time, urllib.request, datetime, re
import servedstamp
HOSTS=[('pages.dev','https://nursegulf.pages.dev'),('github.io','https://apdullah111.github.io/nursegulf')]
BRANCH={'pages.dev':'origin/cf-root','github.io':'origin/main'}
def get(u):
    r=urllib.request.Request(u, headers={'User-Agent':'nursegulf-guardian','Cache-Control':'no-cache'})
    return urllib.request.urlopen(r, timeout=25).read()
def iso(s):
    try: return datetime.datetime.fromisoformat(s.replace('Z','+00:00'))
    except Exception: return None
import os
REPO=next((c for c in ('/tmp/ngrepo','/tmp/guardian') if os.path.isdir(os.path.join(c,'.git'))), '/tmp/ngrepo')
def ensure_ref(ref):
    # Always fetch. A ref that already exists in the clone is not the tip: on 14 Dec this read a tip
    # two hours old and turned it into a 103-minute "build clock" that was measuring my own clone.
    subprocess.run(['git','-C',REPO,'fetch','-q','--depth=1','origin','+refs/heads/*:refs/remotes/origin/*'],capture_output=True,timeout=90)
def tip(ref):
    ensure_ref(ref)
    try:
        o=subprocess.run(['git','-C',REPO,'log','-1','--format=%H %cI',ref],capture_output=True,text=True,timeout=30).stdout.strip()
        sha,t=o.split(' ',1); return sha, iso(t)
    except Exception: return None,None
cb=int(time.time()*1000)
for name,base in HOSTS:
    out=[name]; built=None
    try:
        d=json.loads(get('%s/cv/sets.json?cb=%d'%(base,cb)).decode()); built=iso(d.get('built_at'))
        out.append('built_at %s'%d.get('built_at'))
    except Exception as e: out.append('cv/sets.json unreadable (%s)'%e)
    try:
        h=get('%s/?cb=%d'%(base,cb)).decode('utf-8','replace'); m=re.search(r'assets/(index-[A-Za-z0-9_-]+\.js)',h)
        out.append('entry %s (JS only)'%(m.group(1) if m else '?'))
    except Exception as e: out.append('entry unreadable (%s)'%e)
    try:
        srv=servedstamp.served(base); com=servedstamp.committed(REPO,BRANCH[name])
        t=servedstamp.tree(REPO,BRANCH[name])
        state,line=servedstamp.verdict(srv,com,t=t)
        if state=='DISAGREES':
            out.append('deploy-source WITHHELD (%s)'%line)
        else:
            ds=srv.get('stamp') or {}
            out.append('deploy-source %s written %s (cf-root before: %s) [%s]'
                       %(str(ds.get('source'))[:12], ds.get('written_at'), ds.get('cf_root_before'), state))
        stamp_state=state
    except Exception as e:
        out.append('deploy-source: not served or not comparable on this host (%s)'%str(e)[:60])
        stamp_state='UNCORROBORATED'
    sha,t=tip(BRANCH[name]); out.append('%s tip %s at %s'%(BRANCH[name],(sha or '?')[:8],t.isoformat() if t else '?'))
    if name=='pages.dev':
        if built and t:
            lag=(built-t).total_seconds()/60.0
            out.append('DEPLOYMENT: '+('build clock %.1f min after the tip'%lag if lag>=0 else 'BEHIND the tip by %.1f min'%-lag)
                       +' - and built_at is a CONTENT clock (when cv/sets.json was generated), not the'
                        ' deploy time; the deploy time would be deploy-source.json written_at, and that'
                        ' stamp is %s here'%stamp_state)
        else: out.append('DEPLOYMENT: UNKNOWN (no build clock or no tip)')
    else:
        out.append('DEPLOYMENT: UNKNOWN from served bytes - built_at here is the committed value, a content clock')
    print(' | '.join(out))
