import sys, time, json
sys.path.insert(0,'/tmp/mo')
from ex import Drv
HOOK = '''
window.__i = {seen:null, gone:null, events:[]};
(function(){
  function tick(){
    var el=document.getElementById("ng-intro"), now=performance.now();
    if (el && window.__i.seen===null){ window.__i.seen=now; }
    if (el && window.__i.gone===null){ var cs=getComputedStyle(el); if(!el.isConnected || cs.display==="none" || parseFloat(cs.opacity)<0.01){ window.__i.gone=now; window.__i.lastOpacity=cs.opacity; } }
    if (!el && window.__i.seen!==null && window.__i.gone===null){ window.__i.gone=now; window.__i.removed=true; }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  ["pointerdown","touchstart","wheel","keydown"].forEach(function(t){ window.addEventListener(t, function(){ window.__i.events.push([t, Math.round(performance.now())]); }, true); });
})();
'''
d=Drv('https://nursegulf.pages.dev', w=390, h=844, dpr=2, prof='/tmp/mo/prof-intro')
d.cmd('Network.setCacheDisabled', {'cacheDisabled': True})
d.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': HOOK})
d.cmd('Emulation.setCPUThrottlingRate', {'rate': 4})
d.cmd('Network.emulateNetworkConditions', {'offline': False, 'latency': 150, 'downloadThroughput': int(1.6*1024*1024/8), 'uploadThroughput': int(0.75*1024*1024/8)})
d.cmd('Page.navigate', {'url':'https://nursegulf.pages.dev/?cb=%d'%int(time.time()*1000)})
time.sleep(3)
print('before key:', d.ev('JSON.stringify(window.__i)'))
d.cmd('Input.dispatchKeyEvent', {'type':'keyDown','key':'a','code':'KeyA','windowsVirtualKeyCode':65})
d.cmd('Input.dispatchKeyEvent', {'type':'keyUp','key':'a','code':'KeyA','windowsVirtualKeyCode':65})
time.sleep(4)
print('after key :', d.ev('JSON.stringify(window.__i)'))
print('state     :', d.ev('JSON.stringify({intro: !!document.getElementById("ng-intro"), app: document.documentElement.hasAttribute("data-ng-app"), op: (function(){var e=document.getElementById("ng-intro"); return e?getComputedStyle(e).opacity:null})()})'))
d.close()
