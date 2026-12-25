import sys, time, json
sys.path.insert(0,'/tmp/mo')
from ex import Drv, say
BASE='https://nursegulf.pages.dev'
d=Drv(BASE, w=390, h=844, dpr=2, prof='/tmp/mo/prof-plan')
try:
    d.nav('/plan/?stage=student&path=snle&aim=licence', wait=9)
    time.sleep(2)
    t=d.text()
    say('chars', len(t), '| heading', 'Saudi Arabia · Still studying · The licence' in t,
        '| steps', d.ev("document.querySelectorAll('.plan-step').length"),
        '| errs', d.ev("JSON.stringify((window.__errs||[]).slice(0,3))"))
finally:
    d.close()
