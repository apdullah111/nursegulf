#!/usr/bin/env python3
"""Read-only check of the /scholarships/ degree-level filters on both hosts.

For each level control it clicks the button, waits, and reports how many .sch-card rows are on
screen, the control's own count text, whether the page says anything about reloading, and any
console error or unhandled rejection collected since navigation. Then it looks for a pagination
control and, if there is one, whether clicking it changes the rows.

Read only: it clicks filters and pages, never submits anything.

Usage: python3 scholcheck.py [level ...]
"""
import sys, time, json
sys.path.insert(0, '/tmp/mo')
from ex import Drv

HOSTS = {'pages.dev': 'https://nursegulf.pages.dev',
         'github.io': 'https://apdullah111.github.io/nursegulf'}
HOOK = r"""
window.__errs = [];
window.addEventListener('error', function(e){ window.__errs.push('error: ' + (e.message || '') ); });
window.addEventListener('unhandledrejection', function(e){ window.__errs.push('rejection: ' + String(e.reason)); });
(function(){ var ce = console.error; console.error = function(){ try{ window.__errs.push('console.error: ' + [].join.call(arguments,' ')); }catch(x){}; return ce.apply(console, arguments); }; })();
"""

STATE = r"""
(function(){
  var cards = document.querySelectorAll('.sch-card');
  var btns = [];
  document.querySelectorAll('button').forEach(function(b){
    var t = (b.innerText||'').trim().replace(/\s+/g,' ');
    if (/^(All levels|Bachelor|Master|PhD|Doctor|All funding|Funded)/i.test(t)) btns.push(t);
  });
  var body = document.body.innerText;
  return JSON.stringify({
    cards: cards.length,
    controls: btns,
    says_reload: /reload|refresh the page|something went wrong/i.test(body),
    errs: (window.__errs||[]).slice(0,5),
    pager: (function(){
      var o=[]; document.querySelectorAll('button,a').forEach(function(b){
        var t=(b.innerText||'').trim(); if(/^(next|previous|prev|›|»|\d+)$/i.test(t)) o.push(t); });
      return o.slice(0,8);
    })(),
    first_row: cards.length ? (cards[0].innerText||'').replace(/\s+/g,' ').slice(0,150) : ''
  });
})()
"""

def run(label, levels):
    host = HOSTS[label]
    d = Drv(host, w=390, h=844, dpr=2, prof='/tmp/mo/prof-schol-' + label.replace('.', ''))
    out = []
    try:
        d.cmd('Network.setCacheDisabled', {'cacheDisabled': True})
        d.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': HOOK})
        d.cmd('Page.navigate', {'url': host + '/scholarships/?cb=%d' % int(time.time() * 1000)})
        time.sleep(11)
        st = json.loads(d.ev(STATE))
        print('%s initial: cards %d | controls %s | says reload %s | errs %s'
              % (label, st['cards'], st['controls'], st['says_reload'], st['errs']))
        for lv in levels:
            ok = d.ev("""(function(){var hit=null;document.querySelectorAll('button').forEach(function(b){
                var t=(b.innerText||'').trim();if(!hit&&t.indexOf(%s)===0){hit=b}});
                if(!hit)return 'not found';hit.scrollIntoView({block:'center'});hit.click();return 'clicked'})()""" % json.dumps(lv))
            time.sleep(2.0)
            st = json.loads(d.ev(STATE))
            print('  %-12s %-9s cards %-3d | reload-word %-5s | errs %s | first row: %s'
                  % (lv, ok, st['cards'], st['says_reload'], st['errs'], st['first_row'][:90]))
            out.append((lv, st['cards'], st['errs'], st['pager']))
        # pagination: only meaningful if a pager exists
        st = json.loads(d.ev(STATE))
        if st['pager']:
            before = st['cards']
            d.ev("""(function(){var hit=null;document.querySelectorAll('button,a').forEach(function(b){
                var t=(b.innerText||'').trim();if(!hit&&/^(next|›|»)$/i.test(t))hit=b});if(hit)hit.click()})()""")
            time.sleep(2.0)
            after = json.loads(d.ev(STATE))
            print('  pager present %s: cards %d -> %d, errs %s' % (st['pager'], before, after['cards'], after['errs']))
        else:
            print('  pager: none on screen')
    finally:
        d.close()
    return out

if __name__ == '__main__':
    levels = sys.argv[1:] or ["Bachelor", "Master", "PhD"]
    for label in HOSTS:
        run(label, levels)
