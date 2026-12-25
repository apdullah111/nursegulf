#!/usr/bin/env python3
"""Concurrency probe: N concurrent GETs of one URL, repeated R rounds, from this box.
Each request carries a distinct query string so the edge cache cannot answer for a
neighbour. Reports wall time, requests per second, latency p50/p95/worst, status spread
and bytes. Names the box it ran from, because the number is one client, not a fleet.
Usage: python3 load100.py [url] [concurrency] [rounds]
"""
import sys, time, json, urllib.request, urllib.error, statistics
from concurrent.futures import ThreadPoolExecutor

URL = sys.argv[1] if len(sys.argv) > 1 else 'https://nursegulf.pages.dev/'
CONC = int(sys.argv[2]) if len(sys.argv) > 2 else 100
ROUNDS = int(sys.argv[3]) if len(sys.argv) > 3 else 3
UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) nursegulf-guardian-load'

def one(n):
    sep = '&' if '?' in URL else '?'
    url = URL + '%scb=%d-%d' % (sep, int(time.time() * 1000), n)
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'text/html,*/*',
                                              'Cache-Control': 'no-cache'})
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            body = r.read()
            return (r.status, time.time() - t0, len(body))
    except urllib.error.HTTPError as e:
        return (e.code, time.time() - t0, 0)
    except Exception as e:
        return ('ERR:%s' % type(e).__name__, time.time() - t0, 0)

def pct(xs, q):
    s = sorted(xs)
    return s[min(len(s) - 1, int(round((len(s) - 1) * q)))]

allr = []
for rnd in range(1, ROUNDS + 1):
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=CONC) as ex:
        res = list(ex.map(one, range(CONC)))
    el = time.time() - t0
    lat = [x[1] for x in res]
    codes = {}
    for c, _, _ in res:
        codes[c] = codes.get(c, 0) + 1
    bytes_total = sum(b for _, _, b in res)
    print('round %d  %d concurrent  wall %.2fs  %.1f req/s  lat p50 %.0fms p95 %.0fms worst %.0fms  status %s  bytes %d'
          % (rnd, CONC, el, CONC / el, 1000 * pct(lat, .5), 1000 * pct(lat, .95),
             1000 * max(lat), json.dumps(codes), bytes_total))
    allr.append(CONC / el)
    time.sleep(2)
print('URL %s  concurrency %d  rounds %d  req/s median %.1f  min %.1f  max %.1f'
      % (URL, CONC, ROUNDS, statistics.median(allr), min(allr), max(allr)))

# --- sustained mode: keep CONC workers in flight for SECS and count completions per second ---
def sustained(url, conc, secs):
    import threading
    stop = time.time() + secs
    lat = []; codes = {}; lock = threading.Lock()
    def worker():
        n = 0
        while time.time() < stop:
            n += 1
            c, t, b = one(hash((threading.get_ident(), n)) & 0xFFFFFFF)
            with lock:
                lat.append(t); codes[c] = codes.get(c, 0) + 1
    th = [threading.Thread(target=worker) for _ in range(conc)]
    t0 = time.time()
    for t in th: t.start()
    for t in th: t.join()
    el = time.time() - t0
    print('sustained %d concurrent for %ss: %d requests, %.1f req/s, lat p50 %.0fms p95 %.0fms worst %.0fms, status %s'
          % (conc, secs, len(lat), len(lat) / el, 1000 * pct(lat, .5), 1000 * pct(lat, .95), 1000 * max(lat), json.dumps(codes)))
    return len(lat) / el
