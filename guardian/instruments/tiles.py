import sys, time, json
sys.path.insert(0,'/tmp/mo')
from ex import Drv, say
BASE='https://nursegulf.pages.dev'
d=Drv(BASE, w=390, h=844, dpr=2, prof='/tmp/mo/prof-tiles')
try:
    d.nav('/interview/', wait=7)
    if 'TAP ANYWHERE' in d.text():
        d.tap_center(1.2); time.sleep(0.8); d.nav('/interview/', wait=6)
    time.sleep(1.5)
    entry=d.ev("(function(){const s=[...document.scripts].map(x=>x.src).filter(Boolean).find(x=>/index-/.test(x));return (s||'').split('/').pop()})()")
    say('entry:', entry)
    cls=json.loads(d.ev("""JSON.stringify((function(){const m={};document.querySelectorAll('[class]').forEach(e=>{const c=e.className;if(typeof c!=='string')return;c.split(/\\s+/).forEach(k=>{if(k)m[k]=(m[k]||0)+1})});return Object.entries(m).sort((a,b)=>b[1]-a[1]).slice(0,26)})())"""))
    say('classes:', json.dumps(cls))
    imgs=d.ev("""JSON.stringify([...document.images].reduce((a,i)=>{a.total++;if(i.complete&&i.naturalWidth>0)a.loaded++;else a.broken++;return a},{total:0,loaded:0,broken:0}))""")
    say('imgs:', imgs)
    say('chars:', d.ev('document.body.innerText.length'))
    say('SHOT', d.shot('/downloads/tiles-390.png'))
finally:
    d.close()
