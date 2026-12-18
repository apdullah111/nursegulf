#!/usr/bin/env python3
"""What is the main thread doing between the document arriving and the app signalling ready.

PROFILE: 390x844 DPR 2, cold cache, 4x CPU throttle, 1.6 Mbps down / 0.75 up, 150 ms RTT, fresh
profile per run - the same stand-in for a mid-range Android on mobile data that perf.py and
perf_lcp.py use, so the numbers are comparable with the LCP and intro work.

WHAT IT MEASURES: a Chrome trace of the renderer main thread, from navigation start to two seconds
after the app marks itself ready. Every trace event is assigned its SELF time (duration minus its
children on the same thread) and bucketed:
  PARSE     ParseHTML, ParseAuthorStyleSheet, ParseCSS and the HTML parser's own events
  COMPILE   v8.compile, v8.compileModule, ScriptCompile, V8.CompileCode, V8.CompileModule
  EXECUTE   v8.run, v8.callFunction, EvaluateScript, FunctionCall, and the XHR events that call back
  STYLE     UpdateLayoutTree, RecalculateStyles, InvalidateLayout
  LAYOUT    Layout, PrePaint, Layerize
  PAINT     Paint, Rasterize, Commit, CompositeLayers
  GC        MinorGC, MajorGC, BlinkGC, CppGC
  OTHER     everything else on the thread (Task, TimerFire, EventDispatch, RunMicrotasks, ...)

WHAT IT DOES NOT COVER: work on other threads (the compositor, worker threads, the raster threads).
A breakdown of the main thread is not a breakdown of the phone. It also cannot see inside a V8
script compile - "compile 400 ms" is one number for 900 KB of JavaScript, not a per-module account.

THE INSTRUMENT MUST BE ABLE TO FAIL: if the app never marks itself ready, the run prints
NO-READY and exits 3 rather than reporting a window it did not observe. If the trace comes back
without a renderer main thread, it prints NO-THREAD and exits 3.

Usage: python3 perf_mainthread.py [path] [runs] [host]
"""
import sys, os, json, time, shutil, subprocess, statistics, collections

sys.path.insert(0, '/tmp/mo')
from ex import Drv

HOSTS = {'pages': 'https://nursegulf.pages.dev', 'gh': 'https://apdullah111.github.io/nursegulf'}
PATH = sys.argv[1] if len(sys.argv) > 1 else '/'
RUNS = int(sys.argv[2]) if len(sys.argv) > 2 else 2
HOST = sys.argv[3] if len(sys.argv) > 3 else 'pages'
BASE = HOSTS[HOST]

HOOK = r"""
window.__mt = {ready: null, overlayGone: null, nav: null, polls: 0, bodyAt: null};
(function(){
  var t = setInterval(function(){
    window.__mt.polls++;
    try {
      var el = document.querySelector('[data-ng-app]');
      if (el && window.__mt.ready === null) {
        window.__mt.ready = performance.now();
        window.__mt.bodyAt = document.body ? document.body.innerText.length : -1;
      }
      if (window.__mt.ready !== null && window.__mt.overlayGone === null) {
        var ov = document.querySelector('.top-in, .intro-overlay, [data-intro-overlay]');
        if (!ov) window.__mt.overlayGone = performance.now();
      }
      if (window.__mt.polls > 400) clearInterval(t);
    } catch (e) { window.__mt.err = String(e); }
  }, 25);
  window.addEventListener('load', function(){
    var n = performance.getEntriesByType('navigation')[0];
    if (n) window.__mt.nav = {start: 0, responseEnd: n.responseEnd, dcl: n.domContentLoadedEventEnd, load: n.loadEventEnd};
  });
})();
"""

BUCKETS = [
    ('PARSE', ('ParseHTML', 'ParseAuthorStyleSheet', 'ParseCSS', 'HTMLDocumentParser', 'parseHTML')),
    ('COMPILE', ('v8.compile', 'v8.compileModule', 'ScriptCompile', 'V8.CompileCode', 'V8.CompileModule',
                 'V8.CompileEval', 'CompileScript', 'CompileCode', 'CompileModule', 'compile')),
    ('EXECUTE', ('v8.run', 'v8.callFunction', 'EvaluateScript', 'FunctionCall', 'XHRLoad', 'XHRReadyStateChange',
                 'v8.callFunction', 'RunScript', 'ExecuteScript')),
    ('STYLE', ('UpdateLayoutTree', 'RecalculateStyles', 'InvalidateLayout', 'ScheduleStyleRecalculation')),
    ('LAYOUT', ('Layout', 'PrePaint', 'Layerize', 'UpdateLayer', 'IntersectionObserverController')),
    ('PAINT', ('Paint', 'Rasterize', 'Commit', 'CompositeLayers', 'PaintImage', 'Decode Image')),
    ('GC', ('MinorGC', 'MajorGC', 'BlinkGC', 'CppGC', 'V8.GC', 'GC')),
]


