"""Is the stamp a host is serving at least the one just committed?

usage: served-newer.py <served> <committed>   -> exit 0 when served >= committed, 1 otherwise

String comparison is wrong here: the two hosts write the same instant with different offsets
(+02:00 on one, +00:00 on the other), so "2026-12-13T15:25:36+02:00" sorts after
"2026-12-13T14:25:24+00:00" while being the same moment. Compare the parsed instants.

A host may legitimately serve a NEWER feed than the commit under test - cf-root can already carry a
later sweep than the main commit a job is checking - so the test is "at least", not "equal".
"""
import sys
from datetime import datetime


def parse(s):
    s = (s or '').strip().replace('Z', '+00:00')
    try:
        return datetime.fromisoformat(s)
    except Exception:
        return None


got, want = parse(sys.argv[1] if len(sys.argv) > 1 else ''), parse(sys.argv[2] if len(sys.argv) > 2 else '')
print(f'served {got} | committed {want}')
sys.exit(0 if (got is not None and want is not None and got >= want) else 1)
