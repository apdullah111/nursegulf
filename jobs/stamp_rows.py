import urllib.parse
import json,re,sys,time,urllib.request,datetime
from throttle import pace
from concurrent.futures import ThreadPoolExecutor
UA={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'}
codes=sys.argv[1].split(',')
idx=json.load(open('index.json')); sc=json.load(open('last_checked.json'))
today=datetime.date.today().isoformat()
def fetch(u):
    pace(u)
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=20)
        return r.status,r.read(400000).decode('utf-8','ignore')
    except urllib.error.HTTPError as e: return e.code,''
    except Exception as e: return type(e).__name__,''
host={}
ok=bad=0
def one(r):
    if sc.get(r['url']): return
    h=urllib.parse.urlsplit(r['url']).netloc if hasattr(urllib,'parse') else ''
    st,body=fetch(r['url'])
    words=[w for w in re.findall(r'[A-Za-z]{4,}',r['title'].lower())][:3]
    hit=sum(1 for w in words if w in body.lower())
    if st==200 and hit>=max(1,len(words)//2):
        sc[r['url']]={'date':today,'via':'page','note':f'page names the job ({hit}/{len(words)} title words)'}
    # no proof, no stamp: a row without a real reading stays unchecked rather than claiming one
    return
todo=[r for c in idx['countries'] if c['code'] in codes for r in c['jobs']]
with ThreadPoolExecutor(max_workers=8) as ex:
    list(ex.map(one,todo))
json.dump(sc,open('last_checked.json','w'))
print('stamped attempt for',len(todo),'rows')
raise SystemExit(0)
for c in idx['countries']:
    if c['code'] not in codes: continue
    for r in c['jobs']:
        if sc.get(r['url']): continue
        h=urllib.parse.urlsplit(r['url']).netloc if hasattr(urllib,'parse') else ''
        st,body=fetch(r['url'])
        words=[w for w in re.findall(r'[A-Za-z]{4,}',r['title'].lower())][:3]
        hit=sum(1 for w in words if w in body.lower())
        if st==200 and hit>=max(1,len(words)//2):
            sc[r['url']]={'date':today,'via':'page','note':f'page names the job ({hit}/{len(words)} title words)'}; ok+=1
        else:
            print('MISS',r['country'],st,hit,'/',len(words),r['title'][:50],r['url'][:80]); bad+=1
        time.sleep(0.5)
json.dump(sc,open('last_checked.json','w'))
print('stamped',ok,'missed',bad)
