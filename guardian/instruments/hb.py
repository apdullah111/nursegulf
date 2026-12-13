import sys, json, time
sys.path.insert(0,'/tmp/mo')
from ex import Drv, say
BASE=sys.argv[1] if len(sys.argv)>1 else 'https://nursegulf.pages.dev'
ROUTES=['/','/interview/','/cv/','/jobs/','/events/']
d=Drv(BASE, w=390, h=844, dpr=2, prof='/tmp/mo/prof-hb')
try:
    d.nav('/', wait=6)
    if 'TAP ANYWHERE' in d.text():
        d.tap_center(1.2); time.sleep(0.8); d.nav('/', wait=5)
    entry=d.ev("(function(){const s=[...document.scripts].map(x=>x.src).filter(Boolean).find(x=>/index-/.test(x));return (s||'').split('/').pop()})()")
    say('ENTRY', entry, 'at', time.strftime('%H:%M'))
    for r in ROUTES:
        d.events.clear()
        d.nav(r, wait=6)
        if 'TAP ANYWHERE' in d.text():
            d.tap_center(1.2); time.sleep(0.8); d.nav(r, wait=5)
        time.sleep(1)
        errs=d.ev("JSON.stringify((window.__errs||[]).slice(0,5))")
        chars=d.ev('document.body.innerText.length')
        fails=[e for e in d.events if e.get('k')=='fail']
        bad=[e for e in d.events if e.get('k')=='res' and (e.get('status') or 0)>=400]
        say('%-14s chars %-6s netfail %-3d http4xx5xx %-3d errs %s' % (r, chars, len(fails), len(bad), errs))
finally:
    d.close()
