#!/usr/bin/env python3
"""anon401.py - do the protected tables still refuse an anonymous reader?

WHY THIS EXISTS: access control that stops being tested is the failure where a regression looks
exactly like a working page. Nothing on the site breaks, no console error appears, and the table is
readable by anyone holding the anon key that every visitor already has.

WHAT IT PROVES: for each protected table, an anonymous REST read with the site's own publishable key
is refused, and the refusal is the row-level-security refusal (HTTP 401 with Postgres 42501) rather
than something vaguer. Reads the URL and key out of the served auth/config.js, so it tests the
deployed configuration rather than a copy.

DOES NOT COVER: writes, storage buckets, RPC functions, or whether a signed-in user can read rows
they should not. It proves the anonymous door is shut, nothing more.

USAGE: python3 anon401.py [base]      exit 0 when every table refuses, 1 otherwise
"""
import json
import re
import sys
import urllib.error
import urllib.request

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'https://nursegulf.pages.dev').rstrip('/')
TABLES = ['profiles', 'progress', 'entitlements', 'signup_codes']
UA = {'User-Agent': 'Mozilla/5.0 Chrome/157'}


def get(url, headers=None):
    req = urllib.request.Request(url, headers={**UA, **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=25) as r:
            return r.status, r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode('utf-8', 'replace')
    except Exception as e:
        return None, str(e)


status, cfg = get('%s/auth/config.js?cb=1' % BASE)
if status != 200:
    print('FAIL could not read auth/config.js (%s)' % status)
    sys.exit(1)
url = re.search(r"supabaseUrl:\s*'([^']+)'", cfg)
key = re.search(r"supabaseAnonKey:\s*'([^']+)'", cfg)
if not url or not key:
    print('FAIL auth/config.js no longer names supabaseUrl and supabaseAnonKey in the expected shape')
    sys.exit(1)
SUPA, ANON = url.group(1), key.group(1)
print('target %s  key %s...%s' % (SUPA, ANON[:12], ANON[-4:]))

bad = []
for t in TABLES:
    code, body = get('%s/rest/v1/%s?select=*&limit=1' % (SUPA, t), {'apikey': ANON, 'Authorization': 'Bearer ' + ANON})
    rs = None
    try:
        rs = json.loads(body).get('code')
    except Exception:
        pass
    ok = (code == 401 and rs == '42501')
    print('  %-14s http %-4s code %-8s %s' % (t, code, rs or '-', 'refused' if ok else 'NOT REFUSED'))
    if not ok:
        bad.append((t, code, rs, body[:120]))

if bad:
    print('RESULT FAIL: %s' % '; '.join('%s(%s/%s)' % (t, c, r) for t, c, r, _ in bad))
    sys.exit(1)
print('RESULT pass: all %d protected tables refuse an anonymous read with 401/42501' % len(TABLES))
print('DOES NOT COVER: writes, storage, RPC, or what a signed-in user can read.')
