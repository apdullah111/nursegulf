#!/usr/bin/env python3
"""What IS the LCP element, and where did its time go. Same profile as perf.py:
cold cache, 4x CPU, 1.6 Mbps down / 0.75 up, 150 ms RTT, 390x844 DPR 2.
Usage: python3 perf_lcp.py <path> <width> <height> <runs> [label]
"""
import sys, time, json
sys.path.insert(0, '/tmp/mo')
from ex import Drv

BASE = 'https://nursegulf.pages.dev'
HOOK = r"""
window.__perf = {fcp: 0, lcpEl: null, lcpEntries: []};
try {
  new PerformanceObserver(function(l){ l.getEntries().forEach(function(e){
    var el = e.element;
    var rec = {startTime: e.startTime, size: e.size, renderTime: e.renderTime, loadTime: e.loadTime,
               url: e.url || null,
               tag: el ? el.tagName : null, id: el ? el.id : null,
               cls: el && el.className ? String(el.className).slice(0, 80) : null,
               src: el ? (el.currentSrc || el.src || null) : null,
               text: el && el.innerText ? el.innerText.replace(/\s+/g, ' ').slice(0, 70) : null};
    window.__perf.lcpEntries.push(rec); window.__perf.lcpEl = rec;
  }); }).observe({type:'largest-contentful-paint', buffered:true});
} catch(e) {}
try { new PerformanceObserver(function(l){ l.getEntries().forEach(function(e){ if (e.name === 'first-contentful-paint') window.__perf.fcp = e.startTime; }); }).observe({type:'paint', buffered:true}); } catch(e) {}
"""

def one(path, w, h, label, settle=20):
    d = Drv(BASE, w=w, h=h, dpr=2, prof='/tmp/mo/prof-perf')
    try:
        d.cmd('Network.setCacheDisabled', {'cacheDisabled': True})
        d.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': HOOK})
        d.cmd('Emulation.setCPUThrottlingRate', {'rate': 4})
        d.cmd('Network.emulateNetworkConditions', {'offline': False, 'latency': 150,
              'downloadThroughput': int(1.6 * 1024 * 1024 / 8), 'uploadThroughput': int(0.75 * 1024 * 1024 / 8)})
        d.cmd('Page.navigate', {'url': BASE + path + ('&' if '?' in path else '?') + 'cb=%d' % int(time.time() * 1000)})
        time.sleep(settle)
        raw = d.ev("JSON.stringify({p: window.__perf, res: performance.getEntriesByType('resource').map(function(x){return [x.name, x.transferSize, x.encodedBodySize, x.decodedBodySize, x.startTime, x.responseEnd, x.duration]}), nav: performance.getEntriesByType('navigation').map(function(n){return [n.responseStart, n.responseEnd, n.domContentLoadedEventEnd, n.loadEventEnd]})})")
        if not raw:
            print('%-22s %dx%d RUN FAILED' % (label, w, h)); return None
        j = json.loads(raw); p = j['p']; res = j['res']; nav = j['nav'][0] if j['nav'] else None
        el = p.get('lcpEl') or {}
        print('%-22s %dx%d FCP %s  LCP %s' % (label, w, h, round(p.get('fcp') or 0), round(el.get('startTime') or 0)))
        print('    ELEMENT  tag=%s id=%s class=%s size=%s' % (el.get('tag'), el.get('id'), el.get('cls'), el.get('size')))
        print('    SOURCE   %s' % (el.get('src') or el.get('url') or '(no resource: a text or CSS-painted element)'))
        if el.get('text'): print('    TEXT     "%s"' % el['text'])
        print('    PHASES   renderTime %s  loadTime %s  startTime %s' % (el.get('renderTime'), el.get('loadTime'), el.get('startTime')))
        url = el.get('src') or el.get('url')
        if url:
            for (n, tr, enc, dec, st, re_, du) in res:
                if n.split('?')[0] == url.split('?')[0]:
                    print('    RESOURCE %s  transfer %s B  decoded %s B  start %s  responseEnd %s  duration %s'
                          % (n.split('/')[-1], tr, dec, round(st), round(re_), round(du)))
                    if el.get('renderTime'):
                        print('    GAP      responseEnd -> renderTime = %s ms' % round(el['renderTime'] - re_))
                    break
            else:
                print('    RESOURCE not in the resource timeline (inline, CSS background, or cached)')
        if nav:
            print('    DOCUMENT responseStart %s  responseEnd %s  DCL %s  load %s' % tuple(round(x) for x in nav))
        return el
    finally:
        d.close()

if __name__ == '__main__':
    path = sys.argv[1]; w = int(sys.argv[2]); h = int(sys.argv[3]); runs = int(sys.argv[4])
    label = sys.argv[5] if len(sys.argv) > 5 else path
    for i in range(runs):
        one(path, w, h, '%s run%d' % (label, i + 1))
        time.sleep(2)
