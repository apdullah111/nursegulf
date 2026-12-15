#!/usr/bin/env python3
"""Cold /jobs/ load at the phone profile, measuring the loading-line window and the index transfer.

Profile: 390x844, DPR 2, cache disabled, 4x CPU throttle, 1.6 Mbps down / 0.75 Mbps up, 150 ms RTT.
Prints one line per run plus the resource timing of jobs/index.json.
Usage: python3 jobsperf.py <host-base> <runs> [shot-at-seconds]
"""
import sys, time, json, re
sys.path.insert(0, '/tmp/mo')
from ex import Drv

BASE = sys.argv[1].rstrip('/')
RUNS = int(sys.argv[2]) if len(sys.argv) > 2 else 1
SHOT_AT = float(sys.argv[3]) if len(sys.argv) > 3 else 5.0

HOOK = r"""
window.__perf = {lcp: 0, fcp: 0};
try { new PerformanceObserver(function(l){ l.getEntries().forEach(function(e){ if (e.startTime > 0) window.__perf.lcp = e.startTime; }); }).observe({type:'largest-contentful-paint', buffered:true}); } catch(e) {}
try { new PerformanceObserver(function(l){ l.getEntries().forEach(function(e){ if (e.name === 'first-contentful-paint') window.__perf.fcp = e.startTime; }); }).observe({type:'paint', buffered:true}); } catch(e) {}
"""

LOADING = 'Reading today'          # the status line the reader sees while waiting
LISTED = 'United States'           # first country row appears with the list


def one(i, shot=None):
    d = Drv(BASE, w=390, h=844, dpr=2, prof='/tmp/mo/prof-jobsperf')
    try:
        d.cmd('Network.setCacheDisabled', {'cacheDisabled': True})
        d.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': HOOK})
        d.cmd('Emulation.setCPUThrottlingRate', {'rate': 4})
        d.cmd('Network.emulateNetworkConditions', {'offline': False, 'latency': 150,
              'downloadThroughput': int(1.6 * 1024 * 1024 / 8),
              'uploadThroughput': int(0.75 * 1024 * 1024 / 8)})
        t0 = time.time()
        d.cmd('Page.navigate', {'url': BASE + '/jobs/?cb=%d' % int(time.time() * 1000)})
        t_loading = t_list = None
        shot_done = False
        deadline = t0 + 75
        while time.time() < deadline:
            el = time.time() - t0
            if not shot_done and el >= SHOT_AT and shot:
                d.shot(shot); shot_done = True
            try:
                tx = d.text() or ''
            except Exception:
                tx = ''
            if t_loading is None and LOADING in tx:
                t_loading = el
            if t_list is None and LISTED in tx:
                t_list = el
                break
            time.sleep(0.25)
        raw = d.ev("JSON.stringify({p:window.__perf, r:performance.getEntriesByType('resource').filter(function(x){return /jobs\\/index\\.json|feeds\\.json|assets\\/index-/.test(x.name)}).map(function(x){return [x.name.split('/').pop(), x.startTime, x.responseEnd, x.transferSize, x.encodedBodySize, x.decodedBodySize, x.duration]})})")
        j = json.loads(raw) if raw else {'p': {}, 'r': []}
        idx = [x for x in j['r'] if x[0] == 'index.json']
        feeds = [x for x in j['r'] if x[0] == 'feeds.json']
        fcp = round(j['p'].get('fcp') or 0)
        print('run %d  loading line first seen %-6s  list rendered %-6s  FCP %-5s  '
              % (i, ('%.2fs' % t_loading) if t_loading else 'not seen',
                 ('%.2fs' % t_list) if t_list else 'NOT IN 75s', fcp))
        for nm, row in (('feeds.json', feeds), ('jobs/index.json', idx)):
            if not row:
                print('   %-16s NOT OBSERVED' % nm); continue
            _, st, en, tr, enc, dec, dur = row[0]
            print('   %-16s start %-7.2f end %-7.2f transfer %-8s encoded %-8s decoded %-9s dur %-6.2f'
                  % (nm, st / 1000.0, en / 1000.0, tr, enc, dec, dur / 1000.0))
        return dict(loading=t_loading, listed=t_list, fcp=fcp, idx=idx[0] if idx else None)
    finally:
        d.close()


if __name__ == '__main__':
    for i in range(1, RUNS + 1):
        one(i, shot='/downloads/jobs-5s.png' if i == 1 else None)
