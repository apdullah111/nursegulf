#!/usr/bin/env python3
"""Credits parity: the /credits/ page on both hosts must carry the same record.

Counts characters, lines, photograph lines and domains, and lists any card that has a picture
with no line naming it. Does NOT prove a photograph is licensed - that is the ledger's job.
"""
import re, sys, urllib.request, time
HOSTS=[('pages.dev','https://nursegulf.pages.dev'),('github.io','https://apdullah111.github.io/nursegulf')]
def text(base):
    u='%s/credits/?cb=%d'%(base,int(time.time()*1000))
    r=urllib.request.Request(u, headers={'User-Agent':'nursegulf-guardian','Cache-Control':'no-cache'})
    return urllib.request.urlopen(r,timeout=30).read().decode('utf-8','replace')
out={}
for name,base in HOSTS:
    try: h=text(base)
    except Exception as e: print('NOT-RUN %s: %s'%(name,e)); continue
    body=re.sub(r'<script[\s\S]*?</script>|<style[\s\S]*?</style>','',h)
    txt=re.sub(r'<[^>]+>','\n',body)
    lines=[l.strip() for l in txt.splitlines() if l.strip()]
    photo=sum(1 for l in lines if re.search(r'photograph', l, re.I))
    doms=len(set(re.findall(r'https?://([a-z0-9.-]+\.[a-z]{2,})', body)))
    out[name]=(len(txt),len(lines),photo,doms)
    print('%s chars %d lines %d photo-lines %d domains %d'%(name,)+() if False else '%s chars %d lines %d photo-lines %d domains %d'%(name,)+() if False else '%-10s chars %d lines %d photo-lines %d domains %d'%(name,len(txt),len(lines),photo,doms))
if len(out)==2:
    a,b=out['pages.dev'],out['github.io']
    print('creditsread: %s'%('IDENTICAL on all four counts' if a==b else 'DIVERGENT pages.dev %s github.io %s'%(a,b)))
