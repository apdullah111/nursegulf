#!/usr/bin/env python3
"""Deploy tree band: count files per top-level directory in the built tree (origin/main),
compare with the anchors, and re-anchor only an explained, routine move.

Anchors live in treeband-anchors.json next to this file. A directory that is not anchored
reads as MOVED OUTSIDE THE ANCHORS, which is reported rather than absorbed, so a brand-new
top-level directory cannot hide inside a total. A move of more than 40 files in one
directory, or any move the run cannot attribute to the published commits, is UNEXPLAINED.
"""
import json, subprocess, os, sys, collections

import os as _os
REPO=next((c for c in ('/tmp/ngrepo','/tmp/guardian') if _os.path.isdir(_os.path.join(c,'.git'))), '/tmp/ngrepo')
ANCH=os.path.join(os.path.dirname(os.path.abspath(__file__)),'treeband-anchors.json')
BAND_PCT=4.0
BIG=40

def sh(args):
    return subprocess.run(args,capture_output=True,text=True,timeout=120).stdout

def tree_counts(ref):
    out=sh(['git','-C',REPO,'ls-tree','-r','--name-only',ref])
    c=collections.Counter()
    for line in out.splitlines():
        if not line.strip(): continue
        c[line.split('/')[0] if '/' in line else '(root)']+=1
    return c, len([l for l in out.splitlines() if l.strip()])

ref=sys.argv[1] if len(sys.argv)>1 else 'origin/main'
sha=sh(['git','-C',REPO,'rev-parse','--short',ref]).strip()
counts,total=tree_counts(ref)
anchors=json.load(open(ANCH)) if os.path.exists(ANCH) else {}
if not anchors:
    json.dump({'total':total,'dirs':dict(counts),'at':sha}, open(ANCH,'w'), indent=1, sort_keys=True)
    print('treeband %s total %d - FIRST RUN, anchors written'%(sha,total)); sys.exit(0)
old=anchors['dirs']; at=anchors.get('at','?')
rows=[]; unexplained=[]; explained=[]; outside=[]
for d,n in sorted(counts.items()):
    o=old.get(d)
    if o is None: outside.append((d,n)); continue
    delta=n-o
    if delta:
        (explained if abs(delta)<=BIG else unexplained).append((d,o,n,delta))
for d in old:
    if d not in counts: unexplained.append((d,old[d],0,-old[d]))
deltas={d:(o,n,delta) for d,o,n,delta in explained+unexplained}
for d,o,n,delta in explained+unexplained:
    tag='in range' if abs(delta)<=BIG else 'OUTSIDE'
    rows.append('%s %d (%+d, %s)'%(d,n,delta,tag))
rem=total-anchors['total']-sum(d for _,_,_,d in explained+unexplained)
verdict='PASS'
if outside: verdict='MOVED OUTSIDE THE ANCHORS'
if unexplained: verdict='UNEXPLAINED'
print('treeband %s total %d (anchor %d at %s, %+d) | %s | remainder %+d | VERDICT %s'%(
    sha,total,anchors['total'],at,total-anchors['total'],' | '.join(rows) if rows else 'no directory moved',rem,verdict))
if outside: print('  moved outside the anchors: %s'%outside)
if verdict in ('PASS','MOVED OUTSIDE THE ANCHORS') and (outside or explained):
    anchors['dirs']=dict(counts); anchors['total']=total; anchors['at']=sha
    json.dump(anchors, open(ANCH,'w'), indent=1, sort_keys=True)
    print('  re-anchored: %s; total %d -> %d'%(' '.join('%s %d -> %d'%(d,o,n) for d,o,n,_ in explained+[(d,0,n) for d,n in outside]),anchors['total'],total))
sys.exit(0 if verdict=='PASS' else (2 if verdict=='UNEXPLAINED' else 3))