def bucket_of(name):
    for label, names in BUCKETS:
        if name in names:
            return label
    low = name.lower()
    if 'compile' in low:
        return 'COMPILE'
    if low.startswith('v8.run') or low.startswith('v8.call'):
        return 'EXECUTE'
    if 'parsehtml' in low or 'parsecss' in low or 'parsestylesheet' in low:
        return 'PARSE'
    if 'layout' in low and 'invalidate' not in low:
        return 'LAYOUT'
    if 'paint' in low or 'raster' in low or 'composite' in low:
        return 'PAINT'
    if low.endswith('gc') or low.startswith('gc'):
        return 'GC'
    return 'OTHER'


class TraceDrv(Drv):
    def __init__(self, *a, **k):
        self.trace = []
        super().__init__(*a, **k)

    def _evt(self, msg):
        m = msg.get('method')
        if m == 'Tracing.dataCollected':
            self.trace.extend((msg.get('params') or {}).get('value') or [])
        elif m == 'Tracing.bufferUsage':
            pass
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


def one(run):
    prof = '/tmp/mo/prof-mt-%d' % run
    shutil.rmtree(prof, ignore_errors=True)
    d = TraceDrv(BASE, w=390, h=844, dpr=2, prof=prof)
    try:
        d.cmd('Network.setCacheDisabled', {'cacheDisabled': True})
        d.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': HOOK})
        d.cmd('Emulation.setCPUThrottlingRate', {'rate': 4})
        d.cmd('Network.emulateNetworkConditions', {'offline': False, 'latency': 150,
              'downloadThroughput': int(1.6 * 1024 * 1024 / 8),
              'uploadThroughput': int(0.75 * 1024 * 1024 / 8)})
        d.trace = []
        d.cmd('Tracing.start', {'categories': 'devtools.timeline,v8,v8.execute,blink.user_timing,loading,'
                                             'disabled-by-default-devtools.timeline,disabled-by-default-v8.compile,'
                                             'disabled-by-default-blink.debug,disabled-by-default-devtools.timeline.stack,v8.gc,disabled-by-default-v8.gc',
                                'options': 'sampling-frequency=10000'})
        url = BASE + PATH + ('&' if '?' in PATH else '?') + 'cb=%d' % int(time.time() * 1000)
        d.cmd('Page.navigate', {'url': url})
        d.pump(7.5)
        marks = d.ev("JSON.stringify({mt: window.__mt || {}, res: performance.getEntriesByType('resource').map(function(r){return [r.name, r.initiatorType, r.transferSize, Math.round(r.startTime), Math.round(r.responseEnd)];}), nav: performance.getEntriesByType('navigation').map(function(n){return [Math.round(n.responseEnd), Math.round(n.domContentLoadedEventEnd)];})})")
        d.cmd('Tracing.end')
        d.pump(4.0)
        tr = d.trace
    finally:
        d.close()
    if not marks:
        return None, 'NO-MARKS', []
    blob = json.loads(marks)
    mt = blob.get('mt') or {}
    mt['res'] = blob.get('res') or []
    if mt.get('ready') is None:
        return None, 'NO-READY', []
    return mt, None, tr


