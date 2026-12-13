#!/usr/bin/env python3
"""Frame timing on a phone profile: 390x844 DPR2, cold cache, 4x CPU, 1.6 Mbps / 150 ms RTT.
Collects requestAnimationFrame deltas over a measured window, static and while scrolling,
and prints p50 / p95 / p99 / worst, the share of frames over 16.7 ms, and the implied fps.
Usage: python3 fps.py <path> <seconds> <static|scroll|both> [runs]
"""
import sys, time, json
sys.path.insert(0, '/tmp/mo')
from ex import Drv

BASE = 'https://nursegulf.pages.dev'
SAMPLER = r"""
window.__fps = {d: [], last: 0, stop: false};
(function loop(t){
  if (window.__fps.last) window.__fps.d.push(t - window.__fps.last);
  window.__fps.last = t;
  if (!window.__fps.stop) requestAnimationFrame(loop);
})(0);
"""

def pct(xs, q):
    if not xs: return None
    s = sorted(xs)
    i = min(len(s) - 1, int(round((len(s) - 1) * q)))
    return s[i]

def window_run(d, path, secs, mode):
    d.cmd('Network.setCacheDisabled', {'cacheDisabled': True})
    d.cmd('Emulation.setCPUThrottlingRate', {'rate': 4})
    d.cmd('Network.emulateNetworkConditions', {'offline': False, 'latency': 150,
          'downloadThroughput': int(1.6 * 1024 * 1024 / 8), 'uploadThroughput': int(0.75 * 1024 * 1024 / 8)})
    d.cmd('Page.navigate', {'url': BASE + path + ('&' if '?' in path else '?') + 'cb=%d' % int(time.time() * 1000)})
    time.sleep(12)                      # load and settle before the measured window
    d.ev(SAMPLER)
    t0 = time.time()
    if mode == 'scroll':
        steps = int(secs / 0.25)
        for i in range(steps):
            d.ev("window.scrollBy(0,%d)" % 90)
            time.sleep(0.25)
    else:
        time.sleep(secs)
    d.ev("window.__fps.stop = true")
    raw = d.ev("JSON.stringify({d: window.__fps.d, h: document.documentElement.scrollHeight, y: window.scrollY})")
    el = time.time() - t0
    if not raw:
        return None
    j = json.loads(raw)
    ds = [x for x in j['d'][1:] if x > 0]
    if not ds:
        return None
    over = sum(1 for x in ds if x > 16.7)
    return dict(n=len(ds), secs=round(el, 1), p50=round(pct(ds, .50), 1), p95=round(pct(ds, .95), 1),
                p99=round(pct(ds, .99), 1), worst=round(max(ds), 1),
                over167=over, over_share=round(100.0 * over / len(ds), 1),
                fps=round(len(ds) / el, 1), scrolled=j['y'], doc_h=j['h'])

if __name__ == '__main__':
    path = sys.argv[1]; secs = float(sys.argv[2]); mode = sys.argv[3] if len(sys.argv) > 3 else 'both'
    runs = int(sys.argv[4]) if len(sys.argv) > 4 else 1
    modes = ['static', 'scroll'] if mode == 'both' else [mode]
    for mode in modes:
        for r in range(runs):
            d = Drv(BASE, w=390, h=844, dpr=2, prof='/tmp/mo/prof-fps')
            try:
                res = window_run(d, path, secs, mode)
            finally:
                d.close()
            if not res:
                print('%-22s %-6s run%d NO FRAMES COLLECTED' % (path, mode, r + 1)); continue
            print('%-22s %-6s run%d %dx%d DPR2 4x 1.6Mbps/150ms  frames %-4d in %ss  p50 %-5s p95 %-5s p99 %-6s worst %-6s over16.7 %d (%.1f%%)  fps %s  scrolled %d/%d'
                  % (path, mode, r + 1, 390, 844, res['n'], res['secs'], res['p50'], res['p95'],
                     res['p99'], res['worst'], res['over167'], res['over_share'], res['fps'],
                     res['scrolled'], res['doc_h']))
            time.sleep(2)
