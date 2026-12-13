#!/usr/bin/env python3
"""Frame-timing control and cross-check.
Measures rAF deltas on any URL at any CPU throttle rate, so a 30 fps reading can be told
apart from a slow page. Usage:
  python3 fpsctl.py <url> <cpuRate> <secs> [settle] [scroll|static]
url may be about:blank for the control.
"""
import sys, time, json
sys.path.insert(0, '/tmp/mo')
from ex import Drv

SAMPLER = r"""
window.__fps = {d: [], last: 0, stop: false};
(function loop(t){ if (window.__fps.last) window.__fps.d.push(t - window.__fps.last);
  window.__fps.last = t; if (!window.__fps.stop) requestAnimationFrame(loop); })(0);
"""

def pct(xs, q):
    s = sorted(xs)
    return s[min(len(s) - 1, int(round((len(s) - 1) * q)))]

url = sys.argv[1]
rate = float(sys.argv[2]) if len(sys.argv) > 2 else 4
secs = float(sys.argv[3]) if len(sys.argv) > 3 else 6
settle = float(sys.argv[4]) if len(sys.argv) > 4 else 8
mode = sys.argv[5] if len(sys.argv) > 5 else 'static'

d = Drv('https://nursegulf.pages.dev', w=390, h=844, dpr=2, prof='/tmp/mo/prof-fpsctl')
try:
    d.cmd('Network.setCacheDisabled', {'cacheDisabled': True})
    d.cmd('Emulation.setCPUThrottlingRate', {'rate': rate})
    if url != 'about:blank':
        d.cmd('Network.emulateNetworkConditions', {'offline': False, 'latency': 150,
              'downloadThroughput': int(1.6 * 1024 * 1024 / 8), 'uploadThroughput': int(0.75 * 1024 * 1024 / 8)})
    t = url if url == 'about:blank' else url + ('&' if '?' in url else '?') + 'cb=%d' % int(time.time() * 1000)
    d.cmd('Page.navigate', {'url': t})
    time.sleep(settle)
    d.ev(SAMPLER)
    t0 = time.time()
    if mode == 'scroll':
        for _ in range(int(secs / 0.25)):
            d.ev("window.scrollBy(0,90)"); time.sleep(0.25)
    else:
        time.sleep(secs)
    d.ev("window.__fps.stop = true")
    raw = d.ev("JSON.stringify(window.__fps.d)")
    el = time.time() - t0
finally:
    d.close()

ds = [x for x in (json.loads(raw) if raw else [])[1:] if x > 0]
if not ds:
    print('%s @%sx NO FRAMES' % (url, rate)); raise SystemExit(1)
over = sum(1 for x in ds if x > 16.7)
print('%-46s @%sx %-6s frames %-4d in %ss  p50 %-5s p95 %-5s p99 %-6s worst %-6s over16.7 %d (%.1f%%)  fps %.1f'
      % (url, rate, mode, len(ds), round(el, 1), round(pct(ds, .5), 1), round(pct(ds, .95), 1),
         round(pct(ds, .99), 1), round(max(ds), 1), over, 100.0 * over / len(ds), len(ds) / el))
