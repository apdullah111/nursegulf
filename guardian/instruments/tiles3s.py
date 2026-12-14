#!/usr/bin/env python3
"""What the wall asks for in its first three seconds.

The fault this measures, stated plainly: on /interview/ the browser is asked for every tile
photograph immediately, so the wall is not deferred at all. The number that proves or
disproves a fix is therefore not the LCP but the state at three seconds after navigation:
how many of the tiles already carry a src, how many image requests the browser has begun,
and how many image bytes have actually arrived by then.

Profile: 390x844, DPR 2, cold cache, 4x CPU, 1.6 Mbps / 150 ms RTT, the same as every other
read. Prints the LCP from the same run so the two numbers travel together.

Usage: python3 tiles3s.py [host-label] [route]
       python3 tiles3s.py github.io /interview/
"""
import sys, time, json
sys.path.insert(0, '/tmp/mo')
from ex import Drv

HOSTS = {'pages.dev': 'https://nursegulf.pages.dev',
         'github.io': 'https://apdullah111.github.io/nursegulf'}
HOOK = r"""
window.__perf = {lcp: 0};
try { new PerformanceObserver(function(l){ l.getEntries().forEach(function(e){ if (e.startTime > 0) window.__perf.lcp = e.startTime; }); }).observe({type:'largest-contentful-paint', buffered:true}); } catch(e) {}
"""

SNAP = r"""
(function(){
  var now = performance.now();
  var tiles = document.querySelectorAll('.ph-tile');
  var withSrc = 0;
  tiles.forEach(function(t){ var i = t.querySelector('img'); if (i && (i.currentSrc || i.src)) withSrc++; });
  var r = performance.getEntriesByType('resource');
  var isImg = function(n){ return /\.(avif|webp|png|jpe?g)(\?|$)/i.test(n); };
  var started = 0, done = 0, bytes = 0, bytesDone = 0;
  r.forEach(function(x){
    if (!isImg(x.name)) return;
    if (x.startTime <= 3000) {
      started++;
      if (x.responseEnd > 0 && x.responseEnd <= 3000) { done++; bytesDone += (x.transferSize || 0); }
    }
    bytes += (x.transferSize || 0);
  });
  var imgs = document.querySelectorAll('img');
  var complete = 0;
  imgs.forEach(function(i){ if (i.complete && i.naturalWidth > 0) complete++; });
  return JSON.stringify({t: Math.round(now), tiles: tiles.length, withSrc: withSrc,
    img_requests_started_3s: started, img_requests_done_3s: done,
    img_bytes_done_3s: bytesDone, img_bytes_total: bytes, imgs: imgs.length, complete: complete,
    lcp: Math.round(window.__perf ? window.__perf.lcp : 0)});
})()
"""

def one(label, route):
    d = Drv(HOSTS[label], w=390, h=844, dpr=2, prof='/tmp/mo/prof-tiles3s-' + label.replace('.', ''))
    try:
        d.cmd('Network.setCacheDisabled', {'cacheDisabled': True})
        d.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': HOOK})
        d.cmd('Emulation.setCPUThrottlingRate', {'rate': 4})
        d.cmd('Network.emulateNetworkConditions', {'offline': False, 'latency': 150,
              'downloadThroughput': int(1.6 * 1024 * 1024 / 8), 'uploadThroughput': int(0.75 * 1024 * 1024 / 8)})
        t0 = time.time()
        d.cmd('Page.navigate', {'url': HOSTS[label] + route + ('&' if '?' in route else '?') + 'cb=%d' % int(time.time() * 1000)})
        time.sleep(max(0.0, 3.0 - (time.time() - t0)))
        snap = d.ev(SNAP)
        time.sleep(16)
        final = d.ev(SNAP)
        entry = d.ev("""(function(){var e=performance.getEntriesByType('resource').filter(function(n){
            return /assets\\/index-[A-Za-z0-9_-]+\\.js/.test(n.name)});return e.length?e[0].name.split('/').pop():'none'})()""")
    finally:
        d.close()
    return json.loads(snap), json.loads(final), entry

if __name__ == '__main__':
    label = sys.argv[1] if len(sys.argv) > 1 else 'pages.dev'
    route = sys.argv[2] if len(sys.argv) > 2 else '/interview/'
    s, f, entry = one(label, route)
    print('%s %s entry %s' % (label, route, entry))
    print('  AT 3s (measured at %.2fs): tiles %d, with a src %d, image requests started %d, finished %d, image bytes arrived %d'
          % (s['t'] / 1000.0, s['tiles'], s['withSrc'], s['img_requests_started_3s'],
             s['img_requests_done_3s'], s['img_bytes_done_3s']))
    print('  AT SETTLE: image bytes total %d, img elements %d, fully loaded %d, LCP %d ms'
          % (f['img_bytes_total'], f['imgs'], f['complete'], f['lcp']))
