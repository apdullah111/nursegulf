#!/usr/bin/env python3
"""Anonymous reads against the account database must be refused.

Reads the Supabase URL and anon key from the served auth/config.js, then asks the REST API for
each table with the anon key and no session. A refusal (401/403, or Postgres 42501 permission
denied) is the pass. Rows coming back is the failure: it means row level security is not doing
what the page says it does. Does NOT test the signup code table's write path and does not test
any table the page does not name.
"""
import json, re, sys, urllib.request, urllib.error
BASE='https://nursegulf.pages.dev'
TABLES=['profiles','progress','entitlements','signup_codes']
HDR={'User-Agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
     'Accept':'*/*','Referer':BASE+'/'}
def get(u, hdrs=None, timeout=25):
    h=dict(HDR); h.update(hdrs or {})
    r=urllib.request.Request(u, headers=h)
    try:
        with urllib.request.urlopen(r, timeout=timeout) as x: return x.status, x.read().decode('utf-8','replace')
    except urllib.error.HTTPError as e: return e.code, e.read().decode('utf-8','replace')[:300]
    except Exception as e: return None, str(e)
st,cfg=get('%s/auth/config.js?cb=%d'%(BASE,__import__('time').time()))
if st!=200: print('NOT-RUN: auth/config.js -> %s'%st); sys.exit(2)
url=re.search(r'https://[a-z0-9]+\.supabase\.co', cfg)
key=re.search(r'(eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}|sb_publishable_[A-Za-z0-9_-]{10,})', cfg)
if not url or not key: print('NOT-RUN: could not read the Supabase URL or the anon key from config.js'); sys.exit(2)
h={'apikey':key.group(0),'Authorization':'Bearer '+key.group(0),'Accept':'application/json'}
bad=[]
for t in TABLES:
    st,body=get('%s/rest/v1/%s?select=*&limit=1'%(url.group(0),t), h)
    ok = st in (401,403) or (st==200 and body.strip() in ('[]','')) or (isinstance(body,str) and '42501' in body)
    print('  %-14s -> %s %s'%(t,st,'refused (pass)' if ok else 'READABLE (FAIL)'))
    if not ok: bad.append((t,st,body[:120]))
print('anon401: %d tables probed | %s'%(len(TABLES),'all refused' if not bad else 'FAILURES: %s'%bad))
sys.exit(0 if not bad else 2)
