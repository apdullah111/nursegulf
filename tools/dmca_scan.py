#!/usr/bin/env python3
"""DMCA public-feed scan for NurseGulf.

WHAT IT MEASURES: whether GitHub's public DMCA repository (github/dmca) holds any
notice naming this account. GitHub disables a whole repository on a broad notice and
gives the owner about one business day to act, so the risk is a notice nobody sees.

HOW TO RUN:  python3 tools/dmca_scan.py [--state PATH] [--year YYYY] [--full]
  default state path: /tmp/ng/uptime/dmca-state.json
  --full ignores the state file and re-reads the whole year.
  --workers N concurrent fetches (default 12). A cold run is about 2,800 notices.

OUTPUT: exactly one line, one of
  NONE          nothing names the account
  FOUND <file>  a notice names it; details printed after the line
  CHECK FAILED  the check could not run; NEVER report this as nothing found

TERMS: nursegulf, apdullah111 (case-insensitive).
"""
import argparse, json, os, re, sys, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

API = "https://api.github.com/repos/github/dmca/git/trees/master?recursive=1"
RAW = "https://raw.githubusercontent.com/github/dmca/master/"
TERMS = [r"nursegulf", r"apdullah111"]

def get(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": "nursegulf-dmca-scan/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", "replace")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--state", default="/tmp/ng/uptime/dmca-state.json")
    ap.add_argument("--year", default=None)
    ap.add_argument("--full", action="store_true")
    ap.add_argument("--workers", type=int, default=12)
    a = ap.parse_args()
    import datetime
    year = a.year or str(datetime.datetime.utcnow().year)
    try:
        tree = json.loads(get(API))
        paths = [t["path"] for t in tree.get("tree", [])
                 if t.get("type") == "blob" and t["path"].startswith(year + "/") and t["path"].endswith(".md")]
    except Exception as e:
        print("CHECK FAILED  could not list github/dmca: %s: %s" % (type(e).__name__, e)); return 2
    if not paths:
        print("CHECK FAILED  no notice files found under %s/ - the listing shape changed" % year); return 2
    state = {}
    if not a.full and os.path.exists(a.state):
        try: state = json.load(open(a.state))
        except Exception: state = {}
    todo = [p for p in paths if state.get(p) != "seen"]
    hits, errors = [], 0
    def one(p):
        try:
            return p, get(RAW + p)
        except Exception:
            return p, None
    with ThreadPoolExecutor(max_workers=max(1, a.workers)) as ex:
        for p, body in ex.map(one, todo):
            if body is None:
                errors += 1; continue
            state[p] = "seen"
            low = body.lower()
            if any(re.search(t, low) for t in TERMS):
                hits.append((p, [ln.strip() for ln in body.splitlines()
                                 if any(re.search(t, ln.lower()) for t in TERMS)][:8]))
    try:
        os.makedirs(os.path.dirname(a.state), exist_ok=True)
        json.dump(state, open(a.state, "w"))
    except Exception:
        pass
    if errors and errors == len(todo):
        print("CHECK FAILED  every fetch failed (%d notices)" % errors); return 2
    if hits:
        print("FOUND %d" % len(hits))
        for p, lines in hits:
            print("  file: %s" % p)
            print("  url:  https://github.com/github/dmca/blob/master/%s" % p)
            for ln in lines: print("    " + ln)
        return 1
    print("NONE  %d notices in %s, %d new this run, %d fetch errors" % (len(paths), year, len(todo), errors))
    return 0

if __name__ == "__main__":
    sys.exit(main())
