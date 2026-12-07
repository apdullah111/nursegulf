import json, os, re, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'}
SALF = '/downloads/nursegulf/salaries.json'
BUDGET = float(os.environ.get('BUDGET', '85'))
start = time.time()

def get(u):
    return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=25).read().decode('utf-8', 'replace')

def money(t):
    cur = {'£': 'GBP', '$': 'USD', '€': 'EUR'}
    def num(x):
        try: return float(x.replace(',', ''))
        except: return None
    m = re.search(r'([£$€])\s?([0-9][0-9,.]{3,})\s*(?:to|-|–)\s*[£$€]?\s?([0-9][0-9,.]{3,})', t)
    if m:
        a, b = num(m.group(2)), num(m.group(3))
        if a and b: return a, b, cur.get(m.group(1), 'GBP')
    m1 = re.search(r'([£$€])\s?([0-9][0-9,.]{3,})', t)
    if m1:
        a = num(m1.group(2))
        if a: return a, a, cur.get(m1.group(1), 'GBP')
    return None

def period_of(t):
    tl = t.lower()
    for p, keys in [('hour', ('per hour', 'an hour', 'hourly')), ('month', ('per month', 'a month', 'monthly')), ('year', ('per annum', 'a year', 'annually', 'per year'))]:
        for k in keys:
            if k in tl: return p
    return None

def fetch(item):
    url, title = item
    try:
        p = get(url)
    except Exception:
        return None
    m = re.search(r'([£][0-9][0-9,.]{4,}\s*(?:to|-|–)\s*[£]?[0-9][0-9,.]{4,}[^<]{0,40})', p)
    if not m: return None
    got = money(m.group(1))
    if not got: return None
    per = period_of(m.group(1)) or 'year'
    return {'min': got[0], 'max': got[1], 'currency': got[2], 'period': per, 'estimated': False}

sal = {}
if os.path.exists(SALF):
    sal = json.load(open(SALF))

todo = []
for src in ('nhs',):
    f = '/downloads/nursegulf/cache/%s.json' % src
    if not os.path.exists(f): continue
    for r in json.load(open(f)):
        if r['url'] not in sal: todo.append((r['url'], r.get('title', '')))
print('todo', len(todo), flush=True)
done = 0
with ThreadPoolExecutor(max_workers=10) as ex:
    for item, res in zip(todo, ex.map(fetch, todo)):
        if time.time() - start > BUDGET: break
        if res:
            sal[item[0]] = res; done += 1
json.dump(sal, open(SALF, 'w'))
print('salaries stored', len(sal), 'new', done, flush=True)
