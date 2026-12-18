#!/usr/bin/env python3
"""The request waterfall for what must arrive before a student sees anything.

PROFILE: 390x844 DPR 2, cold cache, 4x CPU, 1.6 Mbps down / 0.75 up, 150 ms RTT, fresh profile -
the same stand-in as perf_mainthread.py, so the two instruments describe the same load.

WHAT IT MEASURES: every request the page makes, with CDP's own account of WHO asked for it - the
initiator type (parser, script, preload, link, other) and, for a script, the URL of the script that
asked. That is the difference between "the entry imports the vendor chunk" and "the vendor chunk is
hinted from the HTML": in the first case the request cannot start until the entry has parsed, which
serialises two round trips; in the second it starts with the HTML.

WHAT IT DOES NOT COVER: whether a chunk is on the render path is inferred from its timing against
first contentful paint and the app's ready mark, not proved from a coverage profile. A chunk that
arrives early and is never used still looks early here.

Usage: python3 perf_waterfall.py [path] [host] [runs]
"""
import sys, json, time, shutil

sys.path.insert(0, '/tmp/mo')
from ex import Drv

HOSTS = {'pages': 'https://nursegulf.pages.dev', 'gh': 'https://apdullah111.github.io/nursegulf'}
PATH = sys.argv[1] if len(sys.argv) > 1 else '/'
HOST = sys.argv[2] if len(sys.argv) > 2 else 'pages'
RUNS = int(sys.argv[3]) if len(sys.argv) > 3 else 2
BASE = HOSTS[HOST]

HOOK = r"""
window.__wf = {fcp: null, ready: null};
try { new PerformanceObserver(function(l){ l.getEntries().forEach(function(e){ if (window.__wf.fcp === null) window.__wf.fcp = e.startTime; }); }).observe({type:'paint', buffered:true}); } catch(e) {}
(function(){ var t = setInterval(function(){ if (document.querySelector('[data-ng-app]') && window.__wf.ready === null) { window.__wf.ready = performance.now(); clearInterval(t);} }, 25); })();
"""


class NetDrv(Drv):
    def __init__(self, *a, **k):
        self.reqs = {}
        super().__init__(*a, **k)

    def _evt(self, msg):
        m = msg.get('method')
        p = msg.get('params') or {}
        if m == 'Network.requestWillBeSent':
            r = p.get('request') or {}
            init = p.get('initiator') or {}
            stack = (init.get('stack') or {}).get('callFrames') or []
            self.reqs[p.get('requestId')] = {
                'url': r.get('url'), 'type': p.get('type'),
                'init': init.get('type'),
                'init_url': (stack[0].get('url') if stack else None) or init.get('url'),
                'start': p.get('timestamp') * 1000.0,
                'end': None, 'bytes': None, 'prio': r.get('initialPriority'),
            }
        elif m == 'Network.responseReceived':
            q = self.reqs.get(p.get('requestId'))
            if q:
                q['status'] = (p.get('response') or {}).get('status')
        elif m == 'Network.loadingFinished':
            q = self.reqs.get(p.get('requestId'))
            if q:
                q['end'] = p.get('timestamp') * 1000.0
                q['bytes'] = p.get('encodedDataLength')
        else:
            super()._evt(msg)

    def pump(self, seconds):
        end = time.time() + seconds
        self.ws.settimeout(0.2)
        while time.time() < end:
            try:
                raw = self.ws.recv()
            except Exception:
                continue
            try:
                self._evt(json.loads(raw))
            except Exception:
                pass


def one(i):
    prof = '/tmp/mo/prof-wf-%d' % i
    shutil.rmtree(prof, ignore_errors=True)
    d = NetDrv(BASE, w=390, h=844, dpr=2, prof=prof)
    try:
        d.cmd('Network.setCacheDisabled', {'cacheDisabled': True})
        d.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': HOOK})
        d.cmd('Emulation.setCPUThrottlingRate', {'rate': 4})
        d.cmd('Network.emulateNetworkConditions', {'offline': False, 'latency': 150,
              'downloadThroughput': int(1.6 * 1024 * 1024 / 8),
              'uploadThroughput': int(0.75 * 1024 * 1024 / 8)})
        d.cmd('Page.navigate', {'url': BASE + PATH + ('&' if '?' in PATH else '?') + 'cb=%d' % int(time.time() * 1000)})
        d.pump(9.0)
        marks = d.ev("JSON.stringify(window.__wf || {})")
    finally:
        d.close()
    wf = json.loads(marks) if marks else {}
    rows = []
    t0 = min([q['start'] for q in d.reqs.values()] or [0])
    for q in d.reqs.values():
        rows.append({
            'name': (q['url'] or '').rsplit('/', 1)[-1] or q['url'],
            'kind': q.get('type'), 'init': q.get('init'),
            'init_name': (q.get('init_url') or '').rsplit('/', 1)[-1],
            'start': round(q['start'] - t0, 0),
            'end': round((q['end'] or q['start']) - t0, 0),
            'ms': round((q['end'] or q['start']) - q['start'], 0),
            'bytes': q.get('bytes'), 'status': q.get('status'), 'prio': q.get('prio'),
        })
    rows.sort(key=lambda r: r['start'])
    return wf, rows


def main():
    print('profile: 390x844 DPR 2, cold cache, 4x CPU, 1.6 Mbps / 0.75 up, 150 ms RTT, fresh profile')
    print('host %s path %s' % (BASE, PATH))
    for i in range(RUNS):
        wf, rows = one(i)
        fcp, ready = wf.get('fcp'), wf.get('ready')
        print('\nrun %d  FCP %s ms  READY %s ms' % (i + 1, round(fcp or 0), round(ready or 0)))
        print('  %-34s %-8s %-8s %-28s %7s %7s %8s %6s' % ('file', 'type', 'init', 'initiated by', 'start', 'end', 'bytes', 'prio'))
        for r in rows:
            if False:
                continue
            print('  %-34s %-8s %-8s %-28s %7.0f %7.0f %8s %6s' % (
                (r['name'] or '')[:34], (r['kind'] or '')[:8], (r['init'] or '')[:8],
                (r['init_name'] or '-')[:28], r['start'], r['end'], r['bytes'], r['prio']))
        js = [r for r in rows if r['kind'] == 'Script']
        crit = [r for r in js if ready and r['start'] <= ready]
        print('  BEFORE-READY TOTAL: %d bytes over %d requests' % (sum((r['bytes'] or 0) for r in rows if ready and r['start'] <= ready), len([r for r in rows if ready and r['start'] <= ready])))
        print('  JS: %d requests, %d bytes total; %d start before READY, %d bytes on that set' %
              (len(js), sum((r['bytes'] or 0) for r in js), len(crit), sum((r['bytes'] or 0) for r in crit)))
        late = [r for r in js if ready and r['start'] > ready]
        for r in late:
            print('  AFTER READY: %s starts %s ms, ends %s ms, %s bytes, initiated by %s' %
                  (r['name'], r['start'], r['end'], r['bytes'], r['init_name'] or r['init']))


if __name__ == '__main__':
    main()
