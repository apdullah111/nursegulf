#!/usr/bin/env python3
"""Key-length tell in the four-option bank, per section, against a tie-aware null.

Run:  python3 keylength.py [--src /tmp/bank] [--csv out.csv]

Input is the build's own batch files, bank-input/batch-*.json on origin/source - the same
files the build consumes, so the measurement cannot drift from what is published. Keys are
NOT in the served bundle (they arrive from an account-gated RPC), which is why this reads
the inputs rather than the site.

The null is tie-aware: for each item, the expected share of the key falling in a category is
the number of that item's options actually in the category divided by four. A flat 25% would
let a section full of ties look clean by having nothing that can be the unique longest.

FIRST RUN 18 Dec 2026, main's ask, 2,675 items: the key is the unique longest option in 16.5%
against a 22.7% null, and the SECOND-longest in 62.4% against about 24%. The tell is the
second-longest option, not the longest; key/mean-distractor length is 1.08-1.13 in all
thirteen sections, which is a template rather than prose. Re-run this after any bank pass and
report the second-longest column first.
"""
import json, glob, csv, argparse, sys
from collections import defaultdict

ap=argparse.ArgumentParser()
ap.add_argument('--src', default='/tmp/bank', help='directory of bank-input batch-*.json')
ap.add_argument('--csv', default=None, help='write the section table as CSV here')
a=ap.parse_args()

items=[]; seen=set()
for p in sorted(glob.glob(a.src + '/batch-*.json')):
    for it in json.load(open(p)).get('items') or []:
        if it.get('id') in seen: continue
        seen.add(it.get('id')); items.append(it)

def four(it):
    o=it.get('options') or []; ci=it.get('correct_index'); cis=it.get('correct_indices') or []
    if it.get('item_type')!='mcq' or len(o)!=4 or not isinstance(ci,int) or not 0<=ci<4: return None
    if cis and (len(cis)!=1 or cis[0]!=ci): return None
    return [len(x) for x in o], ci

rows=[]
for it in items:
    f=four(it)
    if f: rows.append({'id':it.get('id'),'track':it.get('track'),'section':it.get('section'),
                       'lens':f[0],'key':f[1]})

def cats(lens, ci):
    mx=max(lens); mn=min(lens); srt=sorted(lens, reverse=True); second=srt[1]
    return ((1 if lens.count(mx)==1 and lens[ci]==mx else 0, (1 if lens.count(mx)==1 else 0)/4.0),
            (1 if second!=mx and lens[ci]==second else 0, (lens.count(second) if second!=mx else 0)/4.0),
            (1 if lens.count(mn)==1 and lens[ci]==mn else 0, (1 if lens.count(mn)==1 else 0)/4.0))

secs=defaultdict(list)
for r in rows: secs[(r['track'], r['section'])].append(r)
out=[]
for (track, section), rs in secs.items():
    n=len(rs); obs=[0,0,0]; exp=[0.0,0.0,0.0]; kl=[]; dl=[]
    for r in rs:
        c=cats(r['lens'], r['key'])
        for i in range(3): obs[i]+=c[i][0]; exp[i]+=c[i][1]
        kl.append(r['lens'][r['key']]); dl+=[l for j,l in enumerate(r['lens']) if j!=r['key']]
    o=[x/n for x in obs]; e=[x/n for x in exp]
    out.append({'track':track,'section':section,'n':n,'longest':o[0],'longest_exp':e[0],
                'second':o[1],'second_exp':e[1],'shortest':o[2],'shortest_exp':e[2],
                'ratio':(sum(kl)/len(kl))/(sum(dl)/len(dl)),
                'abspp':sum(abs(o[i]-e[i]) for i in range(3))*100})
out.sort(key=lambda r:-r['abspp'])

print('items %d | four-option mcq with one key %d' % (len(items), len(rows)))
print('%-8s %-27s %5s %9s %9s %9s %9s %9s %9s %7s %8s' % ('track','section','n','uniq-long','null','second','null','uniq-short','null','k/dis','depart'))
for r in out:
    print('%-8s %-27s %5d %8.1f%% %8.1f%% %8.1f%% %8.1f%% %8.1f%% %8.1f%% %7.2f %8.1f' % (
        r['track'],r['section'],r['n'],r['longest']*100,r['longest_exp']*100,r['second']*100,
        r['second_exp']*100,r['shortest']*100,r['shortest_exp']*100,r['ratio'],r['abspp']))
tl=sum(r['longest']*r['n'] for r in out)/len(rows); te=sum(r['longest_exp']*r['n'] for r in out)/len(rows)
sl=sum(r['second']*r['n'] for r in out)/len(rows); se=sum(r['second_exp']*r['n'] for r in out)/len(rows)
print('\nALL: key unique-longest %.1f%% (null %.1f%%) | key second-longest %.1f%% (null %.1f%%)' % (tl*100,te*100,sl*100,se*100))

cand=[]
for r in rows:
    others=[l for j,l in enumerate(r['lens']) if j!=r['key']]
    cand.append((r['lens'][r['key']]-sum(others)/len(others), r))
cand.sort(key=lambda t:-t[0])
print('\nTEN WORST ITEMS (key minus mean distractor length)')
for ex, r in cand[:10]:
    print('  %-13s %-8s %-24s key=%d lens=%s excess=%+.0f' % (r['id'],r['track'],r['section'],r['key'],r['lens'],ex))

if a.csv:
    with open(a.csv,'w',newline='') as f:
        w=csv.writer(f); w.writerow(['track','section','items','key_unique_longest_pct','null_pct','key_second_longest_pct','null_pct','key_unique_shortest_pct','null_pct','key_over_distractor_len_ratio','total_abs_departure_pp'])
        for r in out:
            w.writerow([r['track'],r['section'],r['n'],round(r['longest']*100,1),round(r['longest_exp']*100,1),round(r['second']*100,1),round(r['second_exp']*100,1),round(r['shortest']*100,1),round(r['shortest_exp']*100,1),round(r['ratio'],2),round(r['abspp'],1)])
    print('\ncsv: %s' % a.csv)
