#!/usr/bin/env python3
"""Cold-cache perf run: 4x CPU, emulated 1.6 Mbps / 150 ms RTT, fresh profile per run.
Prints one line per run: FCP, LCP, TBT (sum of longtask duration-50 after FCP), long tasks,
entry wire bytes, total wire bytes, decoded entry bytes.
Usage: python3 perf.py <path> <width> <height> <runs> [label]
"""
import sys, time, json, re
sys.path.insert(0, '/tmp/mo')
from ex import Drv

BASE = 'https://nursegulf.pages.dev'
HOOK = r"""
window.__perf = {lcp: 0, fcp: 0, longtasks: [], errors: []};
try { new PerformanceObserver(function(l){ l.getEntries().forEach(function(e){ if (e.startTime > 0) window.__perf.lcp = e.startTime; }); }).observe({type:'largest-contentful-paint', buffered:true}); } catch(e) {}
try { new PerformanceObserver(function(l){ l.getEntries().forEach(function(e){ if (e.name === 'first-contentful-paint') window.__perf.fcp = e.startTime; }); }).observe({type:'paint', buffered:true}); } catch(e) {}
try { new PerformanceObserver(function(l){ l.getEntries().forEach(function(e){ window.__perf.longtasks.push([e.startTime, e.duration]); }); }).observe({type:'longtask', buffered:true}); } catch(e) {}
window.addEventListener('error', function(e){ window.__perf.errors.push(String(e.message)); });
"""

def one(path, w, h, label, settle=20):
    d = Drv(BASE, w=w, h=h, dpr=2, prof='/tmp/mo/prof-perf')
    try:
        d.cmd('Network.setCacheDisabled', {'cacheDisabled': True})
        d.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': HOOK})
        d.cmd('Emulation.setCPUThrottlingRate', {'rate': 4})
        d.cmd('Network.emulateNetworkConditions', {'offline': False, 'latency': 150,
              'downloadThroughput': int(1.6 * 1024 * 1024 / 8), 'uploadThroughput': int(0.75 * 1024 * 1024 / 8)})
        t0 = time.time()
        d.cmd('Page.navigate', {'url': BASE + path + ('&' if '?' in path else '?') + 'cb=%d' % int(time.time() * 1000)})
        time.sleep(settle)
        splash = 'TAP ANYWHERE' in d.text()
        raw = d.ev("JSON.stringify({p:window.__perf, r:performance.getEntriesByType('resource').map(function(x){return [x.name, x.transferSize, x.encodedBodySize, x.decodedBodySize]}), nav: performance.getEntriesByType('navigation').map(function(n){return [n.transferSize, n.domContentLoadedEventEnd, n.loadEventEnd]})})")
        if not raw:
            print('%-28s %dx%d RUN FAILED (no data)' % (label, w, h)); return None
        j = json.loads(raw)
        p = j['p']; res = j['r']
        fcp = p['fcp'] or 0.0; lcp = p['lcp'] or 0.0
        lt = [x for x in p['longtasks'] if x[0] >= fcp]
        tbt = sum(max(0.0, x[1] - 50) for x in lt)
        entry = [(n, tr, enc, dec) for (n, tr, enc, dec) in res if re.search(r'assets/index-[A-Za-z0-9_-]+\.js', n)]
        total_wire = sum((x[1] or 0) for x in res) + (j['nav'][0][0] if j['nav'] else 0)
        row = dict(label=label, w=w, h=h, fcp=round(fcp), lcp=round(lcp), tbt=round(tbt),
                   longtasks=len(lt), entry_wire=(entry[0][1] if entry else None),
                   entry_decoded=(entry[0][3] if entry else None), total_wire=total_wire,
                   errors=len(p['errors']), splash=splash)
        print('%-28s %dx%d FCP %-5s LCP %-5s TBT %-6s LT %-3s entry_wire %-8s entry_decoded %-9s page_wire %-9s errs %-2s splash %s'
              % (label, w, h, row['fcp'], row['lcp'], row['tbt'], row['longtasks'],
                 row['entry_wire'], row['entry_decoded'], row['total_wire'], row['errors'],
                 'YES' if splash else 'no'))
        return row
    finally:
        d.close()

if __name__ == '__main__':
    path = sys.argv[1]; w = int(sys.argv[2]); h = int(sys.argv[3]); runs = int(sys.argv[4])
    label = sys.argv[5] if len(sys.argv) > 5 else path
    rows = []
    for i in range(runs):
        r = one(path, w, h, '%s run%d' % (label, i + 1))
        if r: rows.append(r)
        time.sleep(2)
    if rows:
        med = lambda k: sorted(r[k] for r in rows)[len(rows)//2]
        print('MEDIAN %s %dx%d LCP %s TBT %s longtasks %s entry_wire %s page_wire %s'
              % (label, w, h, med('lcp'), med('tbt'), med('longtasks'), med('entry_wire'), med('total_wire')))
