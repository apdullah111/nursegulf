import sys, time
sys.path.insert(0,'/tmp/mo')
from ex import Drv
HOOK = '''
window.__i = {seen:null, gone:null, appAt:null, frames:0};
(function(){
  function tick(){
    var el=document.getElementById("ng-intro"), now=performance.now();
    window.__i.frames++;
    if (el && window.__i.seen===null) window.__i.seen=now;
    if (window.__i.appAt===null && document.documentElement.hasAttribute("data-ng-app")) window.__i.appAt=now;
    if (window.__i.seen!==null && window.__i.gone===null && !el) window.__i.gone=now;
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
'''
d=Drv('https://nursegulf.pages.dev', w=390, h=844, dpr=2, prof='/tmp/mo/prof-intro')
d.cmd('Network.setCacheDisabled', {'cacheDisabled': True})
d.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': HOOK})
d.cmd('Emulation.setCPUThrottlingRate', {'rate': 4})
d.cmd('Network.emulateNetworkConditions', {'offline': False, 'latency': 150, 'downloadThroughput': int(1.6*1024*1024/8), 'uploadThroughput': int(0.75*1024*1024/8)})
d.cmd('Page.navigate', {'url':'https://nursegulf.pages.dev/?cb=%d'%int(time.time()*1000)})
for i in range(1, 31):
    time.sleep(1)
    s = d.ev('JSON.stringify({i: window.__i, present: !!document.getElementById("ng-intro"), op: (function(){var e=document.getElementById("ng-intro"); return e?getComputedStyle(e).opacity:null})(), txt: (document.getElementById("ng-intro")||{innerText:""}).innerText.slice(0,40)})')
    print('%2ds %s' % (i, s))
    if '"present":false' in s: break
d.close()
