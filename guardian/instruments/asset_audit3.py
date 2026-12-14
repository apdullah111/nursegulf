#!/usr/bin/env python3
"""Asset audit: which served assets are referenced by any entry, and which are not.

Reads the built tree (origin/main) for assets/, extracts every asset name each entry chunk names,
and reports three states: referenced by a retained entry, served but referenced by nothing, and
named by an entry but absent from the tree. Does NOT prove an asset renders.
"""
import json, os, re, subprocess, sys
REPO=next((c for c in ('/tmp/ngrepo','/tmp/guardian') if os.path.isdir(os.path.join(c,'.git'))), None)
if not REPO: print('NOT-RUN: no clone'); sys.exit(2)
def ensure_main():
    ok=subprocess.run(['git','-C',REPO,'rev-parse','--verify','origin/main'],capture_output=True).returncode==0
    if not ok:
        subprocess.run(['git','-C',REPO,'fetch','-q','--depth=1','origin','+refs/heads/main:refs/remotes/origin/main'],capture_output=True,timeout=120)
    return subprocess.run(['git','-C',REPO,'rev-parse','--verify','origin/main'],capture_output=True).returncode==0
if not ensure_main():
    print('NOT-RUN: origin/main is not in the clone and could not be fetched'); sys.exit(2)
tree=subprocess.run(['git','-C',REPO,'ls-tree','-r','--name-only','origin/main','--','assets'],capture_output=True,text=True).stdout.split()
files=set(os.path.basename(t) for t in tree)
entries=[f for f in files if re.match(r'index-[A-Za-z0-9_-]+\.js$',f)]
named=set()
for e in entries:
    blob=subprocess.run(['git','-C',REPO,'show','origin/main:assets/%s'%e],capture_output=True,text=True).stdout
    named|=set(re.findall(r'([A-Za-z0-9_-]+-[A-Za-z0-9_-]{8}\.js)', blob))
missing=sorted(n for n in named if n not in files)
unref=sorted(f for f in files if f.endswith('.js') and f not in named and f not in entries)
print('asset_audit3: %d files, %d entry chunks, %d names referenced'%(len(files),len(entries),len(named)))
print('  named by an entry but absent from the tree: %d'%len(missing))
for m in missing[:10]: print('   ',m)
print('  served but referenced by nothing: %d'%len(unref))
for u in unref[:10]: print('   ',u)
