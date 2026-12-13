import sys, time, json, re
sys.path.insert(0,'/tmp/mo')
from ex import Drv, say
BASE='https://nursegulf.pages.dev'
ORDER=['United States','Canada','United Kingdom','Germany','Australia','Ireland','Saudi Arabia','United Arab Emirates','Qatar','Oman','Egypt']
d=Drv(BASE, w=390, h=844, dpr=2, prof='/tmp/mo/prof-acad')
try:
    d.nav('/jobs/', wait=7)
    if 'TAP ANYWHERE' in d.text():
        d.tap_center(1.2); time.sleep(1.0); d.nav('/jobs/', wait=6)
    time.sleep(1.5)
    r=d.rect("[...document.querySelectorAll('button,a,[role=tab]')].find(e=>/^\\s*academic\\s*$/i.test((e.textContent||'').trim()))")
    if r:
        d.tap(r['x'], r['y'], wait=2.0); time.sleep(1.2)
    say('tab tapped:', bool(r))
    t=d.text()
    m=re.search(r'(\d+)\s+open posts? from\s+(\d+)\s+employers?', t)
    say('header line:', m.group(0) if m else 'NOT FOUND')
    leaves=json.loads(d.ev("""JSON.stringify([...document.querySelectorAll('*')].filter(e=>e.children.length===0).map(e=>{const cs=getComputedStyle(e);return [(e.textContent||'').trim(),cs.fontSize,cs.fontWeight,e.className.toString().slice(0,30)]}).filter(a=>%s.includes(a[0])))""" % json.dumps(ORDER)))
    say('country-name leaves:', len(leaves))
    from collections import Counter
    sizes=Counter(a[1] for a in leaves)
    say('font sizes:', dict(sizes))
    heads=[a for a in leaves if float(a[1].replace('px',''))>=14]
    cards=Counter(a[0] for a in leaves if float(a[1].replace('px',''))<14)
    say('STRUCTURE: country headings in screen order:', [a[0] for a in heads] if heads else 'NONE (flat list, not an empty section)')
    if heads:
        say('STRUCTURE: countries missing from the heading order:', [c for c in ORDER if c not in [a[0] for a in heads]])
    say('CONTENT: card lines per country:', dict(cards))
    say('CONTENT: cards %d across %d countries, employers in header line above' % (sum(cards.values()), len(cards)))
    say('open-pool cards on tab:', d.ev("document.querySelectorAll('.pool-card, [class*=pool]').length"))
    say('SHOT', d.shot('/downloads/acad-group.png'))
finally:
    d.close()
