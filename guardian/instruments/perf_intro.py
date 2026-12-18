#!/usr/bin/env python3
"""When can a first-time visitor act? The arrival overlay's timings, same profile as perf.py.
Usage: python3 perf_intro.py <path> <width> <height> <auto|tap@ms> [label]
"""
import sys, time, json
sys.path.insert(0, '/tmp/mo')
from ex import Drv
BASE = 'https://nursegulf.pages.dev'
HOOK = r"""
window.__i = {seen: null, gone: null, tapAt: null, cover: null};
(function(){
  function tick(){
    var el = document.getElementById('ng-intro');
    var now = performance.now();
    if (el && window.__i.seen === null) {
      window.__i.seen = now;
      var cs = getComputedStyle(el);
      window.__i.cover = {position: cs.position, pointerEvents: cs.pointerEvents, zIndex: cs.zIndex, opacity: cs.opacity};
    }
    // REMOVAL IS DISMISSAL TOO, and missing that cost two wrong readings on 18 Dec: the first
    // version of this probe only watched for a fade to opacity 0, so an overlay that was removed
    // from the DOM read as "still on screen at 20 s" when it had cleared at 3.6 s.
    if (window.__i.seen !== null && window.__i.gone === null) {
      if (!el) { window.__i.gone = now; window.__i.removed = true; }
      else {
        var cs2 = getComputedStyle(el);
        if (cs2.display === 'none' || cs2.visibility === 'hidden' || parseFloat(cs2.opacity) < 0.01 || !el.isConnected) {
          window.__i.gone = now;
        }
      }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
"""
def one(path, w, h, mode, label, settle=12):
    d = Drv(BASE, w=w, h=h, dpr=2, prof='/tmp/mo/prof-intro')
    try:
        d.cmd('Network.setCacheDisabled', {'cacheDisabled': True})
        d.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': HOOK})
        d.cmd('Emulation.setCPUThrottlingRate', {'rate': 4})
        d.cmd('Network.emulateNetworkConditions', {'offline': False, 'latency': 150,
              'downloadThroughput': int(1.6*1024*1024/8), 'uploadThroughput': int(0.75*1024*1024/8)})
        d.cmd('Page.navigate', {'url': BASE + path + ('&' if '?' in path else '?') + 'cb=%d' % int(time.time()*1000)})
        if mode.startswith('tap@'):
            at = int(mode.split('@')[1]) / 1000.0
            time.sleep(at)
            d.cmd('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': w//2, 'y': h//2, 'button': 'left', 'clickCount': 1})
            d.cmd('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': w//2, 'y': h//2, 'button': 'left', 'clickCount': 1})
            d.ev("window.__i.tapAt = performance.now()")
            time.sleep(max(0.5, settle - at))
        else:
            time.sleep(settle)
        raw = d.ev("JSON.stringify(window.__i)")
        j = json.loads(raw)
        print('%-26s %dx%d overlay seen %s ms, gone %s ms, on screen %s ms  cover=%s'
              % (label, w, h,
                 None if j['seen'] is None else round(j['seen']),
                 None if j['gone'] is None else round(j['gone']),
                 None if (j['gone'] is None or j['seen'] is None) else round(j['gone']-j['seen']),
                 j['cover']))
        return j
    finally:
        d.close()

if __name__ == '__main__':
    path, w, h, mode = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
    label = sys.argv[5] if len(sys.argv) > 5 else mode
    one(path, w, h, mode, label)
