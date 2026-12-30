#!/usr/bin/env python3
"""Sustained concurrency: keep N workers in flight for S seconds against one URL, count
completions per second. This is the sustained rate, not the burst rate load100.py reports;
the two are different quantities and the difference is named in the output.
Usage: python3 load_sustained.py [url] [concurrency] [seconds]
"""
import sys, time, json, urllib.request, urllib.error, threading
from concurrent.futures import ThreadPoolExecutor

URL = sys.argv[1] if len(sys.argv) > 1 else 'https://nursegulf.pages.dev/'
CONC = int(sys.argv[2]) if len(sys.argv) > 2 else 100
SECS = float(sys.argv[3]) if len(sys.argv) > 3 else 5.0
UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) nursegulf-guardian-load'

def one(n):
    sep = '&' if '?' in URL else '?'
    url = URL + '%scb=%d-%d' % (sep, int(time.time() * 1000), n)
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'text/html,*/*',
                                              'Cache-Control': 'no-cache'})
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            r.read()
            return (r.status, time.time() - t0)
    except urllib.error.HTTPError as e:
        return (e.code, time.time() - t0)
    except Exception as e:
        return ('ERR:%s' % type(e).__name__, time.time() - t0)

def pct(xs, q):
    s = sorted(xs)
    return s[min(len(s) - 1, int(round((len(s) - 1) * q)))]

lat = []; codes = {}; lock = threading.Lock()
stop_at = time.time() + SECS

def worker():
    n = 0
    while time.time() < stop_at:
        n += 1
        c, t = one(n * 7919 + int(time.time() * 1000) % 100000)
        with lock:
            lat.append(t); codes[c] = codes.get(c, 0) + 1

t0 = time.time()
with ThreadPoolExecutor(max_workers=CONC) as ex:
    list(ex.map(lambda _: worker(), range(CONC)))
el = time.time() - t0
print('SUSTAINED %s  %d workers for %ss  %d requests  %.1f req/s  lat p50 %.0fms p95 %.0fms worst %.0fms  status %s'
      % (URL, CONC, round(el, 1), len(lat), len(lat) / el, 1000 * pct(lat, .5), 1000 * pct(lat, .95),
         1000 * max(lat), json.dumps(codes)))