def analyse(tr, mt):
    threads = {}
    for e in tr:
        if e.get('ph') == 'M' and e.get('name') == 'thread_name':
            threads[(e.get('pid'), e.get('tid'))] = (e.get('args') or {}).get('name')
    cands = [k for k, v in threads.items() if v == 'CrRendererMain']
    if not cands:
        return None
    # the busiest renderer main thread, in case an iframe or a spare renderer is present
    counts = collections.Counter((e.get('pid'), e.get('tid')) for e in tr if e.get('ph') == 'X')
    pid, tid = max(cands, key=lambda k: counts.get(k, 0))
    evs = [e for e in tr if e.get('ph') == 'X' and e.get('pid') == pid and e.get('tid') == tid and e.get('dur')]
    if not evs:
        return None
    t0 = min(e['ts'] for e in evs)
    nav = mt.get('nav') or {}
    boot_a = (nav.get('responseEnd') or 0) * 1000
    boot_b = mt['ready'] * 1000

    def window(lo, hi):
        sel = [e for e in evs if e['ts'] + e['dur'] > t0 + lo and e['ts'] < t0 + hi]
        sel.sort(key=lambda e: (e['ts'], -e['dur']))
        self_us = {}
        stack = []
        for e in sel:
            s_, en = e['ts'], e['ts'] + e['dur']
            while stack and stack[-1][1] <= s_:
                stack.pop()
            self_us[id(e)] = e['dur']
            for p_ in stack:
                self_us[id(p_[0])] -= min(e['dur'], p_[1] - s_)
            stack.append((e, en))
        rows = [(bucket_of(e['name']), e['name'], max(self_us.get(id(e), 0) / 1000.0, 0), e.get('args') or {})
                for e in sel]
        totals = collections.defaultdict(float)
        for b, n, ms, a in rows:
            totals[b] += ms
        busy = sum(totals.values())
        top = sorted(rows, key=lambda r: -r[2])[:10]
        return dict(totals={k: round(v, 1) for k, v in sorted(totals.items(), key=lambda x: -x[1])},
                    busy=round(busy, 1), span=round((hi - lo) / 1000.0, 1), top=top, events=len(sel))

    boot = window(boot_a, boot_b)
    # WHERE THE IDLE TIME GOES: the gaps between busy stretches in the boot window, and what was
    # still in flight during each. A gap with a request open is the main thread waiting on the wire,
    # not thinking; a gap with nothing open is the app waiting on a timer it scheduled.
    busy = sorted([(e['ts'] - t0, e['ts'] - t0 + e['dur']) for e in evs
                   if e['ts'] + e['dur'] > t0 + boot_a and e['ts'] < t0 + boot_b
                   and bucket_of(e['name']) != 'OTHER' or e['name'] in ('Task', 'ThreadControllerImpl::RunTask')])
    busy = sorted([(e['ts'] - t0, e['ts'] - t0 + e['dur']) for e in evs
                   if e['ts'] + e['dur'] > t0 + boot_a and e['ts'] < t0 + boot_b and e['dur'] > 2000])
    merged = []
    for a_, b_ in busy:
        if merged and a_ <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], b_)
        else:
            merged.append([a_, b_])
    res = mt.get('res') or []
    gaps = []
    prev_end = boot_a
    for a_, b_ in merged:
        if a_ - prev_end > 100000:
            lo, hi = prev_end / 1000.0, a_ / 1000.0
            inflight = [r[0].rsplit('/', 1)[-1] for r in res if r[3] < hi and r[4] > lo]
            gaps.append((round(hi - lo, 0), round(lo, 0), round(hi, 0), inflight[:4]))
        prev_end = max(prev_end, b_)
    if boot_b - prev_end > 100000:
        lo, hi = prev_end / 1000.0, boot_b / 1000.0
        inflight = [r[0].rsplit('/', 1)[-1] for r in res if r[3] < hi and r[4] > lo]
        gaps.append((round(hi - lo, 0), round(lo, 0), round(hi, 0), inflight[:4]))
    js = [r for r in res if r[0].endswith('.js')]
    boot['gaps'] = gaps
    boot['js_chunks'] = len(js)
    boot['js_bytes'] = sum((r[2] or 0) for r in js)
    boot['last_js_end'] = max([r[4] for r in js], default=0)
    after = window(boot_b, (mt['ready'] + 2000) * 1000)
    return {
        'response_end': round(nav.get('responseEnd') or 0, 1),
        'dcl': round(nav.get('dcl') or 0, 1),
        'ready': round(mt['ready'], 1),
        'overlay_gone': round(mt['overlayGone'], 1) if mt.get('overlayGone') else None,
        'boot_span': round(mt['ready'] - (nav.get('responseEnd') or 0), 1),
        'boot': boot,
        'after': after,
    }


def main():
    print('profile: 390x844 DPR 2, cold cache, 4x CPU, 1.6 Mbps down / 0.75 up, 150 ms RTT, fresh profile per run')
    print('host: %s  path: %s  runs: %d' % (BASE, PATH, RUNS))
    outs = []
    for i in range(RUNS):
        mt, err, tr = one(i)
        if err:
            print('run %d: %s' % (i + 1, err))
            if err == 'NO-READY':
                sys.exit(3)
            continue
        a = analyse(tr, mt)
        if not a:
            print('run %d: NO-THREAD (no renderer main thread in the trace)' % (i + 1))
            sys.exit(3)
        outs.append(a)
        print('run %d  responseEnd %s  DCL %s  READY %s  boot span %s ms (responseEnd -> ready)' %
              (i + 1, a['response_end'], a['dcl'], a['ready'], a['boot_span']))
        print('   BOOT  busy %s of %s ms  buckets: %s' % (a['boot']['busy'], a['boot']['span'], a['boot']['totals']))
        for (b, n, ms, args) in a['boot']['top'][:6]:
            print('        %6.1f ms  %-8s %-22s %s' % (ms, b, n, str(args)[:110]))
        print('   JS chunks %s  %s B  last chunk responseEnd %s ms' % (a['boot']['js_chunks'], a['boot']['js_bytes'], a['boot']['last_js_end']))
        for (ms, lo, hi, infl) in a['boot']['gaps'][:6]:
            print('        GAP %5.0f ms  %s -> %s ms  in flight: %s' % (ms, lo, hi, ', '.join(infl) or '(nothing open)'))
        print('   AFTER ready, 2 s: busy %s ms  %s' % (a['after']['busy'], a['after']['totals']))
    if len(outs) > 1:
        keys = set()
        for a in outs:
            keys |= set(a['boot']['totals'])
        med = {k: round(statistics.median([a['boot']['totals'].get(k, 0) for a in outs]), 1) for k in keys}
        print('MEDIAN BOOT buckets ms: %s' % dict(sorted(med.items(), key=lambda x: -x[1])))
        print('MEDIAN boot span %s ms  busy %s ms  ready %s ms' % (
            round(statistics.median([a['boot_span'] for a in outs]), 1),
            round(statistics.median([a['boot']['busy'] for a in outs]), 1),
            round(statistics.median([a['ready'] for a in outs]), 1)))


if __name__ == '__main__':
    main()
