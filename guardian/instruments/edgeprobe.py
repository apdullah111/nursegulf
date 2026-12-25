import urllib.request, urllib.error, json, time, sys
from concurrent.futures import ThreadPoolExecutor

ids = []
f = False
for line in open('/tmp/ngrepo/guardian/edge-population.txt'):
    line = line.strip()
    if line.startswith('== STALE'):
        f = True; continue
    if line.startswith('== '):
        f = False; continue
    if f and line:
        ids.append(line)

HOSTS = {'pages.dev': 'https://nursegulf.pages.dev', 'github.io': 'https://apdullah111.github.io/nursegulf'}

def probe(args):
    host, slug, bust = args
    url = HOSTS[host] + '/interview/%s/' % slug
    if bust:
        url += '?cb=%d' % int(time.time() * 1000)
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 nursegulf-guardian', 'Cache-Control': 'no-cache', 'Pragma': 'no-cache'})
    try:
        with urllib.request.urlopen(req, timeout=25) as r:
            return (host, slug, bust, r.status)
    except urllib.error.HTTPError as e:
        return (host, slug, bust, e.code)
    except Exception as e:
        return (host, slug, bust, 'ERR:%s' % type(e).__name__)

jobs = [(h, s, b) for h in HOSTS for s in ids for b in (False, True)]
t0 = time.time()
with ThreadPoolExecutor(max_workers=10) as ex:
    res = list(ex.map(probe, jobs))
print('probed %d requests over %d ids on 2 hosts in %.1fs' % (len(jobs), len(ids), time.time() - t0))
for h in HOSTS:
    plain = {s: c for (hh, s, b, c) in res if hh == h and not b}
    bust = {s: c for (hh, s, b, c) in res if hh == h and b}
    stale = [s for s in ids if plain[s] == 200 and bust[s] == 404]
    dead = [s for s in ids if plain[s] == 404 and bust[s] == 404]
    other = [(s, plain[s], bust[s]) for s in ids if s not in stale and s not in dead]
    print('%s: %d ids | stale(200 plain/404 busted) %d | 404 both %d | other %d' % (h, len(ids), len(stale), len(dead), len(other)))
    if other:
        print('   other:', other[:10])
    print('   stale ids:', ' '.join(stale) if len(stale) < 45 else '(%d, see below)' % len(stale))
