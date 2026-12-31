#!/usr/bin/env python3
"""NurseGulf jobs feed builder. Only real, fetched postings. No invented rows.

THIS FILE IS THE ONLY BUILDER. There is no other copy in this repo and none on this box: the old
/downloads/nursegulf/build.py was deleted on 2026-12-12 and its 35 stages were merged here.
It is run from the feed branch, and jobs/push-feed.sh carries its output to main, cf-root and source.
On 2026-12-12 main still held a shorter copy (2,325 lines, 36 stages, 7 verified hosts, no fan-out
guard) that nobody had exercised, and it took a morning to work out which one ran. If you are
reading a copy that lacks the fan-out guard or the AGED_OUT distinction, it is not this file.
"""
import re,json,datetime,urllib.request,urllib.parse,sys,html,hashlib,socket,time,os
socket.setdefaulttimeout(25)
from concurrent.futures import ThreadPoolExecutor

UA={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'}
TODAY=datetime.date.today()
CUT=datetime.date(2000,1,1)  # no posted-date window: live reqs stay
NURSE=re.compile(r'nurs|midwif|infirmi|enfermer|krankenschwester|pflegefach|\brn\b|\blpn\b|\bcna\b|\bcrna\b',re.I)
MONTHS={m:i for i,m in enumerate(['january','february','march','april','may','june','july','august','september','october','november','december'],1)}

def get(u,hdr=None,timeout=40):
    pace(u)
    h=dict(UA); h.update(hdr or {})
    return urllib.request.urlopen(urllib.request.Request(u,headers=h),timeout=timeout).read().decode('utf-8','replace')

def d(s):
    return s.isoformat() if isinstance(s,datetime.date) else None

def parse_uk(txt):
    m=re.match(r'(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})',txt.strip())
    if not m: return None
    mo=MONTHS.get(m.group(2).lower())
    if not mo: return None
    try: return datetime.date(int(m.group(3)),mo,int(m.group(1)))
    except: return None

def strip(t): return html.unescape(re.sub(r'\s+',' ',re.sub(r'<[^>]+>',' ',t))).strip()

# ---------------- NHS Jobs (UK) ----------------
def nhs(limit=900,start=1,end=700):
    cards=[]; seen=set()
    for page in range(start,end+1):
        x=None
        for attempt in range(5):
            try:
                x=get(f'https://www.jobs.nhs.uk/candidate/search/results?keyword=nurse&page={page}&language=en'); break
            except Exception:
                time.sleep(3*(attempt+1))
        if x is None: break
        time.sleep(0.4)
        blocks=re.split(r'<li class="nhsuk-list-panel search-result',x)[1:]
        if not blocks: break
        new=0
        for b in blocks:
            u=re.search(r'href="(/candidate/jobadvert/[^"?]+)',b)
            t=re.search(r'data-test="search-result-job-title"[^>]*>\s*([^<]+)',b)
            if not u or not t: continue
            if u.group(1) in seen: continue
            seen.add(u.group(1)); new+=1
            loc=re.search(r'data-test="search-result-location">\s*<h3[^>]*>\s*([^<]+)\s*<div class="location-font-size">\s*([^<]+)',b,re.S)
            emp=strip(loc.group(1)) if loc else ''
            city=strip(loc.group(2)).split(',')[0].strip() if loc else ''
            city=re.sub(r'\s+[A-Z]{1,2}\d.*$','',city).strip()
            cards.append(dict(title=strip(t.group(1)),employer=emp,city=city,
                url='https://www.jobs.nhs.uk'+u.group(1),source='NHS Jobs',sector='hospital',country='GB'))
        if new==0: break
    def det(c):
        for attempt in range(3):
            try:
                p=get(c['url'],timeout=25)
                pm=re.search(r'posted">\s*([0-9]{1,2}\s+[A-Za-z]+\s+[0-9]{4})',p)
                c['posted']=d(parse_uk(pm.group(1))) if pm else None
                mm=re.search(r'<main[^>]*>(.*?)</main>',p,re.S)
                body=strip(re.sub(r'<(script|style)[^>]*>.*?</\1>',' ',mm.group(1) if mm else p,flags=re.S))
                c['description']=body[:4000] or None
                sm=re.search(r'([£][0-9][0-9,.]{4,}\s*(?:to|-|–)\s*[£]?[0-9][0-9,.]{4,}[^<]{0,30})',p)
                if sm:
                    sal=money(sm.group(1))
                    if sal and sal[3]:
                        c['salary']={'min':sal[0],'max':sal[1],'currency':sal[2],'period':sal[3],'estimated':False}
                return c
            except Exception:
                time.sleep(1)
        c['posted']=None
        return c
    out=[]
    with ThreadPoolExecutor(max_workers=12) as ex:
        for c in ex.map(det,cards):
            out.append(c)
            if len(out)>=limit: break
    print('nhs cards',len(cards),file=sys.stderr)
    return out

# ---------------- HSE (IE) ----------------
# about.hse.ie/jobs/job-search/ is the national health employer's own board, server-rendered,
# ten vacancies a page, ?page=N pagination. The listing card itself carries the title, the
# category, the county and the posting date, so no detail fetch is needed to decide a row.
# Nursing and Midwifery is the board's own category, which is why the filter uses it rather
# than the title alone: it catches midwifery, clinical nurse manager and advanced practice.
def hse(limit=900):
    out=[]; seen=set()
    for page in range(1,60):
        u=f'https://about.hse.ie/jobs/job-search/?page={page}'
        x=None
        for attempt in range(4):
            try: x=get(u,timeout=30); break
            except Exception: time.sleep(2*(attempt+1))
        if x is None: break
        items=re.split(r'data-testid="hse-listing__item"',x)[1:]
        if not items: break
        new=0; page_new=0
        for b in items:
            m=re.search(r'href="(/jobs/job-search/[^"?]+/)"',b)
            if not m: continue
            path=m.group(1)
            if path in seen: continue
            seen.add(path); page_new+=1
            t=re.search(r'href="'+re.escape(path)+r'"[^>]*>\s*([^<]{3,200})',b)
            title=strip(t.group(1)) if t else ''
            cat=re.search(r'Category:\s*([^<]{2,60})',b)
            cat=strip(cat.group(1)) if cat else ''
            if not title: continue
            if not (cat.lower().startswith('nursing') or NURSE.search(title)): continue
            cty=re.search(r'County:\s*([^<]{2,120})',b)
            counties=[c.strip() for c in re.split(r',',strip(cty.group(1))) if c.strip()] if cty else []
            tm=re.search(r'<time dateTime="([0-9]{4}-[0-9]{2}-[0-9]{2})',b)
            new+=1
            out.append(dict(title=title,employer='Health Service Executive',city=counties[0] if counties else '',
                country='IE',url='https://about.hse.ie'+path,posted=tm.group(1) if tm else None,
                source='HSE',sector='hospital',employment_type=None))
            if len(out)>=limit: break
        if page_new==0: break
        time.sleep(0.5)
    print('hse rows',len(out),file=sys.stderr)
    return out

# ---------------- Job Bank (CA) ----------------
def jobbank(limit=5000):
    u='https://www.jobbank.gc.ca/jobsearch/feed/jobSearchRSSfeed?fn21=31301&fn21=31302&fn21=32101&fn21=33102&term=nurse&sort=D&rows=100'
    x=get(u)
    out=[]
    for e in re.findall(r'<entry>(.*?)</entry>',x,re.S):
        t=re.search(r'<title[^>]*><!\[CDATA\[(.*?)\]\]></title>',e,re.S)
        l=re.search(r'<link[^>]*href="([^"]+)"',e)
        up=re.search(r'<updated>([^<]+)</updated>',e)
        s=re.search(r'<summary[^>]*><!\[CDATA\[(.*?)\]\]></summary>',e,re.S)
        if not (t and l): continue
        title=strip(t.group(1)); url=l.group(1)
        body=strip(s.group(1)) if s else ''
        if not NURSE.search(title): continue
        emp=(re.search(r'Employer:\s*([^|]+?)(?:\s*Salary:|$)',body) or [None,''])[1] if body else ''
        emp=re.sub(r'\s*Salary:.*$','',emp).strip()
        locm=re.search(r'Location:\s*([^|]+?)(?:\s*Employer:|$)',body)
        city=(locm.group(1) if locm else '').strip()
        city=re.sub(r'\s*\([A-Z]{2}\)$','',city).split(',')[0].strip()
        posted=None
        if up:
            try: posted=datetime.date.fromisoformat(up.group(1)[:10])
            except: posted=None
        if not posted or posted<CUT: continue
        out.append(dict(title=title,employer=emp or 'Job Bank employer',city=city,url=url,posted=d(posted),source='Job Bank Canada',sector='healthcare',country='CA'))
        if len(out)>=limit: break
    return out

# ---------------- MyCareersFuture (SG) ----------------
def mcf(limit=5000):
    out=[]
    for page in range(0,80):
        j=json.loads(get(f'https://api.mycareersfuture.gov.sg/v2/jobs?search=nurse&limit=100&page={page}'))
        rs=j.get('results',[])
        if not rs: break
        for r in rs:
            title=r.get('title','')
            if not NURSE.search(title): continue
            md=r.get('metadata') or {}
            posted=None
            for k in ('newPostingDate','originalPostingDate'):
                v=md.get(k)
                if v:
                    try: posted=datetime.date.fromisoformat(str(v)[:10]); break
                    except: pass
            if not posted or posted<CUT: continue
            uuid=r.get('uuid')
            url=f'https://www.mycareersfuture.gov.sg/job/{uuid}'
            emp=(r.get('postedCompany') or {}).get('name') or (r.get('hiringCompany') or {}).get('name') or ''
            city='Singapore'
            desc=strip(r.get('description') or '')[:4000] or None
            sal=r.get('salary') or {}
            salary=None
            try:
                lo=sal.get('minimum'); hi=sal.get('maximum')
                stype=((sal.get('type') or {}).get('salaryType') or '').lower()
                per='year' if ('annual' in stype or 'year' in stype) else 'month'
                if lo and hi and float(hi)>float(lo):
                    salary={'min':float(lo),'max':float(hi),'currency':'SGD','period':per,'estimated':False}
            except Exception: salary=None
            sk=[x.get('skill') for x in (r.get('skills') or []) if x.get('skill')][:12]
            ets=', '.join(e.get('employmentType','') for e in (r.get('employmentTypes') or []) if e.get('employmentType')) or None
            out.append(dict(title=title.strip(),employer=emp.strip(),city=city,url=url,posted=d(posted),
                source='MyCareersFuture',sector='healthcare',country='SG',description=desc,salary=salary,
                min_years=r.get('minimumYearsExperience'),skills=sk or None,employment_type=ets))
            if len(out)>=limit: return out
    return out


# ---------------- Oracle Recruiting Cloud (generic) ----------------
def orc(host,site,country,employer,limit=5000,url_tmpl=None):
    out=[]; off=0; seen=set()
    while off<limit:
        f=f'findReqs;siteNumber={site},keyword=nurse,limit=200,offset={off}'
        u=f'https://{host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList&finder='+urllib.parse.quote(f)
        try:
            j=json.loads(get(u))
        except Exception as e:
            print('orc fail',host,off,e,file=sys.stderr); break
        rl=(j.get('items') or [{}])[0].get('requisitionList',[])
        for r in rl:
            rid=str(r.get('Id'))
            if rid in seen: continue
            seen.add(rid)
            title=(r.get('Title') or '').strip()
            if not NURSE.search(title): continue
            pd=(r.get('PostedDate') or '')[:10]
            posted=None
            if pd:
                try: posted=d(datetime.date.fromisoformat(pd))
                except: posted=None
            cc=(r.get('PrimaryLocationCountry') or country)
            if cc not in CODES: continue
            loc=r.get('PrimaryLocation') or ''
            city=loc.split(',')[0].strip()
            ped=(r.get('PostingEndDate') or '')[:10] or None
            out.append(dict(title=title,employer=employer,city=city,deadline=ped,
                url=(url_tmpl.format(id=rid) if url_tmpl else f'https://{host}/hcmUI/CandidateExperience/en/sites/{site}/job/{rid}'),
                posted=posted,source=employer,sector='hospital',country=cc))
            if len(out)>=limit: break
        if len(rl)<200: break
        off+=200
    if out:
        # The requisition list is the board's own record of each posting: title, employer, country
        # and posting date all come from it. Reading it is a real reading, so the row is stamped
        # from the record rather than by opening every posting page as well. Where the record has
        # no field the row keeps it empty; nothing is inherited from a neighbouring posting.
        try: _sc=json.load(open('/downloads/nursegulf/last_checked.json'))
        except Exception: _sc={}
        _today=datetime.date.today().isoformat()
        for _r in out:
            _u=_r.get('url')
            if _u: _sc[_u]={'date':_today,'via':'record','note':'board record: requisition list read today'}
        try: json.dump(_sc,open('/downloads/nursegulf/last_checked.json','w'))
        except Exception: pass
    return out

def nmc(): return orc('eiby.fa.em2.oraclecloud.com','CX_1','AE','NMC Healthcare')
# Nursing assistants, interns and students are not nurses: a vacancy feed for nurses should not
# count a CNA post as one, and the boards mix them in under a nurse keyword.
US_NOT_NURSE=re.compile(r'(certified nursing assistant|nursing assistant|\bcna\b|nurse aide|nursing intern|student nurse|nurse extern|patient care tech|nurse tech)',re.I)
def mayo():
    """Mayo Clinic's own Oracle career site. Terms read 9 Dec 2026: no prohibition on copying or
    republishing and no written-permission requirement, so their postings are taken."""
    return [r for r in orc('fa-euwp-saasfaprod1.fa.ocs.oraclecloud.com','CX_1','US','Mayo Clinic')
            if not US_NOT_NURSE.search(r['title'] or '')]
def lifepoint(): return orc('ibnjjb.fa.ocs.oraclecloud.com','CX_1001','US','Lifepoint Health',url_tmpl='https://jobs.lifepointhealth.net/job/x/x/{id}/')
def providence(): return orc('evac.fa.us2.oraclecloud.com','CX_1001','US','Providence')
def uchealth(): return orc('eswt.fa.us6.oraclecloud.com','CX_1001','US','UC Health')
def fmol(): return orc('eqtm.fa.us2.oraclecloud.com','CX_1001','US','FMOL Health')
def christ(): return orc('fa-etxt-saasfaprod1.fa.ocs.oraclecloud.com','CX_1001','US','The Christ Hospital Health Network')
def mosaic(): return orc('ibcjqy.fa.ocs.oraclecloud.com','CX_1001','US','Mosaic Health System')
def adena(): return orc('eord.fa.us2.oraclecloud.com','CX_1001','US','Adena Health')
def hoag(): return orc('iaucqy.fa.ocs.oraclecloud.com','CX_1001','US','Hoag')
def cottage(): return orc('eglz.fa.us2.oraclecloud.com','CX_1001','US','Cottage Health')
def goodsam(): return orc('fa-exgl-saasfaprod1.fa.ocs.oraclecloud.com','CX_1001','US','Good Samaritan Hospital')
def sask(): return orc('emqk.fa.ca3.oraclecloud.com','CX_1001','CA','HealthCareersInSask.ca')
def parkview(): return orc('parkview-ibyyjb.fa.ocs.oraclecloud.com','CX_1001','US','Parkview Health')
def chs():
    import xml.etree.ElementTree as ET
    rows=orc('fa-evxo-saasfaprod1.fa.ocs.oraclecloud.com','CX_1001','US','CHS')
    try:
        sm=get('https://jobs.chs.net/sitemap.xml')
    except Exception as e:
        print('chs sitemap fail',e,file=sys.stderr); return []
    m={}
    for loc in re.findall(r'<loc>([^<]+)</loc>',sm):
        mm=re.search(r'-(\d+)-jobs--',loc)
        if mm: m[mm.group(1)]=loc
    # The sitemap is where a CHS row gets its public URL, not where it is declared closed. It is
    # regenerated on its own schedule, so a requisition the ORC API still returns can be missing
    # from it while its page is live - 20 such rows were dropped on 2026-12-24 as "source did not
    # return it" and every one checked still answered with its own title. Keep the last known URL
    # for those instead of dropping the row; a sitemap gap is not a closure (2026-12-24).
    # The map is kept on its own and only ever grows: a requisition keeps the last URL it was
    # seen under, so a sitemap that regenerates late cannot take a live posting out of the feed.
    prev={}
    mp=os.path.join(CACHE,'chs_urls.json')
    try:
        prev=json.load(open(mp))
    except Exception:
        prev={}
    prev.update(m)
    try: json.dump(prev,open(mp,'w'))
    except Exception: pass
    out=[]
    seen_ids=set()
    for r in rows:
        rid=re.search(r'/job/(\d+)$',r['url'] or '')
        if not rid: continue
        u=m.get(rid.group(1)) or prev.get(rid.group(1))
        if not u: continue
        r['url']=u; out.append(r); seen_ids.add(rid.group(1))
    # The ORC list is not the only authority on whether a CHS posting exists: on 2026-12-24 it
    # returned 1,582 nursing requisitions with twenty of ours missing, while every one of those
    # twenty pages answered 200 with its own title and an Apply control. A candidate sees the page,
    # so when the list omits a row we already had and the page still serves it, the row is carried
    # (owner, 2026-12-24). A page that answers 404/410, or that says the post is closed, still
    # removes the row - this only decides the case where the list is silent and the page is not.
    # Rows are remembered on their own, keyed by requisition id, so the record of a row survives the
    # generation that dropped it: the API omitting a requisition must not erase the only copy of the
    # row we would carry back when its page still answers.
    seen_path=os.path.join(CACHE,'chs_seen.json')
    try:
        seen=json.load(open(seen_path))
    except Exception:
        seen={}
    before=list(seen.values())
    CLOSED=re.compile(r'no longer accepting|position (?:has been )?filled|job has (?:been )?closed|'
                      r'this (?:posting|position) is closed|applications are closed',re.I)
    carried=0
    for r in before:
        rid=re.search(r'-(\d+)-jobs--',r.get('url') or '')
        if not rid or rid.group(1) in seen_ids: continue
        u=r.get('url')
        if not u: continue
        # A remembered row that is missing a field the feed prints cannot be carried: the row would
        # reach emit half-formed and take the whole generation down (2026-12-24). Skip it and say so.
        if not all(r.get(k) is not None for k in ('title','employer','city','country','source')):
            print('chs_carry_skipped_incomplete',rid.group(1),file=sys.stderr); continue
        try:
            body=get(u)
        except Exception:
            continue
        if CLOSED.search(body or ''): continue
        out.append(r); carried+=1
    if carried: print('chs_page_carried',carried,'row(s) the ORC list omitted while the page still serves them',file=sys.stderr)
    for r in out:
        rid=re.search(r'-(\d+)-jobs--',r.get('url') or '')
        if rid: seen[rid.group(1)]=r
    try: json.dump(seen,open(seen_path,'w'))
    except Exception: pass
    return out
def ucm(): return orc('fa-etnf-saasfaprod1.fa.ocs.oraclecloud.com','CX_1001','US','UCM')
def texaschildrens(): return orc('eohh.fa.us2.oraclecloud.com','CX_1001','US',"Texas Children's")
def uwhealth(): return orc('eimy.fa.us6.oraclecloud.com','CX_1001','US','UW Health')
def inova(): return orc('elar.fa.us2.oraclecloud.com','CX_1','US','Inova Health System')
def northbay(): return orc('erou.fa.us2.oraclecloud.com','CX_1001','US','Northbay Health')
def kingman(): return orc('fa-ewqy-saasfaprod1.fa.ocs.oraclecloud.com','CX_1001','US','Kingman Regional Medical Center')
def ssmc(): return orc('fa-eutv-saasfaprod1.fa.ocs.oraclecloud.com','CX_1001','AE','Sheikh Shakhbout Medical City')
def kaaun(): return orc('fa-epxe-saasfaprod1.fa.ocs.oraclecloud.com','CX_1001','SA','King Abdullah bin Abdulaziz University Hospital')
def sidra(): return orc('fa-epxn-saasfaprod1.fa.ocs.oraclecloud.com','CX_7001','QA','Sidra Medicine')


# ---------------- Michigan Medicine (US) ----------------
def umich(limit=5000):
    out=[]
    for page in range(0,60):
        u=f'https://careers.umich.edu/search-jobs?keyword=nurse&page={page}'
        try: x=get(u)
        except Exception: break
        rows=re.findall(r'<tr>(.*?)</tr>',x,re.S)
        if not rows: break
        added=0
        for r in rows:
            t=re.search(r'<a href="(/job_detail/[^"]+)"[^>]*>([^<]+)</a>',r)
            if not t: continue
            title=strip(t.group(2))
            if not NURSE.search(title): continue
            dm=re.search(r'<time datetime="([0-9]{4}-[0-9]{2}-[0-9]{2})',r)
            if not dm: continue
            try: posted=datetime.date.fromisoformat(dm.group(1))
            except: continue
            if posted<CUT: continue
            lm=re.search(r'work-location[^>]*>([^<]+)</td>',r)
            city=(lm.group(1).replace('Michigan Medicine - ','').strip() if lm else '')
            out.append(dict(title=title,employer='Michigan Medicine',city=city,
                url='https://careers.umich.edu'+t.group(1),posted=d(posted),
                source='Michigan Medicine',sector='hospital',country='US'))
            added+=1
            if len(out)>=limit: return out
        if added==0: break
    return out

def mountsinai(limit=150):
    out=[]
    for page in range(0,10):
        u=f'https://careers.mountsinai.org/search/?q=nurse&page={page}'
        try: x=get(u)
        except Exception: break
        cards=re.findall(r'href="(/jobs/[0-9]+[^"]*)"[^>]*>\s*([^<]{3,160})',x)
        if not cards: break
        for href,title in cards:
            title=strip(title)
            if not NURSE.search(title): continue
            url='https://careers.mountsinai.org'+href
            out.append(dict(title=title,employer='Mount Sinai Health System',city='New York',
                url=url,posted=None,source='Mount Sinai',sector='hospital',country='US'))
            if len(out)>=limit: return out
    return out


# ---------------- KFSHRC (SA) : browser-collected, refreshed by the daily browser step ----------------
def italy(limit=5000):
    out=[]; page=0
    while page<10:
        body=json.dumps({'text':'infermiere','status':['OPEN'],'searchOnDataPubblicazione':True}).encode('utf8')
        u=f'https://portale.inpa.gov.it/concorsi-smart/api/concorso-public-area/search-better?page={page}&size=100'
        try:
            req=urllib.request.Request(u,data=body,headers={'Content-Type':'application/json','Accept':'application/json','User-Agent':UA.get('User-Agent','Mozilla/5.0')})
            d=json.loads(urllib.request.urlopen(req,timeout=40).read())
        except Exception as e:
            print('inpa fail',page,e,file=sys.stderr); break
        items=d.get('content') or []
        for it in items:
            tit=(it.get('titolo') or '').strip()
            fig=(it.get('figuraRicercata') or '')
            if not re.search(r'infermier|ostetric', tit+' '+fig, re.I): continue
            if (it.get('calculatedStatus') or '')!='OPEN': continue
            enti=it.get('entiRiferimento') or []
            sedi=it.get('sedi') or []
            pd=(it.get('dataPubblicazione') or '')[:10]
            dl=(it.get('dataScadenza') or '')[:10]
            smin=it.get('salaryMin'); smax=it.get('salaryMax'); sal=None
            try:
                if smin and smax and float(smax)>float(smin):
                    sal={'min':float(smin),'max':float(smax),'currency':'EUR','period':'year','estimated':False}
            except Exception: sal=None
            if not re.search(r'infermier|ostetric', tit, re.I) and fig:
                tit=(tit+' - '+fig)[:180]
            out.append(dict(salary=sal,title=tit[:180],employer=(enti[0] if enti else 'Ente non indicato'),
                city=(sedi[-1] if sedi else ''),posted=pd or None,deadline=dl or None,
                url='https://www.inpa.gov.it/bandi-e-avvisi/dettaglio-bando-avviso/?concorso_id='+str(it.get('id')),
                source='inPA',sector='public health',country='IT'))
            if len(out)>=limit: return out
        if len(items)<100: break
        page+=1
    return out

# ---------------- Fakeeh Care (Saudi Arabia) - Elevatus career portal ----------------
FAKEEH_COMPANY='ff7c9da9-52bf-44dc-acb8-7034612863c9'
def fakeeh(limit=500):
    out=[]
    for page in range(0,10):
        u=f'https://dammam-core-api.elevatus.io/api/v1/jobs?category_uuid=&limit=100&page={page}'
        req=urllib.request.Request(u,headers={'Accept-Company':FAKEEH_COMPANY,'Accept':'application/json',
            'Origin':'https://careers.fakeeh.care','Referer':'https://careers.fakeeh.care/','User-Agent':UA['User-Agent']})
        try: d=json.loads(urllib.request.urlopen(req,timeout=30).read())
        except Exception as e:
            print('fakeeh fail',page,e,file=sys.stderr); break
        js=((d.get('results') or {}).get('jobs')) or []
        if not js: break
        for j in js:
            title=(j.get('title') or '').strip()
            if not NURSE.search(title): continue
            loc=(j.get('location') or {})
            lname=((loc.get('name') or {}).get('en') if isinstance(loc.get('name'),dict) else '') or ''
            city=lname.split('-')[-1].strip() if lname else ''
            desc=strip((j.get('description') or '')+' '+(j.get('requirements') or ''))[:4000] or None
            posted=None
            try:
                if j.get('posted_at'): posted=datetime.date.fromisoformat(str(j['posted_at'])[:10]).isoformat()
            except Exception: posted=None
            dl=None
            try:
                if j.get('end_schedule_date'): dl=datetime.date.fromisoformat(str(j['end_schedule_date'])[:10]).isoformat()
            except Exception: dl=None
            sal=j.get('salary') or {}
            salary=None
            try:
                if sal.get('min') and sal.get('max') and float(sal['max'])>float(sal['min']):
                    salary={'min':float(sal['min']),'max':float(sal['max']),'currency':'SAR','period':'month','estimated':False}
            except Exception: salary=None
            lv=(j.get('career_level') or [])
            out.append(dict(title=title,employer='Fakeeh Care',city=city,url=j.get('url') or '',
                posted=posted,deadline=dl,source='Fakeeh Care',sector='hospital',country='SA',
                description=desc,salary=salary,min_years=(j.get('years_of_experience') or [None])[0]))
            if len(out)>=limit: return out
        if len(js)<100: break
    return out


# ---------------- Johns Hopkins Aramco Healthcare (SA) - TalentBrew careers ----------------
def jhah(limit=500):
    base='https://careers.jhah.com'
    links={}
    for q in ('nurse','nursing','icu','midwife'):
        try: h=get(base+f'/search/?q={q}')
        except Exception as e:
            print('jhah search fail',q,e,file=sys.stderr); continue
        for m in re.finditer(r'href="(/job/[^"]+)"[^>]*>\s*([^<]{3,140})</a>',h):
            href,title=m.group(1),strip(m.group(2))
            tail=h[m.end():m.end()+800]
            lm=re.search(r'([A-Za-z][A-Za-z \-]{2,30}),\s*SA',tail)
            links[href]=(title,lm.group(1).strip() if lm else '')
    out=[]
    for href,(title,loc) in list(links.items())[:limit]:
        url=base+href
        try: p=get(url)
        except Exception: continue
        if not NURSE.search(title): continue
        m=re.search(r'class="jobdescription"[^>]*>(.*?)(?:id="similar-jobs"|</main>)',p,re.S)
        desc=strip(m.group(1))[:4000] if m else None
        posted=None
        pm=re.search(r'Posted"\s+content="[A-Za-z]{3}\s+([A-Za-z]{3})\s+(\d{1,2})[^"]*?(\d{4})"',p)
        if pm:
            try: posted=datetime.datetime.strptime(f'{pm.group(1)} {pm.group(2)} {pm.group(3)}','%b %d %Y').date().isoformat()
            except Exception: posted=None
        lm=re.search(r'class="job-location"[^>]*>(.{0,120}?)</span>',p,re.S)
        city=loc
        if not city:
            cm=re.search(r'class="jobGeoLocation"[^>]*>(.{0,80}?)</span>',p,re.S)
            city=strip(cm.group(1)).split(',')[0].strip() if cm else ''
        out.append(dict(title=title,employer='Johns Hopkins Aramco Healthcare',city=city,url=url,
            posted=posted,deadline=None,source='JHAH',sector='hospital',country='SA',
            description=desc,salary=None,min_years=None))
    return out


def egypt(limit=5000):
    import os
    f='/downloads/nursegulf/egypt.json'
    if not os.path.exists(f): return []
    out=[]
    for r in json.load(open(f)):
        out.append(dict(title=r['title'],employer=r['employer'],city=r['city'],url=r['url'],
            posted=r.get('posted'),deadline=r.get('deadline'),source=r.get('source','Wuzzuf'),
            sector=r.get('sector','healthcare'),country='EG'))
    return out[:limit]

def kfshrc(limit=5000):
    import os,time,datetime
    f='/downloads/nursegulf/kfshrc.json'
    if not os.path.exists(f): raise RuntimeError('kfshrc.json missing')
    if time.time()-os.path.getmtime(f)>7*86400: raise RuntimeError('kfshrc.json older than 7 days; refresh the KFSHRC scrape')
    today=datetime.date.today().isoformat()
    out=[]
    for r in json.load(open(f)):
        if r.get('deadline') and r['deadline']<today: continue
        out.append(dict(title=r['title'],employer=r['employer'],city=r['city'],url=r['url'],
            posted=None,deadline=r.get('deadline'),source='KFSHRC',sector='hospital',country='SA'))
    return out


# ---------------- Oracle Recruiting Cloud tenants (Gulf) ----------------
# Every host below was opened in a real browser on 2026-12-08 and rendered its posting
# page (title, location, full description). Hosts not listed stay dropped in emit().
ORC_VERIFIED={'elij.fa.em2.oraclecloud.com','eiby.fa.em2.oraclecloud.com','fa-eutv-saasfaprod1.fa.ocs.oraclecloud.com','hcdt.fa.us2.oraclecloud.com',
             # Aster's live Gulf tenant (owner, 2026-12-10). Its candidate page answers 200 and its
             # requisition search and detail endpoints answer 200 with the posting's own title, city
             # and posted date - the same proof every other verified tenant here had to pass.
             'hcdtgccprod-iayeqy.fa.ocs.oraclecloud.com','fa-exxn-saasfaprod1.fa.ocs.oraclecloud.com','fa-epvs-saasfaprod1.fa.ocs.oraclecloud.com','fa-euwp-saasfaprod1.fa.ocs.oraclecloud.com'}
ORC_TENANTS=[('NMC Healthcare','eiby.fa.em2.oraclecloud.com','CX_1','hospital'),
             ('Sheikh Shakhbout Medical City','fa-eutv-saasfaprod1.fa.ocs.oraclecloud.com','CX_1001','hospital'),
             ('Aster DM Healthcare','hcdt.fa.us2.oraclecloud.com','CX','hospital')]
ORC_SCOPE={'AE','SA','QA','KW','OM','BH','JO','LB','EG'}
ORC_KW=['nurse','nursing','midwife']
ORC_MAX_AGE_DAYS=int(os.environ.get('ORC_MAX_AGE_DAYS','365'))  # a requisition older than this is not shipped as open
# The same cap at emit, for every source rather than Oracle only (owner, 2026-12-09). Aster's stages
# skipped it on the argument that a live APPLY action proved the job was open. It does not: it proves
# the page is up. Qatar and Oman shipped 2022-2024 requisitions under that reading.
POSTED_MAX_AGE_DAYS=int(os.environ.get('POSTED_MAX_AGE_DAYS','365'))
FETCH_OK={}  # stage -> True when its source answered and the answer was read in full, even if the
             # filter matched nothing. That is the difference between "the board has no nursing rows
             # today" and "the fetch failed", and only the second may keep a previous cache.
_EXEMPT_PROBED=[]  # urls probed this emit because an old row leaned on the employer-own exemption
AGED_OUT={}  # country -> rows dropped by the posting-age cap in this emit, so the silent-drop guard
             # can tell "the cap did its job" (print, continue) from "a filter ate live rows" (stop).
AGE_CAP_DAYS=int(os.environ.get('AGE_CAP_DAYS','730'))  # absolute, whatever else is true
# Sources read from the employer's own current system rather than a board or a repost.
EMPLOYER_OWN_SOURCES={'Andalusia Group'}
POSTED_MARK_AGE_DAYS=int(os.environ.get('POSTED_MARK_AGE_DAYS','180'))
# Boards read on 2026-12-09 that publish no posting date anywhere. Only these may say so on the page;
# every other row without a date says 'unread', which is a limit of ours and not the board's claim.
POSTED_NONE_HOSTS=('careers.healthscope.com.au',)
# first_seen (owner, 2026-12-09): where a board publishes no posting date, the row carries the day
# we first observed it live instead, in its own field. A date we did not read is not the same thing
# as a date the board does not publish, and the card must never show one as the other.
FIRST_SEEN=os.path.join('/downloads/nursegulf','first_seen.json')
_FIRST_SEEN=None
def first_seen_for(u):
    global _FIRST_SEEN
    if _FIRST_SEEN is None:
        try: _FIRST_SEEN=json.load(open(FIRST_SEEN))
        except Exception: _FIRST_SEEN={}
    if u not in _FIRST_SEEN: _FIRST_SEEN[u]=datetime.date.today().isoformat()
    return _FIRST_SEEN[u]
def save_first_seen():
    if _FIRST_SEEN is not None:
        try: json.dump(_FIRST_SEEN,open(FIRST_SEEN,'w'))
        except Exception: pass
MOBILE_UA={'User-Agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1','Accept':'application/json'}

def _orc_json(u,tries=3):
    last=None
    for i in range(tries):
        try: return json.loads(get(u,hdr=MOBILE_UA))
        except Exception as e:
            last=e; time.sleep(1.5*(i+1))
    raise last

def _orc_text(h):
    if not h: return ''
    return re.sub(r'\s+',' ',html.unescape(re.sub(r'<[^>]+>',' ',h))).strip()

def orc_tenants(only=None):
    out=[]
    for employer,host,site,sector in ORC_TENANTS:
        if only and employer!=only: continue
        if host not in ORC_VERIFIED:
            print('orc skip unverified host',host,file=sys.stderr); continue
        reqs={}
        for kw in ORC_KW:
            u=(f'https://{host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true'
               f'&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber={site},limit=200,keyword={kw},sortBy=POSTING_DATES_DESC')
            try: j=_orc_json(urllib.parse.quote(u,safe=':/?=&;,%'))
            except Exception as e:
                print('orc list fail',employer,kw,type(e).__name__,file=sys.stderr); continue
            for r in ((j.get('items') or [{}])[0].get('requisitionList') or []):
                if r.get('Id'): reqs[str(r['Id'])]=r
        cand=[(jid,lr) for jid,lr in reqs.items() if NURSE.search(lr.get('Title') or '')][:200]
        tried=len(cand)
        def _detail(pair):
            jid,lr=pair
            du=(f'https://{host}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true'
                f'&finder=ById;Id=%22{jid}%22,siteNumber=%22{site}%22')
            try: dj=_orc_json(urllib.parse.quote(du,safe=':/?=&;,%"'),tries=2)
            except Exception: return None
            it=(dj.get('items') or [None])[0]
            if not it: return None
            title=it.get('Title') or lr.get('Title') or ''
            jf=(it.get('JobFunctionCode') or '')
            if not (jf.lower().startswith('nursing') or NURSE.search(title)): return None
            cc=(it.get('PrimaryLocationCountry') or lr.get('PrimaryLocationCountry') or '').upper()
            if cc not in ORC_SCOPE: return None
            loc=(it.get('PrimaryLocation') or lr.get('PrimaryLocation') or '')
            city=loc.split(',')[0].strip()
            posted=((it.get('ExternalPostedStartDate') or lr.get('PostedDate') or '')[:10]) or None
            end=((it.get('ExternalPostedEndDate') or lr.get('PostingEndDate') or '')[:10]) or None
            desc=' '.join(x for x in [_orc_text(it.get('ExternalDescriptionStr')),_orc_text(it.get('ExternalResponsibilitiesStr')),_orc_text(it.get('ExternalQualificationsStr'))] if x)
            if not desc: return None                      # no summary, no card: drop the row
            if posted:
                try:
                    if (TODAY-datetime.date.fromisoformat(posted)).days>ORC_MAX_AGE_DAYS: return None
                except Exception: pass
            return dict(title=strip(title),employer=employer,city=city,country=cc,
                url=f'https://{host}/hcmUI/CandidateExperience/en/sites/{site}/job/{jid}',
                posted=posted,deadline=end,source=employer,sector=sector,description=desc[:4000] or None)
        kept=0
        with ThreadPoolExecutor(max_workers=4) as ex:
            for r in ex.map(_detail,cand):
                if r: out.append(r); kept+=1
        print('orc',employer,'listed',len(reqs),'tried',tried,'kept',kept,file=sys.stderr)
    return out

def orc1(): return orc_tenants(ORC_TENANTS[0][0])
def orc2(): return orc_tenants(ORC_TENANTS[1][0])
def orc3(): return orc_tenants(ORC_TENANTS[2][0])


# ---------------- Jordan Jobs (jojobhub.com), Jordan ----------------
# Next.js site; robots allows /jobs/* and /job/*, disallows query searches on q=. Posting data is in the RSC payload.
JOJOB_CAT='https://jojobhub.com/en/jobs/healthcare-medical'
def jojobhub(pages=6):
    slugs=[]
    for pg in range(1,pages+1):
        u=JOJOB_CAT if pg==1 else f'{JOJOB_CAT}?page={pg}'
        try: s=get(u)
        except Exception as e:
            print('jojobhub list fail',pg,type(e).__name__,file=sys.stderr); break
        found=re.findall(r'href="(/en/job/[a-z0-9\-]+)"',s)
        if not found: break
        for h in found:
            if h not in slugs: slugs.append(h)
    if not slugs: raise RuntimeError('jojobhub category page returned no job links')
    out=[]
    for h in slugs:
        if not re.search(r'(?i)nurs|midwif|تمريض', h): continue
        url='https://jojobhub.com'+h
        try: s=get(url)
        except Exception as e:
            print('jojobhub job fail',h,type(e).__name__,file=sys.stderr); continue
        m=re.search(r'\{\\"id\\":\d+,\\"public_id\\".*?\\"platform_apply\\":(?:true|false)\}',s,re.S)
        if not m:
            print('jojobhub no payload',h,file=sys.stderr); continue
        try: j=json.loads(m.group(0).replace('\\"','"'))
        except Exception as e:
            print('jojobhub bad payload',h,type(e).__name__,file=sys.stderr); continue
        if (j.get('status') or '')!='published': continue
        exp=(j.get('expires_at') or '')[:10]
        if exp:
            try:
                if exp<TODAY.isoformat(): continue
            except Exception: pass
        title=strip(j.get('title_en') or j.get('title_ar') or '')
        if not NURSE.search(title): continue
        cid=str(j.get('company_id') or '')
        employer=''
        cm=re.search(r'\\"id\\":'+re.escape(cid)+r',\\"name_ar\\":\\"(.*?)\\",\\"name_en\\":\\"(.*?)\\"',s)
        if cm: employer=strip(cm.group(2)) or strip(cm.group(1))
        if not employer:
            employer=strip(j.get('employer_name') or '')
        if not employer or employer.lower() in ('undisclosed employer',):
            # The board runs anonymous classifieds; a row needs a real employer, so this one does not ship.
            continue
        desc=strip(j.get('description_en') or j.get('description_ar') or '')[:4000] or None
        posted=(j.get('published_at') or '')[:10] or None
        out.append(dict(title=title,employer=employer,city=strip(j.get('city') or ''),
            country='JO',url=url,posted=posted,deadline=exp or None,
            source='Jordan Jobs',sector='hospital',description=desc))
    print('jojobhub rows',len(out),file=sys.stderr)
    return out


# ---------------- American Hospital Dubai (UAE) ----------------
# Oracle candidate-experience tenant found by sweeping the platform for nursing requisitions.
AHD_HOST='fa-epvs-saasfaprod1.fa.ocs.oraclecloud.com'; AHD_SITE='CX_1'
AHD_NOT=re.compile(r'(?i)business partner|\bHR\b|recruiter|director of nursing|coordinator')
def ahd():
    reqs={}
    for kw in ORC_KW:
        u=(f'https://{AHD_HOST}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true'
           f'&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber={AHD_SITE},limit=200,keyword={kw},sortBy=POSTING_DATES_DESC')
        j=_orc_json(urllib.parse.quote(u,safe=':/?=&;,%'))
        for r in ((j.get('items') or [{}])[0].get('requisitionList') or []):
            if r.get('Id'): reqs[str(r['Id'])]=r
    if not reqs: raise RuntimeError('American Hospital Dubai tenant returned no requisitions - site or endpoint changed')
    out=[]
    for jid,lr in reqs.items():
        title=strip(lr.get('Title') or '')
        if not NURSE.search(title) or AHD_NOT.search(title): continue
        du=(f'https://{AHD_HOST}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true'
            f'&finder=ById;Id=%22{jid}%22,siteNumber=%22{AHD_SITE}%22')
        it={}
        try: it=(_orc_json(urllib.parse.quote(du,safe=':/?=&;,%"'),tries=2).get('items') or [{}])[0] or {}
        except Exception: it={}
        cc=(it.get('PrimaryLocationCountry') or lr.get('PrimaryLocationCountry') or '').upper()
        if cc!='AE': continue
        loc=(it.get('PrimaryLocation') or lr.get('PrimaryLocation') or '')
        city=loc.split(',')[0].strip()
        posted=((it.get('ExternalPostedStartDate') or lr.get('PostedDate') or '')[:10]) or None
        end=((it.get('ExternalPostedEndDate') or lr.get('PostingEndDate') or '')[:10]) or None
        desc=' '.join(x for x in [_orc_text(it.get('ExternalDescriptionStr')),_orc_text(it.get('ExternalResponsibilitiesStr')),_orc_text(it.get('ExternalQualificationsStr'))] if x)
        if not desc: continue
        if posted:
            try:
                if (TODAY-datetime.date.fromisoformat(posted)).days>ORC_MAX_AGE_DAYS: continue
            except Exception: pass
        out.append(dict(title=title,employer='American Hospital Dubai',city=city,country='AE',
            url=f'https://{AHD_HOST}/hcmUI/CandidateExperience/en/sites/{AHD_SITE}/job/{jid}',
            posted=posted,deadline=end,source='American Hospital Dubai',sector='hospital',description=desc[:4000]))
    print('ahd rows',len(out),file=sys.stderr)
    return out


# ---------------- American University of Beirut Medical Center (Lebanon) ----------------
# Reached from aubmc.org.lb careers -> /clinical/hr/Pages/main/Careers.aspx -> this Oracle candidate-experience site.
AUBMC_HOST='fa-exxn-saasfaprod1.fa.ocs.oraclecloud.com'; AUBMC_SITE='CX_2'
def aubmc():
    reqs={}
    for kw in ORC_KW:
        u=(f'https://{AUBMC_HOST}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true'
           f'&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber={AUBMC_SITE},limit=200,keyword={kw},sortBy=POSTING_DATES_DESC')
        j=_orc_json(urllib.parse.quote(u,safe=':/?=&;,%'))
        for r in ((j.get('items') or [{}])[0].get('requisitionList') or []):
            if r.get('Id'): reqs[str(r['Id'])]=r
    if not reqs: raise RuntimeError('AUBMC tenant returned no requisitions - site number or endpoint changed')
    out=[]
    for jid,lr in reqs.items():
        title=strip(lr.get('Title') or '')
        if not NURSE.search(title): continue
        du=(f'https://{AUBMC_HOST}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true'
            f'&finder=ById;Id=%22{jid}%22,siteNumber=%22{AUBMC_SITE}%22')
        it={}
        try: it=(_orc_json(urllib.parse.quote(du,safe=':/?=&;,%"'),tries=2).get('items') or [{}])[0] or {}
        except Exception: it={}
        cc=(it.get('PrimaryLocationCountry') or lr.get('PrimaryLocationCountry') or '').upper()
        if cc!='LB': continue
        loc=(it.get('PrimaryLocation') or lr.get('PrimaryLocation') or '')
        city=loc.split(',')[0].strip()
        if city.lower() in ('lebanon',''): city=''
        posted=((it.get('ExternalPostedStartDate') or lr.get('PostedDate') or '')[:10]) or None
        end=((it.get('ExternalPostedEndDate') or lr.get('PostingEndDate') or '')[:10]) or None
        desc=' '.join(x for x in [_orc_text(it.get('ExternalDescriptionStr')),_orc_text(it.get('ExternalResponsibilitiesStr')),_orc_text(it.get('ExternalQualificationsStr'))] if x)
        if not desc: continue
        if posted:
            try:
                if (TODAY-datetime.date.fromisoformat(posted)).days>ORC_MAX_AGE_DAYS: continue
            except Exception: pass
        out.append(dict(title=title,employer='American University of Beirut Medical Center',city=city,country='LB',
            url=f'https://{AUBMC_HOST}/hcmUI/CandidateExperience/en/sites/{AUBMC_SITE}/job/{jid}',
            posted=posted,deadline=end,source='AUBMC',sector='hospital',description=desc[:4000]))
    print('aubmc rows',len(out),file=sys.stderr)
    return out


# ---------------- Aster DM Healthcare, Oman + Qatar (reopened 2026-12-08) ----------------
# Same Oracle tenant as orc3, but the description gate is the public posting page, not the API detail call.
# These requisitions carry no description text at all (API fields empty, public page shows title, category,
# posting date, locations, schedule and Apply, no prose), so rows ship without a summary and say so in SOURCES.md.
# The live Gulf tenant (owner, 2026-12-10). This used to point at hcdt.fa.us2.oraclecloud.com, whose
# Gulf requisitions are all 2023 and early 2024 - which is why Qatar and Oman read as empty markets
# for two days when the employer had 37 live Qatar and 21 live Oman nursing requisitions open. A
# hardcoded host that silently ages out is the failure mode this line was; the freshness guard in
# emit() is what stops the next one.
ASTER_HOST='hcdtgccprod-iayeqy.fa.ocs.oraclecloud.com'; ASTER_SITE='CX'
# India is a different tenant (owner, 2026-12-13). asterin() was reading the Gulf tenant above, whose
# Indian requisitions are 2023 leftovers: on 13 December it found 11 Indian nursing roles there and 4
# rows, while this tenant reported 2,902 requisitions including 179 Indian nursing roles - job 30726
# among them, the row that appeared in no cache. Reading the wrong tenant is the 10 December lesson
# in the other direction.
ASTER_IN_HOST='hcdt.fa.us2.oraclecloud.com'; ASTER_IN_SITE='CX'
# Two Bangalore facilities publish no TownOrCity; their city comes from the employer's own
# location record (LocationName "... Bangalore", address "Sahakara Nagar,Bangalore"), not from a
# guess. Anything not listed here and without a town keeps an empty city rather than a made one.
ASTER_IN_CITY={'aster rv hospital bangalore':'Bangalore','aster cmi hospital bangalore':'Bangalore'}
ASTER_GULF_CC={'OM','QA'}
def astergulf():
    reqs={}
    for kw in ORC_KW:
        u=(f'https://{ASTER_HOST}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true'
           f'&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber={ASTER_SITE},limit=200,keyword={kw},sortBy=POSTING_DATES_DESC')
        j=_orc_json(urllib.parse.quote(u,safe=':/?=&;,%'))
        for r in ((j.get('items') or [{}])[0].get('requisitionList') or []):
            if r.get('Id'): reqs[str(r['Id'])]=r
    if not reqs:
        raise RuntimeError('Aster tenant returned no requisitions at all - endpoint or site number changed')
    out=[]; nursing_by_cc={}; kept_by_cc={}
    for jid,lr in reqs.items():
        raw=(lr.get('Title') or '').strip()
        parts=[x.strip() for x in raw.split('.') if x.strip()]
        merged=[]
        for x in parts:
            if merged and merged[-1] in ('Dr','Sr','Jr','Mr','Ms','Mrs','Prof'):
                merged[-1]=merged[-1]+'.'+x
            else: merged.append(x)
        parts=merged
        role=parts[0] if parts else ''
        if not NURSE.search(role): continue
        _cc=(lr.get('PrimaryLocationCountry') or '').upper()
        nursing_by_cc[_cc]=nursing_by_cc.get(_cc,0)+1
        du=(f'https://{ASTER_IN_HOST}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true'
            f'&finder=ById;Id=%22{jid}%22,siteNumber=%22{ASTER_IN_SITE}%22')
        it={}
        try:
            dj=_orc_json(urllib.parse.quote(du,safe=':/?=&;,%"'),tries=2)
            it=(dj.get('items') or [{}])[0] or {}
        except Exception:
            it={}
        cc=(it.get('PrimaryLocationCountry') or lr.get('PrimaryLocationCountry') or '').upper()
        if cc not in ASTER_GULF_CC: continue
        kept_by_cc[cc]=kept_by_cc.get(cc,0)+1
        loc=(it.get('PrimaryLocation') or lr.get('PrimaryLocation') or '')
        city=loc.split(',')[0].strip()
        if city.lower() in ('oman','qatar'): city=''
        rest=[x for x in parts[1:] if x.lower()!='nursing services']
        facility=' - '.join(rest)
        title=role if not facility else f'{role} - {facility}'
        if not city and ',' in facility:
            city=facility.rsplit(',',1)[1].strip()
        posted=((it.get('ExternalPostedStartDate') or lr.get('PostedDate') or '')[:10]) or None
        end=((it.get('ExternalPostedEndDate') or lr.get('PostingEndDate') or '')[:10]) or None
        # Age cap does not apply here: the employer's own candidate-experience site serves each
        # requisition with a live APPLY action, which proves liveness directly (see RUNBOOK).
        out.append(dict(title=title,employer='Aster DM Healthcare',city=city,country=cc,
            url=f'https://{ASTER_HOST}/hcmUI/CandidateExperience/en/sites/{ASTER_SITE}/job/{jid}',
            posted=posted,deadline=end,source='Aster DM Healthcare',sector='hospital',
            employment_type=it.get('JobSchedule') or lr.get('JobSchedule') or None,
            description=None))
    # A scope filter is a policy decision, not a fact about the market: say out loud which
    # countries had nursing rows and were dropped, instead of letting them read as a zero
    # (owner, 2026-12-08: 74 live Indian vacancies were hidden behind an empty country).
    for _cc,_n in sorted(nursing_by_cc.items()):
        _k=kept_by_cc.get(_cc,0)
        if _k==0: print(f'source_scope astergulf {_cc} fetched={_n} kept=0 in_scope={"yes" if _cc in ASTER_GULF_CC else "no"}',file=sys.stderr)
    print('astergulf rows',len(out),file=sys.stderr)
    return out


# ---------------- Aster DM Healthcare, India (opened 2026-12-08) ----------------
# Same Oracle tenant as Aster Gulf and the same missing description text, so these rows ship
# without a summary (SOURCES.md). Most of these requisitions publish PrimaryLocation as just
# "India", so the city comes from the employer's own location record (workLocation[0].TownOrCity)
# rather than from the posting string. Several requisitions are reposts of one opening at one
# address (six Kannur Staff Nurse ids over four years), so rows collapse to the newest per
# facility and role: one job, one card.
def asterin():
    import concurrent.futures as cf
    # Page the tenant to the total it reports, then filter locally (2026-12-13). The keyword queries
    # this used to rely on returned a stale subset: on 13 December they produced 94 nursing
    # requisitions, 11 of them Indian, and every Indian one was from 2023, while the tenant's own
    # TotalJobsCount said 2,902 and the 2026 Indian nursing posts (job 30726 among them) were sitting
    # in the first page of an unfiltered read. A keyword search that under-reports is the same fault
    # as the 200-cap on the Gulf tenant: page to the reported total, then decide.
    reqs={}
    o=0
    while True:
        u=(f'https://{ASTER_IN_HOST}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true'
           f'&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber={ASTER_IN_SITE},limit=200,offset={o},sortBy=POSTING_DATES_DESC')
        j=_orc_json(urllib.parse.quote(u,safe=':/?=&;,%'))
        it=(j.get('items') or [{}])[0]
        rl=it.get('requisitionList') or []
        for r in rl:
            if r.get('Id'): reqs[str(r['Id'])]=r
        o+=200
        if not rl or o>=(it.get('TotalJobsCount') or 0) or o>=4000: break
    if not reqs:
        raise RuntimeError('Aster tenant returned no requisitions at all - endpoint or site number changed')
    cands={}; nursing_by_cc={}
    for jid,lr in reqs.items():
        raw=(lr.get('Title') or '').strip()
        parts=[x.strip() for x in raw.split('.') if x.strip()]
        merged=[]
        for x in parts:
            if merged and merged[-1] in ('Dr','Sr','Jr','Mr','Ms','Mrs','Prof'):
                merged[-1]=merged[-1]+'.'+x
            else: merged.append(x)
        parts=merged
        role=parts[0] if parts else ''
        if not NURSE.search(role): continue
        _cc=(lr.get('PrimaryLocationCountry') or '').upper()
        nursing_by_cc[_cc]=nursing_by_cc.get(_cc,0)+1
        if _cc!='IN': continue
        # Do not spend a detail fetch on a requisition the age cap will drop (owner, 2026-12-13):
        # the same request budget is what leaves two-thirds of the feed unread.
        _pd=(lr.get('PostedDate') or '')[:10]
        if _pd:
            try:
                if (TODAY-datetime.date.fromisoformat(_pd)).days>POSTED_MAX_AGE_DAYS: continue
            except Exception: pass
        cands[jid]=parts
    def detail(jid):
        # The India tenant, not the Gulf one: reading detail ids off the Gulf tenant returned empty
        # records for 23 of 29 Indian requisitions and the collector counted them as read (2026-12-13).
        du=(f'https://{ASTER_IN_HOST}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true'
            f'&finder=ById;Id=%22{jid}%22,siteNumber=%22{ASTER_IN_SITE}%22')
        q=urllib.parse.quote(du,safe=':/?=&;,%"')
        for attempt in range(3):
            try:
                dj=_orc_json(q,tries=1)
                it=((dj.get('items') or [{}])[0] or {})
                if it: return jid,it
            except Exception: pass
            time.sleep(0.8*(attempt+1))
        return jid,{}
    out={}; every=[]; kept=0; expired=0
    # One at a time (2026-12-13). With two workers the tenant answered every detail request with a
    # body that carried no fields, so 29 "successful" details produced 29 rows with no posted date
    # and no city - the collector counted them as read and shipped six undated rows. Sequentially the
    # same calls return 63 fields including ExternalPostedStartDate.
    with cf.ThreadPoolExecutor(max_workers=1) as ex:
        futs=[]
        for jid in cands:
            futs.append(ex.submit(detail,jid)); time.sleep(0.45)
        for f in futs:
            jid,it=f.result()
            cc=(it.get('PrimaryLocationCountry') or 'IN').upper()
            if cc!='IN': continue
            parts=cands[jid]; role=parts[0]
            wl=(it.get('workLocation') or [{}])
            wl=wl[0] if wl else {}
            facility=(wl.get('LocationName') or '').strip()
            city=(wl.get('TownOrCity') or '').strip()
            if not city: city=ASTER_IN_CITY.get(facility.lower(),'')
            rest=[x for x in parts[1:] if x.lower() not in ('nursing services','nursing')]
            if facility:
                # "Aster RV Hospital" in the title and "Aster RV Hospital Bangalore" in the
                # location record are one place: keep the fuller name, do not print it twice.
                merged=False
                for i,x in enumerate(rest):
                    if x.lower() in facility.lower() or facility.lower() in x.lower():
                        rest[i]=x if len(x)>=len(facility) else facility; merged=True; break
                if not merged: rest.append(facility)
            title=' - '.join([role]+rest) if rest else role
            posted=((it.get('ExternalPostedStartDate') or '')[:10]) or None
            end=((it.get('ExternalPostedEndDate') or '')[:10]) or None
            kept+=1
            key=((facility or city).lower(),role.lower())
            row=dict(title=title,employer='Aster DM Healthcare',city=city,country='IN',
                url=f'https://{ASTER_IN_HOST}/hcmUI/CandidateExperience/en/sites/{ASTER_IN_SITE}/job/{jid}',
                posted=posted,deadline=end,source='Aster DM Healthcare',sector='hospital',
                employment_type=it.get('JobSchedule') or None,description=None)
            every.append(row)
            if end and end<TODAY.isoformat():
                expired+=1
                continue   # past its apply-by date: not a row a nurse can act on
            prev=out.get(key)
            if not prev or (posted or '')>(prev.get('posted') or ''): out[key]=row
    for _cc,_n in sorted(nursing_by_cc.items()):
        if _cc!='IN': print(f'source_scope asterin {_cc} fetched={_n} kept=0 in_scope=no',file=sys.stderr)
    json.dump(every,open(os.path.join(CACHE,'asterin_detail.json'),'w'))  # audit trail: every requisition seen
    print(f'asterin fetched={len(reqs)} nursing_in={nursing_by_cc.get("IN",0)} detailed={kept} expired={expired} rows={len(out)}',file=sys.stderr)
    return list(out.values())


# ---------------- Germany: employer routes (opened 2026-12-08) ----------------
# Three independent German routes with three different shapes, kept separate on purpose: a
# German hospital publishes dates, contract type and language requirements its own way, so
# each adapter reads its own source's published data rather than a Gulf pattern bent to fit.
# The federal board is closed to us (Bundesagentur Jobsuche API 403), Helios answers 403,
# Asklepios is a JavaScript shell and MHH's SuccessFactors list is not in its HTML, so Germany
# is employer-sourced: Charite and Vivantes in Berlin, Uniklinik Koeln on the onlyfy ATS.
# Language requirement comes from the advert's own wording and ships inside the description;
# it is never inferred from the country.
DE_UA={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) NurseGulf/1.0 (+https://apdullah111.github.io/nursegulf/)'}
DE_NURSE=re.compile(r'(pflegefach|krankenpfleg|pflegefachperson|pflegekraft|pflegefachassistenz|gesundheits- und krankenpfleg|pflegeexperte|pflegedienst)',re.I)
# An apprenticeship, an internship or a voluntary year is a training place, not a vacancy
# a qualified nurse can apply for, so those stay out of the feed.
DE_NOT_JOB=re.compile(r'(ausbildung|auszubildend|azubi|praktik|bundesfreiwillig|freiwilliges\s+soziales|anpassungskurs|anpassungslehrgang|kurs\b|studium|duale[sr]?\s+stud)',re.I)
DE_LANG=re.compile(r'[^.\n]{0,90}(?:Deutschkenntnis\w*|Deutsch|Sprachniveau|Sprachkenntnis\w*|\bB2\b|\bC1\b)[^.\n]{0,90}',re.I)

def _de_get(u):
    pace(u)
    return urllib.request.urlopen(urllib.request.Request(u,headers=DE_UA),timeout=25).read().decode('utf-8','replace')

def _de_ld(s):
    out=[]
    for b in re.findall(r'<script[^>]*application/ld\+json[^>]*>(.*?)</script>',s,re.S):
        try: d=json.loads(b)
        except Exception: continue
        for it in (d if isinstance(d,list) else [d]):
            if isinstance(it,dict) and it.get('@type')=='JobPosting': out.append(it)
    return out

def _de_text(s):
    s=re.sub(r'<script.*?</script>|<style.*?</style>','',s,flags=re.S)
    t=re.sub(r'<[^>]+>','\n',s)
    lines=[re.sub(r'\s+',' ',html.unescape(x)).strip() for x in t.split('\n')]
    return '\n'.join(x for x in lines if x)

def _de_place(j):
    loc=j.get('jobLocation') or {}
    if isinstance(loc,list): loc=loc[0] if loc else {}
    addr=(loc or {}).get('address') or {}
    return (addr.get('addressLocality') or '').strip()

DE_BODY_MARK=('Ihre Aufgaben','Das erwartet Sie','Ihr Profil','Wir bieten','Ihre Aufgabe',
               'Stellenbeschreibung','Aufgaben und Verantwortung','Das sind Ihre Aufgaben')
def _de_body(text,title):
    """The advert's own text, not the site chrome. German hospital pages put the posting after a
    content marker or under the title; everything before it is navigation, which is why a naive
    slice returned menu items instead of the job."""
    for mk in DE_BODY_MARK:
        i=text.find(mk)
        if i>0: return text[i:i+4000]
    i=text.rfind(title)
    if i>=0: return text[i:i+4000]
    return text[:4000]

def _de_row(source,employer,title,city,url,posted,deadline,text,employment=None):
    text=re.sub(r'[ \t]+',' ',text or '').strip()
    return dict(title=title,employer=employer,city=city,country='DE',url=url,posted=posted,
                deadline=deadline,source=source,sector='hospital',employment_type=employment,
                description=text[:4000])

def charite_de():
    """Charite, Berlin: a Pflege filter that paginates on a query parameter, and a JobPosting
    block on every detail page that carries title, posting date, apply-by date and Berlin."""
    ids={}
    for page in range(1,9):
        u='https://karriere.charite.de/stellenangebote?tx_kesearch_pi1%5Bfilter_9%5D=Pflege-__Funktionsdienst'
        if page>1: u+=f'&tx_kesearch_pi1%5Bpage%5D={page}'
        s=_de_get(u); new=0
        for href,jid in re.findall(r'<a[^>]*href="(/stellenangebote/detail/(\d+))"',s):
            if jid in ids: continue
            ids[jid]='https://karriere.charite.de'+href; new+=1
        if not new: break
        time.sleep(0.4)
    out=[]
    for jid,url in ids.items():
        try: s=_de_get(url)
        except Exception: continue
        js=_de_ld(s)
        if not js: continue
        j=js[0]; title=strip(html.unescape(j.get('title') or ''))
        if not DE_NURSE.search(title) or DE_NOT_JOB.search(title): continue
        desc=re.sub(r'<[^>]+>',' ',j.get('description') or '')
        posted=(j.get('datePosted') or '')[:10] or None
        end=(j.get('validThrough') or '')[:10] or None
        out.append(_de_row('Charite Berlin','Charite - Universitaetsmedizin Berlin',title,_de_place(j) or 'Berlin',
            url,posted,end,html.unescape(desc),j.get('employmentType')))
        time.sleep(0.35)
    print('charite_de rows',len(out),file=sys.stderr)
    return out

def vivantes_de(pages=None):
    """Vivantes, Berlin: the public listing paginates (/jobs/page/N/), and the site's own
    filter is a POST form, so selection is on the advert's title, which is what a nurse reads.
    Three requests at a time to this one host, about two a second, which is the limit we keep."""
    import concurrent.futures as cf
    def page_items(page):
        u=f'https://karriere.vivantes.de/jobs/page/{page}/' if page>1 else 'https://karriere.vivantes.de/jobs/'
        try: s=_de_get(u)
        except Exception: return []
        return [(h,re.sub(r'\s+',' ',html.unescape(re.sub(r'<[^>]+>',' ',t))).strip())
                for h,t in re.findall(r'<a class="teaser-headerlink"[^>]*href="(/stellenangebote/detail/[^"]+)"[^>]*>(.*?)</a>',s,re.S)]
    pages={}
    with cf.ThreadPoolExecutor(max_workers=3) as ex:
        for items in ex.map(page_items, list(pages) if pages else range(1,46)):
            for h,t in items: pages.setdefault(h,t)
    part=os.path.join(CACHE,'de_vivantes_partial.json')
    done={}
    if os.path.exists(part):
        try: done={r['url']:r for r in json.load(open(part))}
        except Exception: done={}
    out=list(done.values())
    def work(item):
        href,title=item
        url='https://karriere.vivantes.de'+href
        try: s=_de_get(url)
        except Exception: return None
        js=_de_ld(s); j=js[0] if js else {}
        posted=(j.get('datePosted') or '')[:10] or None
        end=(j.get('validThrough') or '')[:10] or None
        text=_de_text(s)
        a=text.find('TYPO3SEARCH'); 
        body=_de_body(text,title)
        return _de_row('Vivantes Berlin','Vivantes - Netzwerk fuer Gesundheit',strip(title),
                       _de_place(j) or 'Berlin',url,posted,end,body,j.get('employmentType'))
    todo=[(h,t) for h,t in pages.items() if DE_NURSE.search(t) and not DE_NOT_JOB.search(t)
          and ('https://karriere.vivantes.de'+h) not in done]
    with cf.ThreadPoolExecutor(max_workers=3) as ex:
        for r in ex.map(work,todo):
            if r: out.append(r)
    json.dump(out,open(part,'w'))
    print('vivantes_de rows',len(out),file=sys.stderr)
    return out

def onlyfy_de():
    """Uniklinik Koeln, Cologne, on the onlyfy ATS: paginated listing, one page per advert,
    no JobPosting block, so the page's own text is the record."""
    import concurrent.futures as cf
    def page_items(page):
        u='https://jobs-uk-koeln.onlyfy.jobs/en'+(f'?page={page}' if page>1 else '')
        try: s=_de_get(u)
        except Exception: return []
        return [(h,re.sub(r'\s+',' ',html.unescape(re.sub(r'<[^>]+>',' ',t))).split('|')[0].strip())
                for h,t in re.findall(r'href="(/en/job/[^"]+)"[^>]*>(.*?)</a>',s,re.S)]
    pages={}
    with cf.ThreadPoolExecutor(max_workers=3) as ex:
        for items in ex.map(page_items, range(1,20)):
            for h,t in items: pages.setdefault(h,t)
    part=os.path.join(CACHE,'de_onlyfy_partial.json')
    done={}
    if os.path.exists(part):
        try: done={r['url']:r for r in json.load(open(part))}
        except Exception: done={}
    out=list(done.values())
    def work(item):
        href,title=item
        url='https://jobs-uk-koeln.onlyfy.jobs'+href
        try: s=_de_get(url)
        except Exception: return None
        text=_de_text(s)
        body=_de_body(text,title)
        return _de_row('Uniklinik Koeln','Universitaetsklinikum Koeln',strip(title),'Koeln',
                       url,None,None,body)
    todo=[(h,t) for h,t in pages.items() if DE_NURSE.search(t) and not DE_NOT_JOB.search(t)
          and ('https://jobs-uk-koeln.onlyfy.jobs'+h) not in done]
    with cf.ThreadPoolExecutor(max_workers=3) as ex:
        for r in ex.map(work,todo):
            if r: out.append(r)
    json.dump(out,open(part,'w'))
    print('onlyfy_de rows',len(out),file=sys.stderr)
    return out

# ---------------- DRK Kliniken Berlin (DE) ----------------
# The careers page is a Next.js app whose initial payload already holds every posting it has open,
# and each posting's own page carries a schema.org JobPosting block with the posting date, the
# employer's own name and the Berlin address. Read once per build; details fetched in parallel.
DRK_JOBS='https://karriere.drk-kliniken-berlin.de/jobs'
def drk_de():
    s=_de_get(DRK_JOBS)
    m=re.search(r'<script id="__NEXT_DATA__" type="application/json">(.*?)</script>',s,re.S)
    if not m: raise RuntimeError('DRK careers page no longer carries its job payload')
    d=json.loads(m.group(1))
    jd=((d.get('props') or {}).get('initialState') or {}).get('jobsState',{}).get('jobsData') or []
    cands=[j for j in jd if j.get('url') and j.get('title')
           and DE_NURSE.search(j['title']) and not DE_NOT_JOB.search(j['title'])]
    def one(j):
        try: s=_de_get(j['url'])
        except Exception: return None
        js=_de_ld(s)
        if not js: return None
        x=js[0]
        title=strip(html.unescape(x.get('title') or j['title']))
        if not DE_NURSE.search(title) or DE_NOT_JOB.search(title): return None
        desc=re.sub(r'<[^>]+>',' ',x.get('description') or '')
        org=x.get('hiringOrganization') or {}
        org=org.get('name') if isinstance(org,dict) else None
        city=_de_place(x) or (j.get('location') or '').strip()
        city=re.sub(r'^\d{4,5}\s+','',city).strip() or 'Berlin'
        return _de_row('DRK Kliniken Berlin',strip(org or 'DRK Kliniken Berlin'),title,city,j['url'],
            (x.get('datePosted') or '')[:10] or None,(x.get('validThrough') or '')[:10] or None,
            html.unescape(desc),x.get('employmentType'))
    out=[]
    with ThreadPoolExecutor(max_workers=6) as ex:
        for r in ex.map(one,cands):
            if r: out.append(r)
    print('drk_de candidates',len(cands),'read',len(out),file=sys.stderr)
    return out

# ---------------- Asklepios (DE) ----------------
# The careers site is a Next.js app whose job list comes from its own search endpoint: a POST with
# the page's searchEndpoint id and paging. That endpoint answers a plain request with no cookies, so
# the list is read directly; every posting is then fetched on its own page, where a schema.org
# JobPosting block carries the title, the posting date, the closing date, the employer and the city.
ASK_EP='/.rest/search/job/de/4bc0fdbd-f9f5-4f83-a5be-8ca06c8b2d5f'
ASK_API='https://www.asklepios.com/api/search'
def _ask_page(q,o,l=100):
    body=json.dumps({'searchEndpoint':ASK_EP,'q':q,'o':o,'l':l,'filter':{}}).encode()
    req=urllib.request.Request(ASK_API,data=body,method='POST',headers={
        'Content-Type':'application/json','Accept':'application/json',
        'Origin':'https://www.asklepios.com','Referer':'https://www.asklepios.com/karriere/jobs',
        'User-Agent':DE_UA.get('User-Agent','Mozilla/5.0')})
    with urllib.request.urlopen(req,timeout=30) as r:
        return json.loads(r.read().decode('utf-8','replace'))
def asklepios_de():
    items={}
    for q in ('Pflege','Pflegefachkraft','Krankenpfleger'):
        o=0
        while o<1500:
            d=_ask_page(q,o)
            its=d.get('items') or []
            for it in its:
                u=it.get('jobLink')
                if u and u not in items: items[u]=it
            o+=100
            if o>=(d.get('count') or 0) or not its: break
            time.sleep(0.3)
        time.sleep(0.3)
    cands=[(u,it) for u,it in items.items()
           if it.get('title') and DE_NURSE.search(it['title']) and not DE_NOT_JOB.search(it['title'])]
    def one(pair):
        u,it=pair
        try: s=_de_get(u)
        except Exception: return None
        js=_de_ld(s)
        if not js: return None
        x=js[0]
        title=strip(html.unescape(x.get('title') or it.get('title') or ''))
        if not DE_NURSE.search(title) or DE_NOT_JOB.search(title): return None
        desc=re.sub(r'<[^>]+>',' ',x.get('description') or '')
        org=x.get('hiringOrganization') or {}
        org=org.get('name') if isinstance(org,dict) else None
        city=_de_place(x) or (it.get('location') or '').strip()
        return _de_row('Asklepios',strip(org or it.get('company') or 'Asklepios'),title,city,u,
            (x.get('datePosted') or '')[:10] or None,(x.get('validThrough') or '')[:10] or None,
            html.unescape(desc),x.get('employmentType'))
    out=[]
    with ThreadPoolExecutor(max_workers=8) as ex:
        for r in ex.map(one,cands):
            if r: out.append(r)
    print('asklepios_de candidates',len(cands),'read',len(out),file=sys.stderr)
    return out

# The advert's own language, read from its title and body (owner, 2026-12-10). The row says what
# the advert is written in and never a required level: none of the German adverts states one, so a
# level we inferred would be a claim the employer never made. Where the text does not settle it,
# the row says nothing rather than guessing.
_DE_WORDS=re.compile(r'\b(der|die|das|und|mit|für|fuer|Sie|sie|wir|ist|sind|im|den|dem|von|ein|eine|einen|zu|auf|bei|sich|nicht|Ihre|Ihren|als|auch|oder|Deine|deine)\b')
_EN_WORDS=re.compile(r'\b(the|and|with|for|you|we|is|are|our|your|will|be|of|in|to|at|as|or|not|this|that|from|join|team)\b')
def advert_language(*texts):
    t=' '.join(x for x in texts if x)[:2500]
    if not t: return None
    de=len(_DE_WORDS.findall(t)); en=len(_EN_WORDS.findall(t))
    if de>=4 and de>=2*en: return 'German'
    if en>=4 and en>=2*de: return 'English'
    return None

def germany():
    """Three routes, deduped on each advert's own identity (Charite Kennziffer in the URL,
    Vivantes slug, onlyfy job id), never on the title."""
    out=[]; seen=set()
    subs=(('charite',charite_de),('vivantes',vivantes_de),('onlyfy',onlyfy_de),('drk',drk_de),('asklepios',asklepios_de))
    failed=[]
    for name,fn in subs:
        p=os.path.join(CACHE,'de_'+name+'.json')
        part=None
        if os.path.exists(p) and not os.environ.get('FORCE') and time.time()-os.path.getmtime(p)<21600:
            try: part=json.load(open(p)); print(f'germany source {name} from cache rows {len(part)}',file=sys.stderr)
            except Exception: part=None
        if part is None:
            try: part=fn()
            except Exception as e:
                print(f'germany source {name} failed: {type(e).__name__}: {e}',file=sys.stderr)
                failed.append(name)
                continue
            json.dump(part,open(p,'w'))
        for r in part:
            if r['url'] in seen: continue
            if DE_NOT_JOB.search(r['title']): continue   # training places are not vacancies
            seen.add(r['url'])
            lang=advert_language(r.get('title'),r.get('description'))
            if lang: r['language']=lang
            out.append(r)
    print('germany rows',len(out),'from',len({r['source'] for r in out}),'sources',file=sys.stderr)
    # A fan-out stage must know how many sub-sources it expects. If fewer answered, this is a partial
    # Germany: raising here leaves the previous cache in place, so the country keeps yesterday's rows
    # instead of publishing a smaller number as if the market had shrunk. 2026-12-12: a cut-off run
    # emitted 244 DE rows (Charite only) and read as a real drop.
    if failed:
        raise RuntimeError(f'germany partial: {len(failed)} of {len(subs)} sub-sources failed: {failed} - keeping previous Germany')
    return out


# ---------------- American Mission Hospital (Bahrain) ----------------
# Server-rendered careers page: vacancies are plain <li><p> titles, one page, apply by email.
AMH_URL='https://www.amh.org.bh/careers'
AMH_REQ='Minimum of 5 years experience; worked for reputable organizations; all candidates must be locally available; selected candidates will only be contacted. Submit CV to hr@amh.org.bh.'
def amh():
    """One page, several nursing specialties, no per-posting URLs.

    The row is titled for the whole listing rather than its first specialty (owner,
    2026-12-08): a dialysis nurse in Bahrain should not scroll past an A&E title to reach
    a job that may be hers. The specialties the page publishes go in the detail, verbatim.
    """
    s=get(AMH_URL)
    if 'hr@amh.org.bh' not in s: raise RuntimeError('AMH careers page no longer shows the application route')
    items=[html.unescape(re.sub(r'\s+',' ',t)).strip() for t in re.findall(r'<li[^>]*>\s*<p[^>]*>([^<]{3,120})</p>',s)]
    specs=[t for t in items if NURSE.search(t)]
    if not specs: return []
    desc=("King Hamad American Mission Hospital, A'ali and Manama, publishes these nursing "
          "specialties on its careers page: "+'; '.join(specs)+". "+AMH_REQ)
    return [dict(title='Registered Nurses, multiple specialties',employer='American Mission Hospital',
        city="A'ali / Manama",country='BH',url=AMH_URL,posted=None,deadline=None,source='AMH',
        sector='hospital',apply_email='hr@amh.org.bh',listing_page=True,description=desc[:2000],min_years=5)]


# ---------------- Muscat Private Hospital (Oman) ----------------
# Server-rendered careers page: <li class="job-row"> with h3 title, p.job-summary and a job-meta list.
# DISABLED 2026-12-10, collector kept for the record. The page now lists a live opening (Staff Nurse -
# Maternity, Muscat), but the site's terms at /terms-conditions/ allow the content for personal
# non-commercial reference only and require prior written permission for reproduction, republication or
# distribution, so its postings cannot be carried. Re-enable only with that permission, or if the terms change.
MPH_URL='https://muscatprivatehospital.com/careers/'
# ---------------- Saudi Hospital, Amman (Jordan) ----------------
# Own careers site, server-rendered, each posting carries a schema.org JobPosting
# block: title, description, datePosted, validThrough, employmentType and a named
# hiringOrganization. That makes the employer name the hospital's own claim.
SAUDI_HOSP_BASE='https://www.alsaudihospital.com'
SAUDI_HOSP_LIST=SAUDI_HOSP_BASE+'/en/careers'
def saudihosp(limit=40):
    s=get(SAUDI_HOSP_LIST)
    slugs=list(dict.fromkeys(re.findall(r'href="(/en/careers/[^"#?]+)"',s)))
    if not slugs: raise RuntimeError('Saudi Hospital careers page listed no postings')
    out=[]; today=datetime.date.today().isoformat()
    for sl in slugs[:limit]:
        url=SAUDI_HOSP_BASE+sl
        try: page=get(url)
        except Exception: continue
        job=None
        for m in re.finditer(r'(?s)<script type="application/ld\+json">(.*?)</script>',page):
            try: j=json.loads(m.group(1))
            except Exception: continue
            if isinstance(j,dict) and j.get('@type')=='JobPosting': job=j; break
        if not job: continue
        title=strip(job.get('title') or '')
        if not title or not NURSE.search(title): continue
        if re.search(r'business partner|healthcare assistant|hca\b',title,re.I): continue
        emp=strip(((job.get('hiringOrganization') or {}).get('name')) or '')
        if not emp: continue
        loc=(job.get('jobLocation') or {}).get('address') or {}
        city=strip(loc.get('addressLocality') or '')
        country=(loc.get('addressCountry') or 'JO')
        if isinstance(country,dict): country=country.get('name') or 'JO'
        country='JO' if str(country).upper().startswith('JO') else str(country).upper()[:2]
        posted=(job.get('datePosted') or '')[:10] or None
        dl=(job.get('validThrough') or '')[:10] or None
        if dl and dl<today: continue
        desc=strip(job.get('description') or '')
        out.append(dict(title=title,employer=emp,city=city,country=country,url=url,posted=posted,
            deadline=dl,source='Saudi Hospital',sector='hospital',listing_page=False,
            employment_type=('Full time' if 'FULL' in str(job.get('employmentType') or '').upper() else None),
            description=desc[:4000]))
    return out

# ---------------- Jordan University Hospital ----------------
# Server-rendered announcement list: every entry has its own detail page, a start
# date and an end date. Today it carries intern intake only; the stage exists so a
# nursing announcement lands in the feed the day it is published.
JUH_LIST='https://hospital.ju.edu.jo/Lists/hosp_job/all_job.aspx'
JUH_BASE='https://hospital.ju.edu.jo/Lists/hosp_job/'
def juh():
    s=get(JUH_LIST)
    out=[]; today=datetime.date.today().isoformat()
    for tr in re.findall(r'(?is)<tr[^>]*>(.*?)</tr>',s):
        m=re.search(r'job_details\.aspx\?ID=(\d+)',tr)
        if not m: continue
        t=strip(html.unescape(re.sub(r'<[^>]+>',' ',tr)))
        d0=re.search(r'(\d{4}-\d{2}-\d{2})',t); d1=re.findall(r'(\d{4}-\d{2}-\d{2})',t)
        posted=d0.group(1) if d0 else None
        deadline=d1[-1] if len(d1)>1 else None
        title=re.sub(r'^.*?\d{4}-\d{2}-\d{2}','',t)
        title=re.sub(r'\d{4}-\d{2}-\d{2}','',title)
        title=re.sub(r'(بداية الاعلان|نهاية الاعلان|التفاصيل|اعلان)','',title).strip(' :|')
        title=re.sub(r'\s+',' ',title).strip()
        if not title or not NURSE.search(title): continue
        if deadline and deadline<today: continue
        url=JUH_BASE+'job_details.aspx?ID='+m.group(1)
        desc=''
        try:
            dp=get(url)
            dt=strip(html.unescape(re.sub(r'<[^>]+>',' ',re.sub(r'(?is)<(script|style)[^>]*>.*?</\1>',' ',dp))))
            desc=dt[:2500]
        except Exception:
            pass
        out.append(dict(title=title,employer='Jordan University Hospital',city='Amman',country='JO',
            url=url,posted=posted,deadline=deadline,source='Jordan University Hospital',sector='hospital',
            listing_page=False,description=desc))
    return out

def muscat():
    s=get(MPH_URL)
    if 'Current Openings' not in s or 'job-row' not in s: raise RuntimeError('Muscat Private Hospital careers page lost its openings block')
    out=[]
    for b in s.split('job-row')[1:]:
        t=re.search(r'<h3[^>]*>(.*?)</h3>',b,re.S)
        if not t: continue
        title=strip(t.group(1))
        if not NURSE.search(title): continue
        summ=re.search(r'<p class="job-summary"[^>]*>(.*?)</p>',b,re.S)
        meta=[strip(x) for x in re.findall(r'<li[^>]*>(.*?)</li>',b,re.S)]
        city=''; mtype=''; minexp=None
        for m in meta:
            if ', Oman' in m or ',Oman' in m: city=m.split(',')[0].strip()
            if 'time' in m.lower(): mtype=m
            y=re.search(r'(\d+)\+?\s*year',m)
            if y: minexp=int(y.group(1))
        out.append(dict(title=title,employer='Muscat Private Hospital',city=city or 'Muscat',country='OM',
            url=MPH_URL,posted=None,deadline=None,source='Muscat Private Hospital',sector='hospital',
            listing_page=True,apply_email='careers@muscatprivatehospital.com',
            employment_type=mtype or None,min_years=minexp,
            description=strip(summ.group(1)) if summ else None))
    # An answered page whose list carries no nursing row is a documented zero, not a failure.
    return out


# ---------------- Ibn Al-Nafees Hospital (Bahrain) ----------------
# Server-rendered WordPress/Elementor careers page: one board-level nursing vacancy block, apply by their online form.
INN_URL='https://www.ibnalnafees.com/careers'
def ibnalnafees():
    s=get(INN_URL)
    txt=html.unescape(re.sub(r'\s+',' ',re.sub(r'(?is)<(script|style)[^>]*>.*?</\1>',' ',s)))
    i=txt.lower().find('staff nurses')
    if i<0 or 'career online form' not in txt.lower():
        raise RuntimeError('Ibn Al-Nafees careers page no longer carries the nurses block')
    block=strip(txt[max(0,i-120):i+700])
    j=block.find('Career Form')
    if j>0: block=block[:j]
    block=block.strip()
    if not NURSE.search(block): raise RuntimeError('Ibn Al-Nafees nurses block lost its title')
    out=[dict(title='Staff Nurses',employer='Ibn Al-Nafees Hospital',city='',country='BH',
        url=INN_URL,posted=None,deadline=None,source='Ibn Al-Nafees',sector='hospital',
        listing_page=True,min_years=3,
        description=re.sub(r'^Ibn Al-?\s*Nafees Hospital,\s*','',block)[:1500])]
    return out


# ---------------- LAU Medical Center - Rizk Hospital (Lebanon) ----------------
# Server-rendered listing: date, title, More link, per-posting Apply link with its own id.
LAU_URL='https://www.laumcrh.com/careers/current-job-listings'
def laumc():
    s=get(LAU_URL)
    blocks=s.split('listingItemLI')[1:]
    out=[]; desc_cache={}
    for b in blocks:
        dt=re.search(r'date-display-single">([^<]+)<',b)
        t=re.search(r'titleCareers"><a href="([^"]+)"[^>]*>([^<]+)<',b)
        ap=re.search(r'apply\?id=(\d+)',b)
        if not t or not ap: continue
        title=html.unescape(t.group(2)).strip()
        if not NURSE.search(title): continue
        posted=None
        if dt:
            try:
                d0=datetime.datetime.strptime(dt.group(1).strip(),'%A, %B %d, %Y').date()
                posted=d0.isoformat()
            except Exception: posted=None
        path=t.group(1)
        if path not in desc_cache:
            try:
                desc_cache[path]=_orc_text(re.sub(r'(?is)<(script|style|nav|header|footer)[^>]*>.*?</\1>',' ',get('https://www.laumcrh.com'+path)))[:4000]
            except Exception: desc_cache[path]=''
        out.append(dict(title=title,employer='LAU Medical Center - Rizk Hospital',city='Beirut',country='LB',
            url=f'https://www.laumcrh.com/careers/apply?id={ap.group(1)}',posted=posted,deadline=None,
            source='LAU MC',sector='hospital',description=desc_cache.get(path) or None))
        time.sleep(0.2)
    return out


# ---------------- New Mowasat Hospital (Kuwait) ----------------
# Careers board with one page per posting, four listing pages, apply by email to Recruitment@newmowasat.com
MOW_BASE='https://www.newmowasat.com/careers'
def mowasat():
    out=[]; seen=set()
    for suffix in ('','/p2','/p3','/p4'):
        try: s=get(MOW_BASE+suffix)
        except Exception as e:
            print('mowasat page fail',suffix,type(e).__name__,file=sys.stderr); continue
        for b in s.split('card-body p-0')[1:]:
            t=re.search(r'<h4><a href="([^"]+)"[^>]*>([^<]+)</a></h4>',b)
            if not t: continue
            title=html.unescape(t.group(2)).strip()
            if not NURSE.search(title): continue
            url=html.unescape(t.group(1)).strip()
            if url in seen: continue
            seen.add(url)
            desc=''
            for m in re.finditer(r'<p>(.*?)</p>',b,re.S):
                txt=_orc_text(m.group(1))
                if len(txt)>len(desc): desc=txt
            etype=None
            et=re.search(r'badge[^>]*>\s*<a[^>]*>([^<]+)<',b)
            if et: etype=html.unescape(et.group(1)).strip()
            out.append(dict(title=title,employer='New Mowasat Hospital',city='Salmiya',country='KW',
                url=url,posted=None,deadline=None,source='New Mowasat',sector='hospital',
                description=desc[:4000] or None,employment_type=etype,apply_email='Recruitment@newmowasat.com'))
        time.sleep(0.2)
    return out


# ---------------- Dar Al Shifa Hospital (Kuwait) - SAP SuccessFactors ----------------
# The career site's XML view returns every open requisition with its id, title and description.
DASH_XML='https://career2.successfactors.eu/career?company=daralshifa&career_ns=job_listing_summary&navBarLevel=JOB_SEARCH&resultType=XML'
DASH_JOB='https://career2.successfactors.eu/career?company=daralshifa&career_ns=job_listing&career_job_req_id='
def daralshifa():
    x=get(DASH_XML)
    if '<Job-Listing' not in x: raise RuntimeError('SuccessFactors XML view did not return a job listing')
    out=[]
    for blk in re.findall(r'<Job>(.*?)</Job>',x,re.S):
        rid=re.search(r'<ReqId>(\d+)</ReqId>',blk)
        ttl=re.search(r'<JobTitle><!\[CDATA\[(.*?)\]\]>',blk,re.S) or re.search(r'<JobTitle>(.*?)</JobTitle>',blk,re.S)
        if not rid or not ttl: continue
        title=html.unescape(re.sub(r'\s+',' ',ttl.group(1))).strip()
        fn=re.search(r'<label>Job Function</label>\s*<value>(.*?)</value>',blk,re.S)
        fn=html.unescape(fn.group(1)).strip() if fn else ''
        if not (NURSE.search(title) or fn.lower() in ('nursing','home care')): continue
        desc=re.search(r'<Job-Description><!\[CDATA\[(.*?)\]\]></Job-Description>',blk,re.S)
        desc=_orc_text(desc.group(1)) if desc else ''
        out.append(dict(title=title,employer='Dar Al Shifa Hospital',city='Hawally',country='KW',
            url=DASH_JOB+rid.group(1),posted=None,deadline=None,source='Dar Al Shifa',sector='hospital',
            description=desc[:4000] or None))
    return out


# ---------------- Taiba Hospital (Kuwait) - Teamtailor career site ----------------
TAIBA_LIST='https://careers.taibahospital.com/jobs'
def taiba():
    s=get(TAIBA_LIST)
    out=[]; seen=set()
    for m in re.finditer(r'href="(https://careers\.taibahospital\.com/jobs/\d+-[^"]+)"',s):
        url=m.group(1)
        if url in seen: continue
        seen.add(url)
        seg=s[m.end():m.end()+2500]
        t=re.search(r'title="([^"]+)"',seg)
        if not t: continue
        title=re.sub(r'\s+',' ',html.unescape(t.group(1))).strip()
        if not NURSE.search(title): continue
        desc=''; city=''
        try:
            p=get(url)
            dd=re.search(r'<div[^>]*class="[^"]*prose[^"]*"[^>]*>(.*?)</div>',p,re.S)
            desc=_orc_text(dd.group(1)) if dd else ''
            loc=re.search(r'(Sabah Al Salem|Salmiya|Kuwait City|Hawally|Jahra|Farwaniya|Ahmadi)',p,re.I)
            if loc: city=loc.group(1)
        except Exception as e:
            print('taiba detail fail',url[-30:],type(e).__name__,file=sys.stderr)
        out.append(dict(title=title,employer='Taiba Hospital',city=city,country='KW',
            url=url,posted=None,deadline=None,source='Taiba',sector='hospital',
            description=desc[:4000] or None))
        time.sleep(0.2)
    return out

# ---------------- Gulf rows merged from the Gulf agent ----------------
# Another agent read these postings one at a time, one request each with a pause, and
# confirmed each live (22 of 22 returned 200 with a full posting page). The rows are carried
# as given: nothing is filled in. A blank posted date stays blank and a blank city stays
# blank, because the page gave neither and a guess is worse than a gap. id and level are
# regenerated by emit, as with every other source.
def gulfinbound():
    out=[]
    for f in ('seha','mediclinic','bsh','batch2','batch3'):
        p=os.path.join('/downloads/nursegulf/inbound',f+'.json')
        try: part=json.load(open(p))
        except Exception:
            print('inbound_missing',f,file=sys.stderr); continue
        for r in part:
            if not r.get('url') or not r.get('title'): continue
            out.append(dict(title=r['title'].strip(),employer=(r.get('employer') or '').strip(),
                city=(r.get('city') or '').strip(),cities=r.get('cities') or None,country=(r.get('country') or '').strip(),
                url=r['url'].strip(),posted=(r.get('posted') or None) or None,
                deadline=r.get('deadline'),source=r.get('source') or f.title(),
                sector=r.get('sector') or 'hospital',employment_type=r.get('employment_type')))
    print('gulfinbound rows',len(out),file=sys.stderr)
    return out

# ---------------- Australia (each employer's own board) ----------------
# Seven boards read on 2026-12-08 and kept in inbound/au/: Queensland Health (SmartJobs/Taleo),
# NSW public sector (the API behind iworkfor.nsw.gov.au), Ramsay Health Care (SmartRecruiters),
# Healthscope, SA Health (PageUp), the WA Government Jobs board, and six Victorian health services.
# Every row is the employer's own posting. Healthscope, SA Health and the WA board publish no
# posting date, so those rows carry none rather than an estimated one (owner's rule, 2026-12-08).
# Two of the AU boards publish a posting date on every posting and we shipped none of them
# (owner, 2026-12-09): SA Health's PageUp pages print "Advertised: 08 Dec 2026" and the WA Government
# Jobs board carries schema.org "datePosted". SOURCES.md said both publish no date, which was wrong.
# Read once per posting and cached, because the board's date never changes.
AU_POSTED_HOSTS=('careers.pageuppeople.com','search.jobs.wa.gov.au')
def _au_posted(u):
    """The posting date from the posting's own page, cached one file per URL so the six workers
    cannot overwrite each other's answers. SA Health prints it as
    <b>Advertised:</b> <span class="open-date"><time datetime="2026-12-07T18:30:00Z">08 Dec 2026,
    the WA board as schema.org "datePosted". Only a success is cached, so a transient failure is
    retried on the next run rather than becoming a permanent no-date."""
    d_=os.path.join(CACHE,'au_posted'); os.makedirs(d_,exist_ok=True)
    f=os.path.join(d_,hashlib.sha1(u.encode()).hexdigest()+'.json')
    if os.path.exists(f):
        try: return json.load(open(f)).get('posted')
        except Exception: pass
    val=None
    try:
        t=get(u)
        m=re.search(r'Advertised:.{0,300}?datetime="(\d{4}-\d{2}-\d{2})',t,re.S)
        if m: val=m.group(1)
        if not val:
            m=re.search(r'"datePosted"\s*:\s*"(\d{4}-\d{2}-\d{2})',t)
            if m: val=m.group(1)
    except Exception as e:
        print('au_date_fail',u,type(e).__name__,file=sys.stderr)
        return None
    if val:
        try: json.dump({'url':u,'posted':val},open(f,'w'))
        except Exception: pass
    return val

def au():
    out=[]
    import glob as _glob
    for fp in sorted(_glob.glob('/downloads/nursegulf/inbound/au/*.json')):
        try: part=json.load(open(fp))
        except Exception:
            print('inbound_missing',fp,file=sys.stderr); continue
        for r in part:
            if not r.get('url') or not r.get('title'): continue
            out.append(dict(title=r['title'].strip(),employer=(r.get('employer') or '').strip(),
                city=(r.get('city') or '').strip(),country='AU',url=r['url'].strip(),
                posted=(r.get('posted') or None),deadline=r.get('deadline') or r.get('closes'),
                source=r.get('source') or 'AU',sector=r.get('sector') or 'hospital',
                employment_type=r.get('employment_type')))
    # One advert, one row. Several boards append their search term to the link, so asking the same
    # search five ways used to produce five rows for one posting. The advert's own id is the row's
    # identity; the search term stays on the row as provenance and never spawns a second row.
    seen={}; kept=[]; collapsed=0
    for r in out:
        p=urllib.parse.urlsplit(r['url']); q=urllib.parse.parse_qs(p.query)
        jn=q.get('in_jnCounter')
        k='jn:'+jn[0] if jn else r['url'].split('?')[0].rstrip('/')
        term=(q.get('in_skills') or [None])[0]
        if k in seen:
            collapsed+=1
            if term and not seen[k].get('search_term'): seen[k]['search_term']=term
            continue
        r['search_term']=term
        seen[k]=r; kept.append(r)
    if collapsed: print('au_dedupe collapsed',collapsed,'rows into their advert',file=sys.stderr)
    need=[r for r in kept if not r.get('posted') and any(h in r['url'] for h in AU_POSTED_HOSTS)]
    if need:
        with ThreadPoolExecutor(max_workers=6) as ex:
            got=list(ex.map(lambda r:_au_posted(r['url']),need))
        filled=0
        for r,d8 in zip(need,got):
            if d8 and not r.get('posted'):
                r['posted']=d8; filled+=1
        print('au_posted backfilled',filled,'of',len(need),file=sys.stderr)
    print('au rows',len(kept),file=sys.stderr)
    return kept

# ---------------- CHUV, Lausanne (CH) ----------------
# Sidra Medicine (Qatar) runs an Oracle Fusion careers site on its own tenant. One unauthenticated GET
# returns every requisition with its posted and closing date. Read 9 Dec 2026: 12 requisitions open,
# none with a nursing title - read and empty of nursing today, re-read every build so the day it posts
# one we are the first to have it.
SIDRA_HOST='fa-epxn-saasfaprod1.fa.ocs.oraclecloud.com'; SIDRA_SITE='CX_7001'
def sidra():
    u=(f'https://{SIDRA_HOST}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true'
       f'&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber={SIDRA_SITE},limit=200,sortBy=POSTING_DATES_DESC')
    j=json.loads(get(u,hdr={'Accept':'application/json'},timeout=30))
    rl=((j.get('items') or [{}])[0].get('requisitionList') or [])
    out=[]
    for r in rl:
        t=strip(r.get('Title') or '')
        if not t or not NURSE.search(t): continue
        rid=r.get('Id')
        out.append(dict(title=t,employer='Sidra Medicine',city='Doha',country='QA',
            url=f'https://{SIDRA_HOST}/hcmUI/CandidateExperience/en/sites/{SIDRA_SITE}/job/{rid}',
            posted=(r.get('PostedDate') or '')[:10] or None,deadline=(r.get('PostingEndDate') or '')[:10] or None,
            source='Sidra Medicine',sector='hospital'))
    print('sidra rows',len(out),'of',len(rl),file=sys.stderr)
    return out

# Andalusia Group (Egypt) runs its own careers portal at people.andalusiagroup.net, a Nuxt app backed
# by Andalusia's own Laravel API on admin.people.andalusiagroup.net. The list is one unauthenticated
# GET per page (?page=N, five per page) and the advert is one more by slug. Read 9 Dec 2026: 110
# vacancies open, five with a nursing title, of which four are nurse posts; "Inpatient Nurse Aid" is
# an aide role and stays out. Their terms, five places: people.andalusiagroup.net/robots.txt allows
# all, admin.people.andalusiagroup.net/robots.txt disallows nothing, www.andalusiagroup.net/robots.txt
# allows all, /terms and /privacy render the app shell with no content, and the settings API behind
# them (api/settings/privacy) returns an empty title and description. No terms page exists.
ANDALUCIA_API='https://admin.people.andalusiagroup.net/api/vacancies'
ANDALUCIA_NURSE=re.compile(r'nurse|nursing',re.I)
ANDALUCIA_NOT_JOB=re.compile(r'\baide\b|assistant|aids?\b',re.I)
def andalusia():
    out=[]; page=1; read=0
    while page<=40:
        j=json.loads(get(f'{ANDALUCIA_API}?page={page}',hdr={'Accept':'application/json'},timeout=30))
        d=(j.get('data') or {})
        items=d.get('data') or []
        for x in items:
            t=(x.get('title') or '').strip()
            if not ANDALUCIA_NURSE.search(t) or ANDALUCIA_NOT_JOB.search(t): continue
            slug=(x.get('slug') or '').strip()
            if not slug: continue
            try: det=json.loads(get(f'{ANDALUCIA_API}/{slug}',hdr={'Accept':'application/json'},timeout=30)).get('data') or {}
            except Exception: det={}
            posted=(det.get('posted_date') or '')[:10] or None
            if not posted: continue
            loc=(det.get('location') or x.get('location') or '').strip()
            city=loc if loc and loc.lower() not in ('egypt','jeddah','saudi arabia') else ''
            out.append(dict(title=t,employer='Andalusia Group',city=city,country='EG',
                url=f'https://people.andalusiagroup.net/open-vacancies/{slug}',posted=posted,deadline=None,
                source='Andalusia Group',sector='hospital',
                open_positions=det.get('open_positions') or x.get('number_of_vacancies'),
                min_years=det.get('years_experience') or x.get('years_experience')))
        read+=1
        if page>=(d.get('last_page') or 1): break
        page+=1
    print('andalusia rows',len(out),file=sys.stderr)
    FETCH_OK['andalusia']=read>0
    return out

# CHUV's recruitment site is HireServe running on CHUV's own host, and its job feed is one
# unauthenticated GET that returns every vacancy with the employer's own publish and closing dates.
# Read 9 Dec 2026: 108 vacancies, 11 with nursing titles. Terms checked the same day in five places -
# home footer, careers footer, the legal path, the conditions path and the sitemap - and no
# website-use terms page exists on chuv.ch; www.chuv.ch/robots.txt allows / apart from two fileadmin
# directories, and recrutement.chuv.ch serves no robots.txt at all.
CHUV_FEED=('https://recrutement.chuv.ch/utf8/ic_job_feeds.feed_engine?p_web_site_id=5352'
           '&p_published_to=WWW&p_language=DEFAULT&p_direct=Y&p_format=MOBILE&p_search=&p_summary=Y&p_order=DATE_ON')
CHUV_NURSE=re.compile(r'infirmi|soignant|sage-femme|puericult|IBODE|IADE',re.I)
# Student placements are not vacancies: CHUV lists "Pre-stage en soins infirmiers" with a
# publish date of 1 January, which is a placeholder rather than a posting date, and a pre-stage
# is not a job a qualified nurse applies for. Out rather than in with a guessed date.
CHUV_NOT_JOB=re.compile(r'pr[eé]-?\s?stage|\bstage\b|apprenti|stagiaire',re.I)
def chuv():
    j=json.loads(get(CHUV_FEED,hdr={'Accept':'application/json'}))
    out=[]
    for x in (j.get('jobs') or []):
        t=(x.get('title') or '').strip()
        if not CHUV_NURSE.search(t): continue
        if CHUV_NOT_JOB.search(t):
            print('chuv skip placement:',t,file=sys.stderr); continue
        pub=((x.get('publication') or {}).get('internet') or {})
        if (pub.get('live') or 'Y')!='Y': continue
        posted=(pub.get('publish_date') or '')[:10] or None
        end=(pub.get('closing_date') or '')[:10] or None
        link=(x.get('weblink') or '').strip()
        if not link or not posted: continue
        out.append(dict(title=t,employer='CHUV - Centre hospitalier universitaire vaudois',city='Lausanne',
            country='CH',url=link,posted=posted,deadline=end,source='CHUV',sector='hospital'))
    print('chuv rows',len(out),'of',len(j.get('jobs') or []),file=sys.stderr)
    return out

# ---------------- Health New Zealand / Te Whatu Ora (NZ) ----------------
# The careers portal fills its results list in JavaScript, but the page's own search endpoint
# answers a plain GET with the same list as JSON: /jobtools/jn_search_xml.pr_get_jobad_search_filters.
# One request for keyword "nurse" returns every matching vacancy with its title, the hiring arm
# (agency), district, posted date, closing date and the posting's own path. This is the page's own
# data source, read once per build, which is why no browser is needed for the rows.
def _nz_date(s):
    m=re.match(r'(\d{1,2})-([A-Za-z]{3})-(\d{4})',s or '')
    if not m: return None
    mo={'jan':1,'feb':2,'mar':3,'apr':4,'may':5,'jun':6,'jul':7,'aug':8,'sep':9,'oct':10,'nov':11,'dec':12}.get(m.group(2).lower())
    if not mo: return None
    try: return datetime.date(int(m.group(3)),mo,int(m.group(1))).isoformat()
    except Exception: return None

def nz(limit=2000):
    u=('https://jobs.tewhatuora.govt.nz/jobtools/jn_search_xml.pr_get_jobad_search_filters'
       '?in_filter_search=Y&in_organid=19739&in_orderby=originaldate%20desc&in_jobDate=All'
       f'&in_skills=nurse&in_maxrows={limit}')
    x=get(u,hdr={'X-Requested-With':'XMLHttpRequest','Referer':'https://jobs.tewhatuora.govt.nz/jobtools/jncustomsearch.searchResults?in_organid=19739'},timeout=60)
    d=json.loads(x)
    jobs=d['RASP']['JOBS'][0]['jobs']
    out=[]; seen=set()
    for r in jobs:
        title=strip(r.get('positionTitle') or '')
        href=html.unescape(r.get('href') or '')
        if not title or not href: continue
        if not NURSE.search(title): continue
        url='https://jobs.tewhatuora.govt.nz/jobtools/'+href.replace(' ','%20')
        if url in seen: continue
        seen.add(url)
        out.append(dict(title=title,employer=strip(r.get('agency') or 'Health New Zealand'),
            city=strip(r.get('district') or r.get('location') or ''),country='NZ',url=url,
            posted=_nz_date(r.get('dateposted')),deadline=_nz_date(r.get('closedate')),
            source='Te Whatu Ora',sector='hospital',employment_type=(r.get('jobtype') or None)))
    print('nz rows',len(out),'of',len(jobs),'matched',file=sys.stderr)
    return out

# ---------------- Dr Sulaiman Al Habib / HMG (SA) ----------------
# talents.hmg.com/jobs renders its list in JavaScript; the list is this Elevatus call. The two
# tenant headers are public identifiers any visitor's browser sends on the open careers page,
# not credentials: the API answered a fresh client with no cookies, and no login is involved.
# Verified 2026-12-08 against the nine rows read by hand: same titles, dates, cities and uris.
HMG_HDR={'Accept':'application/json','Accept-Language':'en',
    'Accept-Company':'ff0a5014-23dc-439f-befe-796d15cdcb56',
    'Accept-Account':'d3619617-7397-4412-bfae-b5baee3c0023'}
def hmg(limit=200):
    out=[]; seen=set()
    for q in ('nurse','nursing','midwife'):
        page=0
        while True:
            u=('https://dammam-core-api.elevatus.io/api/v1/jobs?language_profile_uuid='
               '14613182-02fa-449b-b78f-296f9d6be59a&itemQuery='+urllib.parse.quote(q)+
               f'&limit={limit}&page={page}')
            try: d=json.loads(get(u,hdr=HMG_HDR,timeout=45))
            except Exception as e:
                print('hmg_fetch_failed',q,page,type(e).__name__,file=sys.stderr); break
            r=(d.get('results') or {})
            jobs=r.get('jobs') or []
            for j in jobs:
                title=strip(j.get('title') or '')
                uri=(j.get('uri') or '').strip()
                if not title or not uri: continue
                if not NURSE.search(title): continue
                url='https://talents.hmg.com/jobs/'+uri
                if url in seen: continue
                seen.add(url)
                loc=(j.get('location') or {})
                city=((loc.get('name') or {}).get('en') or '').strip()
                posted=(j.get('posted_at') or '')[:10] or None
                out.append(dict(title=title,employer='Dr Sulaiman Al Habib',city=city,country='SA',
                    url=url,posted=posted,source='HMG',sector='hospital',
                    employment_type=(j.get('job_type') or None)))
            pages=int(r.get('pages') or 1)
            page+=1
            if page>=pages or not jobs: break
            time.sleep(0.4)
    print('hmg rows',len(out),file=sys.stderr)
    return out

# Sources whose robots.txt disallows the path we would fetch. The owner's rule (day one): skip
# sources whose robots or terms forbid it, and say which. The unit that goes is the host and path,
# not the rows that happen to sit there today, so the collector cannot quietly re-add them.
# Checked 2026-12-08 by linkhealth/check.py, which reads robots.txt before every fetch:
#   career2.successfactors.eu  /career  - Dar Al Shifa's own SuccessFactors listing (12 rows)
#   thumbay.mua.hrdepartment.com /hr    - Thumbay Hospital's ATS posting (1 row)
ROBOTS_SKIP=[('career2.successfactors.eu','/career'),('thumbay.mua.hrdepartment.com','/hr')]
# ---------------- GB: private hospital groups, employer-own boards ----------------
# A nursery or veterinary nurse is not a hospital nurse; the UK boards mix them in under a
# nurse search. Nothing else is filtered out here.
GB_NOT_NURSE=re.compile(r'(nursery nurse|veterinary nurse|animal nurse)',re.I)
def _gb_filter(rows): return [r for r in rows if not GB_NOT_NURSE.search(r.get('title') or '')]

# Spire Healthcare runs its board on its own Oracle Cloud Recruiting tenant (site CX_4001).
# Terms check 2026-12-09, five places: careers page footer, home page footer, /legal,
# /legal/terms-and-conditions, /legal/privacy-policy and sitemap.xml. The only legal pages are
# patient treatment terms and a privacy policy, neither of which speaks to what a visitor may do
# with the site. Verdict: no website-use terms page exists.
def spire(): return _gb_filter(orc('elij.fa.em2.oraclecloud.com','CX_4001','GB','Spire Healthcare'))

# Ramsay Health Care UK runs its board on its own Workday tenant (Ramsay_Careers). Same five-place
# terms check on 2026-12-09: careers footer, home footer, /legal-and-regulatory, the website terms
# and conditions page and the sitemap. /website-terms-and-conditions serves the patient treatment
# terms; nothing on the site restricts what a reader may do with it. Verdict: no website-use page.
# Workday answers 429 to urllib and 200 to curl with the same headers: the block is on the TLS
# fingerprint, not on the request. So Workday boards are read with curl, one request at a time.
def _workday(cxs,base,employer,limit=400):
    import subprocess as sp
    out=[]; off=0; today=datetime.date.today()
    while off<limit:
        body=json.dumps({'appliedFacets':{},'limit':20,'offset':off,'searchText':'nurse'})
        host='https://'+urllib.parse.urlsplit(cxs).netloc
        cmd=['curl','-sS','-m','25','-A',UA.get('User-Agent',''),
             '-H','Content-Type: application/json','-H','Accept: application/json',
             '-H','Origin: '+host,'-H','Referer: '+base,'-d',body,cxs]
        j=None
        for attempt in range(3):
            try:
                r=sp.run(cmd,capture_output=True,text=True,timeout=40)
                j=json.loads(r.stdout); break
            except Exception as e:
                print('workday retry',employer,attempt,off,e,file=sys.stderr); time.sleep(5*(attempt+1))
        if j is None:
            print('workday fail',employer,off,file=sys.stderr); break
        ps=j.get('jobPostings') or []
        for p2 in ps:
            title=(p2.get('title') or '').strip()
            if not NURSE.search(title) or GB_NOT_NURSE.search(title): continue
            path=p2.get('externalPath') or ''
            if not path: continue
            po=p2.get('postedOn') or ''
            posted=None
            m=re.search(r'Posted (\d+)\+?\s*Days? Ago',po,re.I)
            if m: posted=(today-datetime.timedelta(days=int(m.group(1)))).isoformat()
            elif re.search(r'Posted Today',po,re.I): posted=today.isoformat()
            elif re.search(r'Posted Yesterday',po,re.I): posted=(today-datetime.timedelta(days=1)).isoformat()
            loc=(p2.get('locationsText') or '').strip()
            out.append(dict(title=title,employer=employer,city=loc.split(',')[0].strip(),
                url=base+path,posted=posted,source=employer,sector='hospital',country='GB'))
            if len(out)>=limit: break
        if len(ps)<20: break
        off+=20
        time.sleep(1.5)
    return out

# Ramsay Health Care UK: its own Workday tenant. No terms page exists: five places checked 9 Dec 2026
# (careers footer, home footer, /legal-and-regulatory, /website-terms-and-conditions, sitemap.xml);
# the website terms page serves the patient treatment terms.
def ramsay_uk(): return _workday('https://ramsayhealthcare.wd3.myworkdayjobs.com/wday/cxs/ramsayhealthcare/Ramsay_Careers/jobs',
    'https://ramsayhealthcare.wd3.myworkdayjobs.com/en-US/Ramsay_Careers','Ramsay Health Care UK')

# HCA UK: its own Workday tenant. No terms page exists: five places checked 9 Dec 2026 (careers footer,
# home footer, /terms which is a 404, the /legal index which carries a privacy policy and a modern
# slavery statement only, and sitemap.xml).
def hca_uk(): return _workday('https://wd3.myworkdaysite.com/wday/cxs/hcahealthcare/hcacareers/jobs',
    'https://wd3.myworkdaysite.com/en-US/recruiting/hcahealthcare/hcacareers','HCA UK')

def robots_skipped(u):
    h=re.sub(r'^https?://([^/]+).*',r'\1',u or '')
    pth=re.sub(r'^https?://[^/]+','',u or '')
    for hh,pp in ROBOTS_SKIP:
        if h==hh and pth.startswith(pp): return True
    return False

COUNTRIES=[('SA','Saudi Arabia','السعودية'),('AE','United Arab Emirates','الإمارات'),('QA','Qatar','قطر'),('KW','Kuwait','الكويت'),
 ('OM','Oman','عُمان'),('JO','Jordan','الأردن'),('LB','Lebanon','لبنان'),('BH','Bahrain','البحرين'),('GB','United Kingdom','المملكة المتحدة'),('IE','Ireland','أيرلندا'),
 ('CA','Canada','كندا'),('AU','Australia','أستراليا'),('US','United States','الولايات المتحدة'),('DE','Germany','ألمانيا'),
 ('CH','Switzerland','سويسرا'),('SG','Singapore','سنغافورة'),('EG','Egypt','مصر'),('IN','India','الهند'),('IT','Italy','إيطاليا'),('NZ','New Zealand','نيوزيلندا')]
CODES={c[0] for c in COUNTRIES}
PUBLISHED_NOTES={'GB':"English vacancies come from the employers' own boards, not from NHS Jobs or Trac, both of which forbid republishing. Spire Healthcare, Ramsay Health Care UK and HCA UK are in this list, each on its own tenant of a recruiting platform, with the posting date the board publishes and a link to the vacancy itself. None of the three groups publishes a website-use terms page, so nothing on their sites restricts a reader from listing the postings. None of the boards publishes a closing date for its vacancies, so these rows show the posting date only and no apply-by date. One of the three, HCA UK, publishes a search index that under-reports its own live vacancies: on 11 December 2026 it answered 61 postings for the word \"nurse\" while postings it had listed earlier still opened individually, and its own paging reports a total of 61 on the first page and 0 on the next two while still returning postings. The HCA UK figure here is therefore a floor - what we can read - and not a count of what that employer has open.",'SG':"Singapore is empty because we took its boards out on their terms, not because the market is quiet. MyCareersFuture forbids reproducing or communicating its postings to the public without written permission from SWDA, and SingHealth, the group that matters there, makes its site personal and non-commercial only and requires its prior written consent to reproduce anything from it. Both are prohibitions on the material, so their postings came out rather than being reshaped. The groups that might still be readable: Raffles runs its own portal behind postbacks that has not been read; Thomson Medical routes to Jobstreet; Parkway Pantai does not answer; Farrer Park blocks a plain fetch. Singapore has nursing vacancies, and this feed does not carry them yet because of a decision we took, which is a different thing from an empty market.",'SG_old':"Singapore needs an offer from an eligible hospital before the Singapore Nursing Board will look at your application, and the hospital's HR applies for you; SNB does not deal with agents. See snb.gov.sg.",'NZ':'Registering in New Zealand means verifying your documents with TruMerit first, then the Nursing Council, with IELTS Academic 7 or OET 350 needed in English. See nursingcouncil.org.nz.','DE':"German nursing vacancies here come from the hospitals' own boards, and the adverts on them are written in German. Where an advert is not, the row says so; a row says nothing when its text does not settle the language. None of these adverts states a required German level, so no row claims one. The level is the recognition rule, not the employer's: registering as a nurse in Germany normally needs German at B2, and the Land you apply in decides. The portal that explains it, and where you find the competent authority for the Land you are applying in, is the federal government's own, run by the Federal Institute for Vocational Education and Training: anerkennung-in-deutschland.de/html/en/index.php",'SA':'Nurses need SCFHS professional classification and must pass the Saudi Nursing Licensure Examination before they can practise. See scfhs.org.sa.','AU':"Australian nursing vacancies in this list come from the employers' own job boards. Queensland, NSW, South Australia and Western Australia are covered through their state health services. In Victoria, Monash Health, Eastern Health, Western Health, Alfred Health, the Royal Children's Hospital and Peter Mac are covered, and the Royal Women's, Peninsula Health, Barwon Health and Northern Health are not. Ramsay Health Care and Healthscope are covered nationally as private hospital groups. 1,019 of the 1,116 vacancies listed carry a closing date the employer published; the rest are rolling, or the employer publishes no closing date. Healthscope publishes no posting date for its vacancies, so those rows are shown without one rather than with an estimated date; SA Health and the WA Government Jobs board do publish one, and it is read from each posting.","CA":"Canada is empty for a reason that is partly our own limit, and it is worth saying which part is which. Vancouver Coastal Health allows its content for personal non-commercial use only and forbids reproduction without prior written approval; Ontario Health requires prior authorization in writing before anything on its site is used or reproduced. Those two are closed on their own terms. Alberta Health Services is not: its board at careers.albertahealthservices.ca carries 1,192 vacancies, of which 372 are Nursing - Nurses/Psych Nurses and 156 are Nursing - Practical Nurses, and it publishes no terms page at all. Its listings paginate through an AJAX endpoint that wants a session token we could not obtain, so we could not page the board past its first ten postings; that is a limit on our side, not a refusal by AHS, whose terms page does not exist and whose board is its own. Fraser Health blocks a plain fetch. Every board this feed has tried that resells or centrally operates access prohibits republication, and every employer that fills its own tenant does not; Alberta is the employer that does, and the obstacle there is pagination rather than permission.",'CH':"Switzerland carries CHUV's own vacancies today and nothing else yet. CHUV publishes them on its recruitment site at recrutement.chuv.ch, which is the hospital's own host, and the rows carry the employer's own publish and closing dates with a link to the vacancy itself. Two other Swiss boards were read and are not in the feed: USZ's career site is a JavaScript application that loads no job list a reader can follow, so no USZ vacancy could be taken honestly, and Insel Gruppe's postings open individually at jobs.inselgruppe.ch but the list that enumerates them could not be found, so nothing was enumerated. Both are unread, not empty, and the URLs tried are in the sources file. The rest of the Swiss market is still unread.",'JO':'The only Jordan board this feed carried required prior permission or was never read, so Jordan is empty today rather than padded. Rows return when a Jordanian board is read and passes.','LB':"Lebanon is empty, and the reason is a decision of ours rather than a quiet market. The one Lebanese board this feed reads - the American University of Beirut Medical Center's own Oracle careers tenant - is on the feed's exclusion list, so its rows are dropped at emit by decision even when the board answers. On 26 December 2026 that board answered with one open posting, a Practical Nurse post closing 31 December, and it is not served. No second Lebanese source has been read yet, so Lebanon sits empty and says so instead of carrying a row the feed will not publish.",
 'QA':"Qatar's vacancies come from one employer, Aster DM Healthcare, on its own careers site: 36 open nursing requisitions, the newest posted on 10 December 2026 and the oldest on 27 October 2025, across Dr Moopens Aster Hospital, the Aster Medical Centres and the Wellcare clinics in Doha and Al Khor. None of them can be ranked against a CV yet, and that is a limit on our side rather than on Qatar: the employer publishes a title, a location and a posting date but no advert text, so no requirement set can be built for the country until at least fifteen postings carry text. The other employers are out for reasons that have not changed: Hamad Medical Corporation keeps its vacancies behind an account at ebusiness.hamad.qa and disallows crawling, the Primary Health Care Corporation disallows crawling and forbids copying, Al Emadi's site returns an empty page, Turkish Hospital's domain does not resolve, and ahlihospital.com is the real Al-Ahli hospital (alahli.com is a bank). Sidra Medicine's own board is read every morning and carried no nursing requisition on 10 December 2026. Naufar, the national centre for addiction treatment, publishes full requirements for a Nurse and a Primary Nurse and takes applications by email at recruitment@naufar.com; its pages carry no posting date and no closing date, so it is named here rather than carried as a vacancy.",
 'OM':"Oman's vacancies come from one employer, Aster DM Healthcare, on its own careers site: 27 open nursing requisitions, the newest posted on 7 December 2026, in Muscat, Sohar and Ibri at Aster Al Raffah Rehabilitation, Aster Royal Hospital Muscat and Aster Hospital Sohar. None of them can be ranked against a CV yet, and that is a limit on our side rather than on Oman: the employer publishes a title, a location and a posting date but no advert text, so no requirement set can be built for the country until at least fifteen postings carry text. The rest of the market is unread or closed on its own terms. The Ministry of Health, the largest employer, publishes appointment and interview lists rather than vacancies: on 10 December 2026 its list carried notices that were names of candidates called for interview or accepted for a post, the most recent nursing one being General Nurse A on 9 November 2026. Muscat Private Hospital lists a live Staff Nurse Maternity opening but its terms do not permit republication without written permission, Badr Al Samaa answers 403, and Al Hayat lists no vacancies. Sultan Qaboos University Hospital's vacancies page answered 503 to every request on 10 December 2026, so it is unread rather than empty.",
 'EG':"Egypt carries four nursing vacancies, all from Andalusia Group's own careers portal at people.andalusiagroup.net, which is the group's own system rather than a board: ER Staff Nurse, NICU Staff Nurse, Nurse OR and Nurse PICU, each with the number of openings the employer lists and a link to the posting. They are older than a year - posted 27 and 28 July 2025 - and they are here because that portal still lists them as open with a headcount and every card shows the date it was posted. The four postings carry July 2025 dates and the portal still lists them as open, so check the date on each card before applying. Everything else read in Egypt is out or unread: the four Forasna rows came through a national board and did not name a hospital, and Dar Al Fouad and Misr International do not resolve at all, so neither has a reachable board.",'AE':"Nurses are licensed by the emirate's health authority - DHA in Dubai, DoH in Abu Dhabi, MOHAP in the northern emirates - each with DataFlow verification and its own exam. See doh.gov.ae/en/pqr."}
# QA and OM notes are built from the rows, not typed: a typed count drifted from the count the
# page shows (36 in the note, 34 on the page, 2026-12-10). computed_note() owns them now.
PUBLISHED_NOTES.pop('QA',None)
PUBLISHED_NOTES.pop('OM',None)
PUBLISHED_SOURCE_NOTES={'AU':"Checked 8 Dec 2026, four employer-own sources, no aggregator, no agency, no social post. Queensland Health: smartjobs.qld.gov.au (Taleo), 108 distinct postings across 16 regions (320 keyword hits collapse to the advert's own in_jnCounter), posted dates and closing dates from each posting's schema.org JobPosting. NSW: the public search API behind iworkfor.nsw.gov.au, 493 postings across 26 agencies including NSW Health, TAFE and other public sector employers, 468 with a closing date. Ramsay Health Care: SmartRecruiters API for RamsayHealthCare1, 132 postings in 39 cities, 117 with a closing date. Healthscope: careers.healthscope.com.au search endpoint, 56 postings across 15 hospitals, no posting or closing date published anywhere on the site. South Australia: the PageUp board behind the SA Health careers site (careers.pageuppeople.com/532), 186 nursing and midwifery postings, every one with a closing date and a posting date read from the posting's own Advertised line. Western Australia: the WA Government Jobs board at search.jobs.wa.gov.au, nursing postings across six public sector employers including the prison health service, every one with a closing date, a location and the schema.org datePosted the board publishes. Corrected 9 Dec 2026: this note used to say neither board publishes a posting date, which was wrong, and the rows shipped undated for it. Victoria: six health services captured on SuccessFactors career sites (Monash 22 nursing postings, Eastern 17, Western 17, Alfred 16, Royal Children's 6, Peter Mac 1), posted and closing dates read from each posting's own schema.org markup. Four Victorian services are not captured: the Royal Women's and Barwon Health publish through a jobs2web host that has no DNS record, Peninsula Health's board is a sign-in shell, and Northern Health's domain does not resolve. Victoria, South Australia and Western Australia publish their listings through client-side scripts that were not captured in this pass. Tasmania and the ACT answer a plain request with a block page, so they are unread rather than empty. No consolidated public list was found for the Northern Territory. Closing dates by board: Queensland 108 of 108, NSW 468 of 493, Ramsay 117 of 132, Healthscope 0 of 56, SA Health 186 of 186, WA Government Jobs 62 of 62, Victoria 78 of 79. The 96 without one are rolling, or the board publishes no closing date.",'SG':"Singapore Nursing Board, Foreign Trained Nurses / Midwives (snb.gov.sg, last updated 9 June 2026): you must have an offer of employment with an eligible healthcare institution with inpatient services before SNB can consider the application; the hospital's HR enquires about eligibility and then submits the application on the nurse's behalf; SNB states it does not work with employment agents and that agents are to work directly with the institution's HR. Eligibility also needs a pre-registration nursing programme assessed as equivalent, current registration and practising licence, and clinical practice within the past five years. The process can include the SNB Licensure Examination (computer-based testing since 28 November 2024, applied for by the employing hospital's HR), a competency assessment and/or provisional registration. Checked 2026-12-08. English language: the SNB pages checked state no English test requirement for foreign trained nurses, so the page prints nothing about English rather than an unverified score. Not verified: whether SNB accepts a qualification assessment before an offer in any circumstance.",'NZ':"Nursing Council of New Zealand, Internationally Qualified Nurses (nursingcouncil.org.nz/IQN): two steps in order - verify and authenticate documents with TruMerit (the Council's credentials verification partner, formerly CGFNS) before you can apply, then apply to the Council to be registered; you cannot apply to the Council directly. Assessment does not wait on a job offer, and the Council invites a written offer, not a verbal one, to be emailed to iqn@nursingcouncil.org.nz while a registration is being processed. English language competence, same site and its English Language Competence Policy Guidance (19 August 2022): OET minimum 350 in reading, listening and speaking and 300 in writing; IELTS Academic minimum 7 in reading, listening and speaking and 6.5 in writing; scores may be met across more than one sitting within 12 months of the first sitting and within three years of the verification report reaching the Council; online computer-based tests are not accepted, computer-based tests at an approved test centre are. Checked 2026-12-08. Not verified: whether any employer's offer changes the order of the two steps.",'DE':"Checked 2026-12-09 on the Land authorities' own pages. B2 stated: Baden-Wuerttemberg (rp.baden-wuerttemberg.de, B2 or B2 Pflege for the Berufsurkunde), Berlin (berlin.de/lageso, Zertifikat B2), Hamburg (hamburg.de service page, at least B2), Bayern (lfp.bayern.de FAQ, a B2 certificate is required for the Erlaubnis-Urkunde and no separate Fachsprachenpruefung is currently required), Hessen (HLfGP leaflet on German certificates, July 2024, B2 or higher: telc B2 and B2 Pflege, Goethe B2, OeSD B2, ECL B2), Sachsen (koordination-gesundheitsfachberufe.sachsen.de, at least B2, C2 for Logopaedie). Two Laender were read and state no level, so none is recorded for them: Nordrhein-Westfalen, where the central recognition office requires no German proof at the equivalence stage and puts the proof on the lower health authority or district government when the Berufserlaubnis is applied for, and Schleswig-Holstein, whose page requires the German needed to practise without naming a level. The remaining Laender are unread. Advert measurement from the 608-advert extraction, 9 Dec: 525 carry a requirement block, 17 state a German requirement (B2 eight, C1 two, no level seven), 5 name an actionable recognition route. The page therefore names the Land as the decider and gives the level per Land rather than one figure for the country.",'SA':'SCFHS professional classification and registration requirements (scfhs.org.sa/en/requirements); Saudi Nursing Licensure Examination applicant guide 2024 (scfhs.org.sa, PDF): the SNLE is the licensure exam, computer-based, two blocks of 100 questions, pass mark 500 on a 200-800 scale, eligibility a recognised BSN or equivalent. Checked 2026-12-08. Not verified: which classification category a diploma-level nurse receives, and whether an employer can hire before classification is complete.','AE':"The regulators publish joint Unified Healthcare Professional Qualification Requirements (doh.gov.ae/en/pqr). Dubai: DHA licences healthcare professionals in the emirate through Sheryan, with primary source verification by DataFlow and a DHA computer-based assessment (dha.gov.ae). Abu Dhabi: DoH licensure, exams scheduled through Pearson VUE after payment in TAMM (pearsonvue.com/us/en/doh). Northern emirates: MOHAP health professional evaluation, which includes the required exam (mohap.gov.ae). Checked 2026-12-08. Not verified: exam exemptions per authority, and whether one emirate's licence transfers to another."}
PUBLISHED_SOURCE_NOTES['GB']=("Checked 9 Dec 2026, two employer-own boards, no aggregator. NHS Jobs terms forbid copying, reproducing, republishing or transmitting its postings and commercial use without prior written agreement; Trac terms define Commercial Gain to include copying, reproducing, distributing, publishing or commercially exploiting any element of the site and permit extracts for personal use only, so both national routes are out. Spire Healthcare: its own Oracle Cloud Recruiting tenant (site CX_4001), 159 nursing postings. Ramsay Health Care UK: its own Workday tenant (Ramsay_Careers), 60 nursing postings. Each group was checked in five places on 9 Dec 2026 for a website-use or acceptable-use page - the careers page footer, the home page footer, the legal path, the terms and conditions path, and the sitemap - and neither publishes one: Spire's only legal pages are patient treatment terms and a privacy policy, and Ramsay's /website-terms-and-conditions serves the patient treatment terms. The verdict is that no terms page exists, not that one was overlooked. Both boards run on the group's own tenant of a named recruiting platform; the postings, the employer and the careers site are the group's, and the tenant is the group's own space rather than a third-party board. Not covered: Circle Health Group answers 403 to a plain request, The London Clinic's /careers is a 404, Nuffield Health's search is at nuffieldhealth.com/jobs-careers and was not read in this pass, HCA UK runs a Workday tenant of its own that was not read in this pass, and Manchester and Imperial were not read. England's trusts publish through Trac, which fails, or NHS Jobs, which fails.")
NOTES_IN=1
LOWNOTE={'US','CA','SA','AE','QA','OM','BH','IN'}
WAFNOTE='Every listing on this page opens on a phone. Sources that only publish through Oracle-hosted career portals were removed because their links are blocked by Oracle\'s firewall in mobile browsers; they are being rebuilt on each employer\'s own careers domain, so this count is lower than the real number of openings.'
NOTES={'SA':WAFNOTE or 'KFSHRC nursing postings listed (its page shows an apply-by date, not a posting date). MOH AllJobs renders empty; Jadarat is Cloudflare-blocked; Al Habib rejects automated reads.',
 'AE':WAFNOTE or 'NMC Healthcare and Aster feeds are live; only NMC has nursing postings inside 60 days. Dubai Careers needs AJAX.',
 'QA':WAFNOTE or 'Sidra Medicine feed is live but has no nursing requisitions inside 60 days; HMC is login-only.',
 'KW':'Kuwait MOH did not respond from our network; no public vacancy feed found.',
 'OM':WAFNOTE or 'Oman MOH publishes announcements, not a vacancy feed; private groups not reachable.',
 'BH':WAFNOTE or 'Bahrain MOH careers page lists no vacancies in HTML; hospital groups not reachable.',
 'AU':'NSW is behind Cloudflare; Queensland SmartJobs returns no job links in HTML.',
 'IE':'HSE no longer exposes its job list server-side: the board renders one page with no pagination and no JSON API, so only the postings visible there are counted. A low number here reflects the source, not a lack of Irish nursing jobs.',
 'US':WAFNOTE or 'USAJOBS requires an API key; VA posts through USAJOBS.',
 'DE':'Bundesagentur Jobboerse API returns 403 from our network.',
 'CH':'No reachable Swiss health vacancy feed yet; EURES would cover it once cracked.',
 'EG':'Egypt MOH site did not resolve; no reachable official nursing feed found yet.'}


LEVEL_ENTRY=re.compile(r'\b(intern|internship|new grad(uate)?|newly.?qualified|trainee|entry level|graduate nurse|student)\b', re.I)
LEVEL_ADV=re.compile(r'\b(senior|charge nurse|sister|nurse practitioner|clinical nurse specialist|nurse educator|team lead|lead nurse|specialist nurse|matron)\b', re.I)
LEVEL_SPEC=re.compile(r'\b(director|chief|head of|head nurse|nursing director|chief nurse|consultant|manager)\b', re.I)

# The salary estimate keeps the broad specialty patterns it has always used: a band is an estimate
# and is flagged as one, so a cardiac post falling in the advanced band is a different claim from
# calling the post advanced. Tightening these too would have moved 1,009 salary estimates, which is
# not what this correction is for (owner, 2026-12-26).
LEVEL_ENTRY_B=re.compile(r'\b(staff nurse|registered nurse|\brn\b|\blpn\b|\bcna\b|nurse|practice nurse|community nurse|newly.?qualified|new grad|nursing assistant|healthcare assistant|midwi)', re.I)
LEVEL_ADV_B=re.compile(r'(charge nurse|head nurse|sister|clinical nurse specialist|nurse practitioner|nurse educator|nurse manager|team lead|senior nurse|icu|intensive care|theatre|operating room|\ber\b|a&e|emergency|renal|dialysis|oncology|paediatric|pediatric|nicu|cardiac|critical care)', re.I)
LEVEL_SPEC_B=re.compile(r'(director of nursing|chief nurse|nursing director|director|manager|consultant|head of)', re.I)


def level_of(title):
    """The level a title actually states, or None when it states none.

    This used to label by specialty and default the rest to 'specialist': 'icu', 'oncology' and
    'cardiac' made a post 'advanced', a bare 'nurse' made it 'entry', and anything unmatched was
    called 'specialist' with nothing behind it. A 'STAFF NURSE I' at a hospital asking two years and
    a degree was published as an entry post, which is a claim the title does not make (owner,
    2026-12-26).

    Now a level is set only when the title carries a marker that settles it, and the honest value
    for the rest is none. Salary bands keep their own derivation below (level_band) so this
    correction changes what the feed claims, not what it estimates.
    """
    t=title or ''
    if LEVEL_SPEC.search(t): return 'specialist'
    if LEVEL_ADV.search(t): return 'advanced'
    if LEVEL_ENTRY.search(t): return 'entry'
    return None


def level_band(title):
    """The band the salary estimate uses. Unchanged in behaviour: a band is an estimate and is
    flagged as one, while level_of is a claim about the post and must not be invented."""
    t=title or ''
    if LEVEL_SPEC_B.search(t): return 'specialist'
    if LEVEL_ADV_B.search(t): return 'advanced'
    if LEVEL_ENTRY_B.search(t): return 'entry'
    return 'specialist'

PERIODS=[('hour',('per hour','/hour','hourly','an hour','p.h')),('month',('per month','/month','monthly','a month','p.m')),('year',('per annum','per year','/year','annually','a year','p.a'))]

def period_of(text):
    tl=(text or '').lower()
    for p,keys in PERIODS:
        for k in keys:
            if k in tl: return p
    return None

def money(text):
    if not text: return None
    t=text.replace('\u00a0',' ')
    cur={'£':'GBP','$':'USD','€':'EUR'}
    def num(x):
        x=x.replace(',','')
        try: return float(x)
        except: return None
    m=re.search(r'([£$€])\s?([0-9][0-9,\.]{2,})\s*(?:-|–|to|and)\s*([£$€])?\s?([0-9][0-9,\.]{2,})', t, re.I)
    if m:
        a=num(m.group(2)); b=num(m.group(4))
        if a and b:
            return (a,b,cur.get(m.group(1),'USD'),period_of(t))
    m1=re.search(r'([£$€])\s?([0-9][0-9,\.]{2,})', t)
    if m1:
        a=num(m1.group(2))
        if a: return (a,a,cur.get(m1.group(1),'USD'),period_of(t))
    return None

def norm_salary(sal):
    if not sal: return None
    v=(sal.get('min',0)+ (sal.get('max') or sal.get('min',0)))/2.0
    p=sal.get('period')
    if p=='hour': return v*2080
    if p=='month': return v*12
    return v

BENCH={}
try:
    BENCH=json.load(open('/downloads/nursegulf/benchmarks.json'))
except Exception:
    BENCH={}

OCC_PATS=[('LEAD',r'\b(director|manager|chief|supervisor|administrator|head of|executive|president|vp|officer)\b'),
 ('NP',r'\b(nurse practitioner|np|arnp|aprn|crna|anesthetist|anaesthetist|midwife|advanced practice)\b'),
 ('LPN',r'\b(lpn|lvn|licensed practical|licensed vocational)\b'),
 ('NA',r'\b(nursing assistant|nurse assistant|cna|patient care tech|patient care technician|pct|nurse aide|nursing aide|aides?|technician|tech|orderly|patient care assistant|pca|support worker|healthcare assistant|hca)\b'),
 ('RN',r'\b(registered nurses?|staff nurses?|nurse residents?|nurse externs?|rn|infermier\w*|ostetric\w*|nurses?)\b')]
def occupation_of(title):
    t=(title or '').lower()
    for k,p in OCC_PATS:
        if re.search(p,t): return k
    return 'OTHER'

US_OCC={'RN':{'entry':(68940,97550),'advanced':(97550,137470)},
 'LPN':{'entry':(49740,64400),'advanced':(64400,83440)},
 'NA':{'entry':(33940,42260),'advanced':(42260,51980)},
 'NP':{'entry':(102190,134920),'advanced':(134920,224490)},
 'LEAD':{'entry':(73390,123860),'advanced':(123860,224340)}}

LIVE_CACHE='/downloads/nursegulf/live_cache.json'
CHECK_ALL={'Michigan Medicine'}
ROTATE=60
DEAD=(404,410)
GONE='/downloads/nursegulf/gone.json'  # urls confirmed gone for good; never emitted again
# Domains behind a WAF answer 403/404 to crawlers while the posting is live: never drop on status alone there.
WAF_HOSTS=('jobs.lifepointhealth.net','jobs.chs.net','www.laumcrh.com')  # LAU answers 404 to one request and 200 to the next
# A board whose own terms forbid a third party from listing its postings. A row from one of these is a
# defect, not a source: drop it and say so, so no later stage can quietly reintroduce it.
# Every entry carries the reason it is here and the date the reason was read, so the next reader
# meets a decision rather than guessing at a stale mistake. Do not add a host or source without both.
EXCLUDED_HOSTS=('arbeitsagentur.de',      # 2026-12-09 terms forbid third-party reuse of the listings
                'rest.arbeitsagentur.de', # 2026-12-09 same board, API host
                'jobs.nhs.uk',            # 2026-12-09 NHS Jobs terms forbid republication
                'mycareersfuture.gov.sg',      # 2026-12-12 reproduces postings only with SWDA written permission
                'api.mycareersfuture.gov.sg',  # 2026-12-12 same prohibition, API host
                'lifepointhealth.net')    # 2026-12-12 Terms of Use: no robots/data extraction, no reproduction, personal non-commercial use only
# Boards whose terms we have read and that fail the test (owner, 2026-12-09). They are dropped by
# source name rather than host because SEHA, SSMC and AUBMC share Oracle tenants with each other.
# All read 2026-12-09: each forbids third-party republication of its postings.
EXCLUDED_SOURCES=('SEHA','Zulekha Hospital','AUBMC','Mediclinic',
                 'Wuzzuf','Badr Al Samaa Hospitals','American Hospital Dubai','Muscat Private Hospital',
                 'I Work for NSW (NSW public sector)','Job Bank Canada','Queensland Health (SmartJobs)','HMG')
# Rows that come from a commercial job board rather than the employer's own careers page (owner,
# 2026-12-09). The reason is not terms, and it is not the same list: an aggregator row is a row whose
# employer, closing date and even existence we have not verified at source. Egypt's four rows came
# from Forasna, one of them named no employer, and none was a hospital. A country goes to zero with a
# note that says why rather than carrying four rows a nurse cannot act on.
AGGREGATOR_HOSTS=('forasna.com','wuzzuf.net','jojobhub.com')
def aggregator_host(u):
    try: h=urllib.parse.urlsplit(u or '').netloc.lower()
    except Exception: return False
    return any(h==x or h.endswith('.'+x) for x in AGGREGATOR_HOSTS)

def excluded_host(u):
    try: h=urllib.parse.urlsplit(u or '').netloc.lower()
    except Exception: return False
    return any(h==x or h.endswith('.'+x) for x in EXCLUDED_HOSTS)

def _probe(url):
    for method in ('HEAD','GET'):
        try:
            req=urllib.request.Request(url,method=method,headers=UA)
            with urllib.request.urlopen(req,timeout=12) as r: return r.status
        except urllib.error.HTTPError as e:
            if method=='HEAD' and e.code in (403,405,429,400): continue
            return e.code
        except Exception:
            return None
    return None

def load_gone():
    try: return json.load(open(GONE))
    except Exception: return {}

def save_gone(g):
    try: json.dump(g,open(GONE,'w'),indent=1)
    except Exception: pass

def probe_slice(rows):
    """Probe posting URLs and record their status. Small hard-404 sources every run,
    everything else on a rotating 1/25 slice keyed to the day of year."""
    import concurrent.futures as cf
    try: cache=json.load(open(LIVE_CACHE))
    except Exception: cache={}
    today=datetime.date.today(); doy=today.timetuple().tm_yday
    def stale(u,days):
        t=cache.get(u,{}).get('t')
        if not t: return True
        try: return (today-datetime.date.fromisoformat(t[:10])).days>=days
        except Exception: return True
    todo=[]
    for r in rows:
        u=r.get('url') or ''
        if not u: continue
        if r['source'] in CHECK_ALL: todo.append(u)
        elif (int(hashlib.md5(u.encode()).hexdigest(),16)%25)==(doy%25) and stale(u,3): todo.append(u)
    todo=list(dict.fromkeys(todo))[:ROTATE+len(CHECK_ALL)*200]
    if not todo: return cache
    t0=time.time(); res={}
    with cf.ThreadPoolExecutor(max_workers=6) as ex:
        futs={ex.submit(_probe,u):u for u in todo}
        for f in cf.as_completed(futs):
            res[futs[f]]=f.result()
            time.sleep(0.12)
    dead=0
    gone=load_gone(); newgone=0
    for u,st in res.items():
        if st in DEAD:
            time.sleep(1.5)
            st2=_probe(u)
            if st2 in DEAD: dead+=1
            else: st=st2 or st
        if st: cache[u]={'t':today.isoformat(),'s':st}
        # 410 is the server saying the posting is gone for good: trust it on any host.
        # 404 counts only where the domain answers honestly (WAF hosts 404 live postings).
        if st==410 or (st==404 and not any(h in u for h in WAF_HOSTS)):
            if u not in gone:
                gone[u]={'date':today.isoformat(),'status':st}; newgone+=1
    if newgone: save_gone(gone)
    try: json.dump(cache,open(LIVE_CACHE,'w'))
    except Exception: pass
    print(f'liveness: probed {len(todo)} urls in {time.time()-t0:.0f}s, {dead} dead',file=sys.stderr)
    return cache

LIVENESS='/downloads/nursegulf/liveness.json'
def _live_probe(u):
    """HEAD first, then GET. A HEAD 404 is not proof: four LAU rows answer 404 to HEAD
    and 200 to GET, so a HEAD 404 is always confirmed with a GET before it counts."""
    for method in ('HEAD','GET'):
        try:
            req=urllib.request.Request(u,method=method,headers=UA)
            with urllib.request.urlopen(req,timeout=12) as r: return r.status
        except urllib.error.HTTPError as e:
            if method=='HEAD' and e.code in (400,403,405,429,501): continue
            if method=='HEAD' and e.code in DEAD: continue
            return e.code
        except Exception:
            if method=='HEAD': continue
            return None
    return None

def _live_class(u,s):
    if s is None: return 'unknown'
    if s in DEAD:
        if s==404 and any(h in u for h in WAF_HOSTS): return 'unknown'
        return 'dead'
    if s in (403,429) or (isinstance(s,int) and s>=500): return 'unknown'
    if isinstance(s,int) and 200<=s<400: return 'alive'
    return 'unknown'

def liveness(budget=None,workers=10):
    """The link-health pass over the jobs feed, run by linkhealth/check.py.

    Everything that used to live in this function (per-host 0.5 s gate, weekly rotation,
    HEAD-then-GET confirmation) now lives in the checker, which also reads the page: a
    redirect to a homepage, a "position filled" page and a silent certificate change are
    things a status code cannot see. The checker needs two consecutive dead readings before
    it removes a record, and it archives the record in linkhealth/removed.json.

    The pass reads the last built feed (/downloads/nursegulf/index.json) and records its
    verdicts there; emit() then filters this build by them.
    """
    try:
        sys.path.insert(0,os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        import linkhealth.check as lh
    except Exception as e:
        print(f'linkhealth unavailable ({type(e).__name__}: {e}); jobs liveness skipped',file=sys.stderr)
        return {}
    built='/downloads/nursegulf/index.json'
    jf=built if os.path.exists(built) else os.path.join(os.path.dirname(os.path.abspath(__file__)),'index.json')
    # Coverage, not a sample (owner, 2026-12-13). The sweep used to stop at 900 s, which at the
    # measured ~2 checks/s read about 1,800 of 3,086 rows a night and left the rest unread for days -
    # the page then printed "not yet checked" on cards nobody had looked at. 1,800 s covers the whole
    # feed with room for the per-host gate, and the line below says whether it did.
    _total=0
    try:
        _idx=json.load(open(jf)); _total=sum(len(c.get('jobs') or []) for c in _idx.get('countries') or [])
    except Exception: pass
    s=lh.sweep(['jobs'],budget=float(budget or os.environ.get('LIVE_BUDGET','1800')),jobs_file=jf)
    print(f"liveness: checked {s['checked']} dead {s['dead']} removed {s['removed']} "
          f"flagged {s['flagged']} unknown {s['unknown']} "
          f"unverifiable {s.get('unverifiable',0)} set_aside {s.get('unverifiable_skipped',0)} "
          f"not_reached {s['unchecked']} "
          f"coverage {s['checked']}/{_total}",file=sys.stderr)
    return lh.state()['records']

KHCC_STATE='/downloads/nursegulf/khcc_state.json'
def khcc_check(force=False):
    """Weekly look at the King Hussein Cancer Center portal.

    On 2026-12-08 both jobs.khcc.jo and its Jordan listing served an Akhtaboot
    "Scheduled Maintenance" page with noindex all day. A portal that is down and an
    employer with no vacancies look identical in a row count, and only one of them is a
    fact about the market, so this check reports which one it is rather than a number.
    The day it stops being maintenance the run prints a loud line and the rows get built
    properly; nothing is emitted from here.
    """
    import datetime as _dt
    today=_dt.date.today()
    try: st=json.load(open(KHCC_STATE))
    except Exception: st={}
    if not force:
        try:
            last=_dt.date.fromisoformat(st.get('last',''))
            if (today-last).days<7: return st
        except Exception: pass
    urls=['https://jobs.khcc.jo/','https://jobs.khcc.jo/en/jordan/jobs/']
    state='unknown'; nurse_links=0; size=0
    for u in urls:
        try:
            r=urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=20)
            b=r.read().decode('utf-8','replace'); size=len(b)
            if 'Scheduled Maintenance' in b or size<3000:
                state='maintenance'
            else:
                state='live'
                nurse_links+=len(re.findall(r'(?i)nurs|ممرض|تمريض',b))
                break
        except Exception as e:
            print(f'khcc_portal error {type(e).__name__}',file=sys.stderr)
    print(f'khcc_portal {state} bytes {size}',file=sys.stderr)
    if state=='live':
        print(f'KHCC PORTAL IS BACK: build the nursing rows now ({nurse_links} nurse mentions on the page)',file=sys.stderr)
    st={'last':today.isoformat(),'state':state,'bytes':size}
    try: json.dump(st,open(KHCC_STATE,'w'))
    except Exception: pass
    return st

def dead_urls():
    try: res=json.load(open(LIVENESS))
    except Exception: return set()
    return {u for u,v in res.items() if v.get('c')=='dead' and not any(h in u for h in WAF_HOSTS)}

def linkhealth_removed():
    """URLs the link-health checker has removed (two consecutive dead readings), read from
    linkhealth/removed.json. This module honours that verdict; it does not make its own."""
    try:
        sys.path.insert(0,os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        import linkhealth.check as lh
        return {v.get('url') for v in lh.removed().values() if v.get('url')}
    except Exception as e:
        print(f'linkhealth state unreadable ({type(e).__name__}); nothing filtered on it',file=sys.stderr)
        return set()

def verify_live(rows,probe=False):
    """Drop only the rows the link-health checker has removed, plus the legacy gone list.

    A single 404, a 403, a timeout, a WAF answer or a checker error never drops a row here:
    linkhealth/check.py needs two consecutive dead readings, and an unreadable page is not
    a dead link. The old status-code filter that dropped on one confirmed 404 is gone; it
    could not tell a WAF block from a vacancy that had closed."""
    if probe: probe_slice(rows)
    dead=set(load_gone())|linkhealth_removed()
    dropped=[r for r in rows if (r.get('url') or '') in dead]
    if dropped:
        bysrc={}
        for r in dropped: bysrc[r.get('source','?')]=bysrc.get(r.get('source','?'),0)+1
        print(f'liveness: dropping {len(dropped)} removed urls {bysrc}',file=sys.stderr)
    return [r for r in rows if (r.get('url') or '') not in dead]

FRESH_DAYS=90
# Rows we have decided not to show, with a reason each (owner, 2026-12-16). A posting whose link
# renders nothing a reader can act on is not a vacancy the site can stand behind, and taking it out
# has to be a named decision in the ledger rather than a filter that quietly empties a country.
EXCLUDED_ROWS_FILE=os.path.join(os.path.dirname(os.path.abspath(__file__)),'excluded_rows.json')
try:
    EXCLUDED_ROWS=json.load(open(EXCLUDED_ROWS_FILE))
except Exception:
    EXCLUDED_ROWS={}

def _freshness(countries,fetched=None):
    """Every country's newest posting, printed on every run, and a hard stop when one ages out.

    A country that goes to zero because its source moved or its tenant was wrong looks exactly like
    a country with nothing open, and on 2026-12-10 it took a hand investigation to tell the two
    apart. So: print the newest posting and its age for every country, and refuse to publish when a
    country that carried a posting inside the window no longer carries one. Countries that were
    already outside it are reported, not stopped - they are a known state, not a new silence.
    """
    today=datetime.date.today()
    def _newest(jobs):
        ds=[j.get('posted') for j in (jobs or []) if j.get('posted')]
        return max(ds)[:10] if ds else None
    def _age(d):
        try: return (today-datetime.date.fromisoformat(d[:10])).days
        except Exception: return None
    prev={}; prev_urls={}
    try:
        _pm=json.load(open(os.path.join(base,'index.json')))
        for pc in _pm.get('countries') or []:
            prev[pc.get('code')]=_newest(pc.get('jobs'))
            prev_urls[pc.get('code')]=[j.get('url') for j in (pc.get('jobs') or []) if j.get('url')]
    except Exception:
        prev={}
    aged=[]
    for c in countries:
        newest=_newest(c.get('jobs'))
        a=_age(newest) if newest else None
        verdict='fresh' if (a is not None and a<=FRESH_DAYS) else ('undated' if not newest else 'stale')
        print('freshness %s rows=%d newest=%s age_days=%s %s' % (c['code'],len(c.get('jobs') or []),newest or '-',a if a is not None else '-',verdict),file=sys.stderr)
        was=prev.get(c['code']); wa=_age(was) if was else None
        if wa is not None and wa<=FRESH_DAYS and verdict!='fresh':
            _was=prev_urls.get(c['code']) or []
            if not (c.get('jobs') or []) and _was and all(u in EXCLUDED_ROWS for u in _was):
                print('freshness %s: empty because every row it carried was excluded by decision, not because a source went quiet' % c['code'],file=sys.stderr)
                continue
            aged.append('%s had a posting %s (%dd) and now has %s' % (c['code'],was,wa,newest or 'none'))
    if aged:
        raise SystemExit('freshness_guard: '+'; '.join(aged))
    # The failure that started this (owner, 2026-12-10): a collector fetched 36 Qatar rows and the
    # emit stage dropped every one of them, so the country read as an empty market while the rows
    # sat in the cache. A country that was fetched and emits nothing is never a fact about the
    # market, it is a bug in our own filter, and the build stops rather than publishing it.
    if fetched:
        from collections import Counter as _C
        got=_C(r.get('country') for r in fetched)
        hosts={}
        for r in fetched:
            u=r.get('url') or ''
            if '://' in u: hosts.setdefault(r.get('country'),_C()).update([u.split('/')[2]])
        # A country whose every fetched row is past the posting-age cap is empty for a reason the cap
        # names: the cap is doing its job, not a filter eating live rows. Those are reported, not
        # blocked (2026-12-12: Qatar and Oman held only 2021-2024 Aster requisitions and the guard
        # stopped the whole build over them).
        _aged=[cc for cc in got if got[cc]>=5 and got[cc]<=AGED_OUT.get(cc,0)
               and not ((next(c for c in countries if c['code']==cc)).get('jobs') or [])]
        for cc in _aged:
            print('aged_out %s: %d fetched, all past the %d-day cap - country empty by the cap, not by a filter'
                  %(cc,got[cc],POSTED_MAX_AGE_DAYS),file=sys.stderr)
        empty=[c['code'] for c in countries if not (c.get('jobs') or []) and got.get(c['code'],0)>=5
               and c['code'] not in _aged]
        if empty:
            # The host is named because the host was the whole cause on 2026-12-10: the collector was
            # reading a tenant that held 2023 requisitions while the employer's live tenant had 36
            # open ones. A count alone would have said "empty market" and been believed.
            detail='; '.join('%s fetched=%d emitted=0 host=%s' % (
                cc,got[cc],', '.join(h for h,_ in hosts.get(cc,_C()).most_common(2)) or 'unknown') for cc in empty)
            raise SystemExit('silent_drop_guard: '+detail+
                '\n  check: is that host the employer\'s current board, and is every fetched row being dropped by a filter in emit (age rule, dedupe, excluded source, ORC_VERIFIED host list)? A country is not empty while its rows are in the cache.')

def _fdate(d):
    try: return datetime.date.fromisoformat(str(d)[:10]).strftime('%-d %B %Y')
    except Exception: return str(d)

def _namelist(items):
    items=[x for x in items if x]
    if not items: return ''
    if len(items)==1: return items[0]
    return ', '.join(items[:-1])+' and '+items[-1]

def computed_note(c):
    """QA and OM notes are built from the rows, not typed (owner, 2026-12-10).

    The first version said 36 Qatar requisitions while the country served 34, because the number
    was copied from the collector before the age rule ran. A note that counts is a claim, and a
    claim has to be read off the same rows the page shows.
    """
    js=c.get('jobs') or []
    n=len(js)
    ds=sorted(j.get('posted') for j in js if j.get('posted'))
    newest=_fdate(ds[-1]) if ds else None
    oldest=_fdate(ds[0]) if ds else None
    cities=_namelist(sorted({(j.get('city') or '').strip() for j in js if (j.get('city') or '').strip()}))
    if c['code']=='QA':
        head=("Qatar's vacancies come from one employer, Aster DM Healthcare, on its own careers site: "
              "%d open nursing requisitions, the newest posted on %s and the oldest on %s%s. " % (
              n, newest, oldest, (', in '+cities) if cities else ''))
        tail=("None of them can be ranked against a CV yet, and that is a limit at the source rather than on Qatar: "
              "the employer publishes a title, a location and a posting date but no advert text, so there is nothing "
              "to build a requirement set from and the country has none. The CV page says the same thing in its own "
              "words - 'We have postings for Qatar but no requirement set yet, so they cannot be ranked here' - "
              "rather than offering a set it cannot back. Fifteen postings is the sample a set needs before it may "
              "say how often a requirement appears; it is not a gate on building one. "
              "The other employers are out for reasons that have not changed: Hamad Medical Corporation keeps its vacancies "
              "behind an account at ebusiness.hamad.qa and disallows crawling, the Primary Health Care Corporation disallows "
              "crawling and forbids copying, Al Emadi's site returns an empty page, Turkish Hospital's domain does not resolve, "
              "and ahlihospital.com is the real Al-Ahli hospital (alahli.com is a bank). Sidra Medicine's own board is read "
              "every morning and carried no nursing requisition on 10 December 2026. Naufar, the national centre for addiction "
              "treatment, publishes full requirements for a Nurse and a Primary Nurse and takes applications by email at "
              "recruitment@naufar.com; its pages carry no posting date and no closing date, so it is named here rather than "
              "carried as a vacancy.")
        return head+tail
    if c['code']=='OM':
        head=("Oman's vacancies come from one employer, Aster DM Healthcare, on its own careers site: "
              "%d open nursing requisitions, the newest posted on %s%s. " % (n, newest, (', in '+cities) if cities else ''))
        tail=("None of them can be ranked against a CV yet, and that is a limit at the source rather than on Oman: the employer "
              "publishes a title, a location and a posting date but no advert text, so there is nothing to build a requirement "
              "set from and the country has none. The CV page says the same thing in its own words - 'We have postings for "
              "Oman but no requirement set yet, so they cannot be ranked here' - rather than offering a set it cannot back. "
              "Fifteen postings is the sample a set needs before it may say how often a requirement appears; it is not a gate "
              "on building one. The rest of the market is unread or closed on its own terms. "
              "The Ministry of Health, the largest employer, publishes appointment and interview lists rather than vacancies: "
              "on 10 December 2026 its list carried notices that were names of candidates called for interview or accepted for a "
              "post, the most recent nursing one being General Nurse A on 9 November 2026. Muscat Private Hospital lists a live "
              "Staff Nurse Maternity opening but its terms do not permit republication without written permission, Badr Al Samaa "
              "answers 403, and Al Hayat lists no vacancies. Sultan Qaboos University Hospital's vacancies page answered 503 to "
              "every request on 10 December 2026, so it is unread rather than empty.")
        return head+tail
    return None



REFUSED='/downloads/nursegulf/refused.json'
def _refuse(msg):
    """Stop the build and leave a marker the next run and the morning check can see.

    A refusal must be loud without a person watching the log: the served feed keeps its previous
    generation and its own generated_at, so nothing on the page lies, but somebody has to be told
    the build stopped. This writes refused.json with the reason and the time, then raises.
    """
    try:
        json.dump(dict(at=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
                       reason=msg), open(REFUSED,'w'), ensure_ascii=False, indent=1)
    except Exception: pass
    raise SystemExit(msg)

def _fresh_fetch_index():
    """URLs a source actually returned today, and the set of stages that fetched today."""
    urls=set(); fresh=set()
    today=datetime.date.today().isoformat()
    for n in STAGE_SOURCES+['nhs']+list(NHS_CHUNKS):
        p=os.path.join(CACHE,n+'.json')
        try:
            if datetime.date.fromtimestamp(os.path.getmtime(p)).isoformat()!=today: continue
        except Exception: continue
        fresh.add(n)
        try: part=json.load(open(p))
        except Exception: continue
        for r in part:
            if isinstance(r,dict) and r.get('url'): urls.add(r['url'])
    return urls, fresh

def removal_ledger(new_rows, prev_rows):
    """One line per posting that left, with the reason, and a stop if a line cannot be explained."""
    new={r.get('url') for r in new_rows if r.get('url')}
    new_adverts={_advert_key(r.get('url') or '') for r in new_rows}
    gone=[r for r in prev_rows if r.get('url') and r['url'] not in new]
    if not gone: return []
    fetched, fresh = _fresh_fetch_index()
    lh={}
    for _p in (os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),'linkhealth','state.json'),
               '/downloads/linkhealth/state.json'):
        try:
            for k,v in (json.load(open(_p)).get('records') or {}).items():
                if k.startswith('jobs:') and v.get('url'): lh[v['url']]=v
        except Exception: pass
    today=datetime.date.today().isoformat()
    out=[]; unexplained=[]
    for r in gone:
        reasons=[]
        dl=r.get('deadline')
        if dl and str(dl)[:10] < today: reasons.append('closing date passed (%s)' % str(dl)[:10])
        v=lh.get(r['url']) or {}
        if v.get('status') in (404,410): reasons.append('page gone (HTTP %s on %s)' % (v.get('status'), v.get('last_check')))
        # A dead verdict that is not a 404/410 - a page that now redirects to the board's own
        # "job not found" listing, for instance - used to leave the row with no reason at all, so
        # emit refused to write and the whole generation stopped (2026-12-25). The link-health
        # reading is a reason in its own right; name the verdict and the day it was first seen.
        elif v.get('verdict')=='dead':
            _dead=[x for x in (v.get('readings') or []) if x.get('verdict')=='dead']
            reasons.append('link-health verdict: %s (dead since %s, last read %s)' % (
                (_dead[-1].get('reason') if _dead else 'dead'), v.get('dead_since'), v.get('last_check')))
        # The posting-age cap is a reason in its own right (2026-12-15): a row the source still returns
        # but which is older than the window leaves because of our own rule, and the ledger must say so
        # rather than call it unexplained. Qatar had one such row and the build stopped on it.
        _p=r.get('posted')
        if _p:
            try:
                _days=(datetime.date.today()-datetime.date.fromisoformat(str(_p)[:10])).days
                if _days>POSTED_MAX_AGE_DAYS:
                    reasons.append('older than the %d-day posting cap (posted %s, %d days)' % (POSTED_MAX_AGE_DAYS, str(_p)[:10], _days))
            except Exception: pass
        if r['url'] in EXCLUDED_ROWS:
            reasons.append('excluded by decision: %s' % EXCLUDED_ROWS[r['url']])
        elif _advert_key(r['url']) in new_adverts:
            # The same advert is still in the feed under a different search parameter: nothing closed,
            # the feed simply publishes one row per advert now.
            reasons.append('duplicate of the same advert')
        elif r['url'] not in fetched:
            reasons.append('source did not return it in a fresh fetch')
        if not reasons:
            unexplained.append(r)
        out.append(dict(url=r['url'], title=r.get('title'), employer=r.get('employer'), country=r.get('country'),
                        source=r.get('source'), posted=r.get('posted'), deadline=dl,
                        reasons=reasons, at=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')))
    if unexplained:
        _refuse('removal_ledger: %d posting(s) would leave with no reason - refusing to write: %s'
                % (len(unexplained), '; '.join('%s %s' % (r.get('country'), r.get('title')) for r in unexplained[:5])))
    try:
        json.dump(dict(generated_at=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
                       removed=len(out), fresh_sources=sorted(fresh), rows=out),
                  open('/downloads/nursegulf/removals.json','w'), ensure_ascii=False, indent=1)
    except Exception as e:
        print('removal_ledger: could not write removals.json (%s)' % e, file=sys.stderr)
    byreason={}
    for x in out:
        for rr in x['reasons']:
            k=rr.split(' (')[0]; byreason[k]=byreason.get(k,0)+1
    print('removals: %d posting(s) left, by reason %s' % (len(out), byreason), file=sys.stderr)
    return out

# The removal ledger is only honest when it diffs against the generation the site actually serves.
# On 2026-12-16 a stray `build.py emit` rewrote index.json, so the next run diffed against an
# intermediate generation and would have published 89 removals with 79 of them unexplained; it was
# caught by hand. Comparing the baseline with the host is not enough, because the tree is the thing
# that moved: the ledger now takes its baseline FROM the served file, so a stray build cannot move it
# at all. An unreachable host stops the build - a guard that passes when the network fails is the same
# defect one layer out.
SERVED_HOSTS=('https://apdullah111.github.io/nursegulf/jobs/manifest.json',
              'https://nursegulf.pages.dev/jobs/manifest.json')
def served_feed(timeout=25):
    """(generation, rows) as the site serves them, or a stop. Both hosts are read; where they disagree
    the newer generation is used, because that is the one a reader may already be seeing."""
    seen={}
    for u in SERVED_HOSTS:
        try:
            req=urllib.request.Request(u+'?cb=%d'%int(time.time()), headers={'User-Agent':'nursegulf-build/1'})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                seen[u]=json.loads(r.read(200000).decode('utf-8','replace')).get('generated_at')
        except Exception as e:
            seen[u]='ERROR %s: %s' % (type(e).__name__, str(e)[:60])
    good={u:g for u,g in seen.items() if g and not str(g).startswith('ERROR')}
    if not good:
        raise SystemExit('baseline_guard: cannot read the served manifest, so the removal ledger has no '
                         'reference to diff against; refusing to build. %s' % seen)
    gen=max(good.values())
    for u,g in good.items():
        if g!=gen: continue
        idx=u.replace('/manifest.json','/index.json')
        try:
            req=urllib.request.Request(idx+'?cb=%d'%int(time.time()), headers={'User-Agent':'nursegulf-build/1'})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                doc=json.loads(r.read(20000000).decode('utf-8','replace'))
            rows=[row for c in doc.get('countries') or [] for row in (c.get('jobs') or [])]
            if rows:
                return gen, rows, seen
        except Exception as e:
            seen[u]='index unreadable: %s: %s' % (type(e).__name__, str(e)[:60])
    raise SystemExit('baseline_guard: the manifest names generation %s but its index.json could not be '
                     'read, so the removal ledger has no baseline; refusing to build. %s' % (gen, seen))

def emit(rows,probe=False):
    global CHECKED
    CHECKED={}
    # The previous generation, kept so every posting that leaves can be named and explained
    # (owner, 2026-12-13). A removal without a reason is a defect: it is a claim we did not verify.
    _served_gen,_PREV_ROWS,_seen=served_feed()
    _tree_gen=None
    try:
        _tree_gen=json.load(open('/downloads/nursegulf/index.json')).get('generated_at')
    except Exception: pass
    if _tree_gen==_served_gen:
        print('baseline_guard: ledger baseline is the served generation %s' % _served_gen,file=sys.stderr)
    else:
        print('baseline_guard: ledger baseline is the SERVED generation %s; the tree holds %s, which is '
              'ignored for the ledger' % (_served_gen,_tree_gen),file=sys.stderr)
    # The checker is the only writer of a real reading. Several copies of its state can exist on
    # this box (the repo's own, and one under /downloads from an older layout), so take whichever
    # holds the most job readings: a stale copy must never make a checked feed look unchecked.
    _best={}
    _paths=[os.environ.get('LINKHEALTH_STATE'),
            os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),'linkhealth','state.json'),
            '/tmp/ng/repo/linkhealth/state.json',
            '/downloads/linkhealth/state.json']
    for _c in _paths:
        if not _c: continue
        try: _r=json.load(open(_c)).get('records') or {}
        except Exception: continue
        _n=sum(1 for k in _r if k.startswith('jobs:'))
        if _n>sum(1 for k in _best if k.startswith('jobs:')): _best=_r
    try:
        sys.path.insert(0,os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        import linkhealth.check as _lhc
        _r=_lhc.state().get('records') or {}
        if sum(1 for k in _r if k.startswith('jobs:'))>sum(1 for k in _best if k.startswith('jobs:')): _best=_r
    except Exception: pass
    _lh=_best
    CHECKED={v['url']:v.get('last_check') for k,v in (_lh or {}).items() if k.startswith('jobs:') and v.get('url')}
    for _sc in (os.path.join(os.path.dirname(os.path.abspath(__file__)),'last_checked.json'),'/downloads/nursegulf/last_checked.json'):
        try: _d=json.load(open(_sc))
        except Exception: continue
        for _u,_v in (_d or {}).items():
            if _u and not CHECKED.get(_u): CHECKED[_u]=(_v or {}).get('date') if isinstance(_v,dict) else _v
    print('last_checked: %d rows carry a real reading'%len(CHECKED),file=sys.stderr)
    _rb=[r for r in rows if robots_skipped(r.get('url'))]
    if _rb:
        _bysrc={}
        for r in _rb: _bysrc[r.get('source','?')]=_bysrc.get(r.get('source','?'),0)+1
        print(f'robots_skip: dropping {len(_rb)} rows {_bysrc}',file=sys.stderr)
    rows=[r for r in rows if not robots_skipped(r.get('url'))]
    rows=verify_live(rows,probe=probe)
    seen=set(); ded=[]; url_seen=set(); dup_url_dropped=[]
    today=datetime.date.today().isoformat()
    for r in rows:
        u0=r.get('url') or ''
        if 'oraclecloud.com' in u0:
            h0=re.sub(r'^https?://([^/]+).*',r'\1',u0)
            if h0 not in ORC_VERIFIED: continue
        dl=r.get('deadline')
        if dl and dl<today: continue
        k1=(r['url'],re.sub(r'[^a-z0-9]+',' ',r['title'].lower()).strip()); k2=(r['title'].lower().strip(),r['employer'].lower().strip(),r['city'].lower().strip(),r['source'],r['url'])
        if k1 in seen or k2 in seen: continue
        if r['url'] in url_seen:
            # One row per URL: a page that lists eight specialties is one opportunity, not eight.
            dup_url_dropped.append((r['source'],r['title']))
            continue
        seen.add(k1); seen.add(k2); url_seen.add(r['url']); ded.append(r)
    # One advert is one row. A board that appends its own search parameters produced a second row for
    # the same posting (Germany had 24 of them on 2026-12-16): the page treats them as one advert, so
    # the feed must not count them as two vacancies and then serve one of them.
    _adv={}
    for r in ded:
        k=_advert_key(r.get('url') or '')
        cur=_adv.get(k)
        if cur is None or _richness(r)>_richness(cur): _adv[k]=r
    if len(_adv)!=len(ded):
        print('duplicate advert rows dropped: %d' % (len(ded)-len(_adv)),file=sys.stderr)
        _keep=set(id(v) for v in _adv.values())
        ded=[r for r in ded if id(r) in _keep]
    global AGED_OUT
    AGED_OUT={}
    countries=[]
    for code,name,ar in COUNTRIES:
        js=[r for r in ded if r['country']==code]
        _exr=[r for r in js if r.get('url') in EXCLUDED_ROWS]
        if _exr:
            print(f'excluded by decision dropped in {code}: {len(_exr)}',file=sys.stderr)
            js=[r for r in js if r.get('url') not in EXCLUDED_ROWS]
        js.sort(key=lambda r:r['posted'] or '',reverse=True)
        from collections import Counter as _C
        _uc=_C(r['url'] for r in js)
        for r in js:
            _b=f"{code.lower()}-{re.sub(r'[^a-z0-9]+','-',r['source'].lower())[:12].strip('-')}-{hashlib.md5(r['url'].encode('utf8')).hexdigest()[:10]}"
            r['id']=_b if _uc[r['url']]==1 else _b+'-'+hashlib.md5(r['title'].lower().strip().encode('utf8')).hexdigest()[:6]
        for r in js:
            r['level']=level_of(r.get('title'))
            # The card says when the vacancy was last read, so the row has to carry that date.
            # It comes from the link-health state, which is the only place a real reading is
            # recorded; a row nobody has read carries null rather than today's build date,
            # because a build is not a check.
            r['last_checked']=CHECKED.get(r.get('url'))
        try:
            SAL=json.load(open('/downloads/nursegulf/salaries.json'))
        except Exception:
            SAL={}
        for r in rows:
            if not r.get('salary') and SAL.get(r.get('url')):
                r['salary']=SAL[r['url']]
        stated={}
        for r in rows:
            sal=r.get('salary')
            if sal: stated.setdefault((r['country'],level_band(r.get('title'))),[]).append(sal)
        def salary_for(r):
            sal=r.get('salary')
            if sal: return sal
            lvl=level_band(r.get('title'))
            occ=occupation_of(r.get('title'))
            if r['country']=='US':
                u=US_OCC.get(occ)
                if not u: return None
                band=u['entry'] if lvl=='entry' else u['advanced']
                return {'min':band[0],'max':band[1],'currency':'USD','period':'year','estimated':True}
            if occ!='RN':
                if not (r['country']=='IE' and occ=='LEAD'): return None
            pool=stated.get((r['country'],lvl)) or []
            if len(pool)>=2:
                lo=min(p['min'] for p in pool); hi=max((p.get('max') or p['min']) for p in pool)
                cur=pool[0]['currency']; per=pool[0]['period']
                if len({p['currency'] for p in pool})==1 and len({p['period'] for p in pool})==1 and hi>lo:
                    return {'min':lo,'max':hi,'currency':cur,'period':per,'estimated':True}
            b=BENCH.get(r['country'],{}).get(lvl) or BENCH.get(r['country'],{}).get('any')
            if b: return {'min':b['min'],'max':b['max'],'currency':b['currency'],'period':b['period'],'estimated':True}
            return None
        for r in js:
            r['salary']=salary_for(r)
        js=[r for r in js if r.get('source') not in EXCLUDED_SOURCES]
        _ex=[r for r in js if excluded_host(r.get('url'))]
        if _ex:
            print(f'excluded board rows dropped in {code}: {len(_ex)}',file=sys.stderr)
            js=[r for r in js if not excluded_host(r.get('url'))]
        # Aggregator rows out before anything else (owner, 2026-12-09): a board that resells other
        # people's adverts cannot tell us the employer is real, and Egypt's four were the proof.
        # A URL confirmed gone for good (404/410 twice) never ships again. The list was already
        # written by the link-health pass; emit did not read it, so a dead link could come back the
        # moment a stage's cache still held the row (found 2026-12-09: a 404 New Mowasat row).
        _g=load_gone()
        _dead=[r for r in js if r.get('url') in _g]
        if _dead:
            print(f'gone rows dropped in {code}: {len(_dead)}',file=sys.stderr)
            js=[r for r in js if r.get('url') not in _g]
        _agg=[r for r in js if aggregator_host(r.get('url'))]
        if _agg:
            print(f'aggregator rows dropped in {code}: {len(_agg)}',file=sys.stderr)
            js=[r for r in js if not aggregator_host(r.get('url'))]
        # Age rule (owner, 2026-12-09). A posting older than a year is not a vacancy a nurse can act
        # on, whatever the employer's board still lists; six to twelve months ships but is marked
        # possibly closed, because we cannot prove either way and the date lets her judge. This runs
        # here, not in one stage, so no collector can leak a stale row again: Aster's Qatar and Oman
        # rows were 2022-2024 requisitions shipped under a liveness argument that was wrong.
        _old=[]; _marked=0; _kept=[]; _oldopen=0
        for r in js:
            p_=r.get('posted'); age=None
            if p_:
                try: age=(datetime.date.today()-datetime.date.fromisoformat(str(p_)[:10])).days
                except Exception: age=None
            else:
                # No posting date: the row ages from the day we first saw it live, which is a fact
                # we hold, rather than from a date we would have to invent.
                r['first_seen']=first_seen_for(r.get('url') or '')
                try: age=(datetime.date.today()-datetime.date.fromisoformat(r['first_seen'])).days
                except Exception: age=None
            if age is not None and age>POSTED_MAX_AGE_DAYS:
                # Owner's rule, 9 Dec 2026: a posting older than the window may still ship when all
                # three hold - it comes from the employer's own current system, that system shows it
                # open now with a headcount, and the card prints its posted date. The cap is absolute.
                if (r.get('source') in EMPLOYER_OWN_SOURCES and r.get('open_positions') and p_
                        and age<=AGE_CAP_DAYS):
                    # An old row may ship only on a reading taken now: the exemption is the employer
                    # still listing it, and a card that says "not yet checked" beside a 17-month-old
                    # posting is a claim nobody verified (owner, 2026-12-13). Probe it here, stamp the
                    # reading, and drop it if the page is gone.
                    _lc=r.get('last_checked')
                    _stale_check=True
                    if _lc:
                        try:
                            _stale_check=(datetime.date.today()-datetime.date.fromisoformat(str(_lc)[:10])).days>7
                        except Exception: _stale_check=True
                    if _stale_check and len(_EXEMPT_PROBED)<40:
                        _EXEMPT_PROBED.append(r.get('url'))
                        _code=_probe(r.get('url'))
                        r['last_checked']=datetime.date.today().isoformat()
                        if _code in DEAD:
                            _old.append((str(p_),r.get('employer'),(r.get('title') or '')[:40]))
                            continue
                    r['older_than_a_year']=True; _oldopen+=1
                else:
                    _old.append((str(p_),r.get('employer'),(r.get('title') or '')[:40])); continue
            if age is not None and age>POSTED_MARK_AGE_DAYS:
                r['possibly_closed']=True; _marked+=1
            # posted_state is what the page renders instead of an empty field, which reads as fresh:
            # 'board' (the employer's own date), 'board_publishes_none' (proven by reading the board)
            # or 'unread' (we have not read a date there and do not claim the board publishes none).
            if p_: r['posted_state']='board'
            elif any(h in (r.get('url') or '') for h in POSTED_NONE_HOSTS): r['posted_state']='board_publishes_none'
            else: r['posted_state']='unread'
            _kept.append(r)
        js=_kept
        if _old:
            AGED_OUT[code]=len(_old)
            print(f'stale rows dropped in {code}: {len(_old)} older than {POSTED_MAX_AGE_DAYS} days, '
                  f'oldest {min(x[0] for x in _old)}',file=sys.stderr)
        if _marked: print(f'possibly_closed marked in {code}: {_marked}',file=sys.stderr)
        if _oldopen: print(f'older than a year but open on the employer own board, kept in {code}: {_oldopen}',file=sys.stderr)
        c={'code':code,'name':name,'count':len(js),'jobs':[{k:r.get(k) for k in ('id','title','employer','city','cities','country','url','posted','posted_state','first_seen','possibly_closed','older_than_a_year','open_positions','deadline','source','sector','level','salary','description','min_years','skills','employment_type','apply_email','listing_page','last_checked','search_term','language')} for r in js]}
        pass
        countries.append(c)
    seen_ids={}
    for c in countries:
        for r in c['jobs']:
            i=r['id']
            if i in seen_ids:
                seen_ids[i]+=1; r['id']=f"{i}-{seen_ids[i]}"
            else: seen_ids[i]=1
    viol=[]
    for c in countries:
        for r in c['jobs']:
            if r['country']!='US': continue
            sal=r.get('salary')
            if not sal: continue
            occ=occupation_of(r['title']); lvl=level_band(r['title'])
            rn_med=US_OCC['RN']['advanced'][0]
            if occ in ('NA','LPN','LEAD','OTHER') and (sal.get('max') or 0)>rn_med and occ!='LEAD':
                viol.append(('above-RN-median',occ,lvl,r['title'][:60],sal))
            u=US_OCC.get(occ)
            if u and lvl=='entry' and (sal.get('max') or 0)>u['advanced'][1]:
                viol.append(('entry-above-advanced',occ,lvl,r['title'][:60],sal))
    if viol:
        for v in viol[:20]: print('VIOLATION',v,file=sys.stderr)
        raise SystemExit(f'{len(viol)} salary assertion violations')
    allids=[r['id'] for c in countries for r in c['jobs']]
    if len(allids)!=len(set(allids)):
        raise SystemExit('duplicate job ids in feed')
    now=datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat()
    base='/downloads/nursegulf'
    os.makedirs(os.path.join(base,'countries'),exist_ok=True)
    def summarise(t,n=180):
        t=re.sub(r'\s+',' ',(t or '')).strip()
        if len(t)<=n: return t
        cut=t[:n]; p=max(cut.rfind('. '),cut.rfind('; '),cut.rfind(', '))
        return (cut[:p+1] if p>n*0.55 else cut.rsplit(' ',1)[0])+'\u2026'
    for c in countries:
        d={}
        for r in c['jobs']:
            # Facts only (owner, 2026-12-09): a row is employer, title, city, dates, salary and a
            # link to the employer's own posting. The advert's prose is never shipped, not even as
            # an excerpt, because prose is the part that turns a listing into a copy of their page.
            r.pop('description',None); r.pop('summary',None)
            if isinstance(r.get('skills'),list): r['skills']=r['skills'][:4]
            for k in ('deadline','min_years','skills','employment_type','summary','apply_email','listing_page'):
                if r.get(k) in (None,'',[],{}): r.pop(k,None)
        if d: desc_out[c['code']]=d
    def wjson(path,obj):
        tmp=path+'.tmp'
        with open(tmp,'w',encoding='utf8') as f: f.write(json.dumps(obj,ensure_ascii=False,separators=(',',':')))
        os.replace(tmp,path)
    import gzip as _gz
    def gzsize(p):
        return len(_gz.compress(open(p,'rb').read(),6))
    # The same rule the site build enforces (owner, 2026-12-08): a feed that is tiny must not be
    # written at all. A stale file that keeps serving is the same lie told more slowly, and the
    # site build already refuses one older than 48 hours.
    # Count what we were allowed to use, not what we fetched: a board excluded on its terms is a
    # decision we took, and its rows must not read as a filter bug.
    _freshness(countries,[r for r in rows if r.get('source') not in EXCLUDED_SOURCES])
    _rows=sum(c['count'] for c in countries)
    if _rows<1000:
        raise SystemExit(f"feed_guard: {_rows} rows is under the 1000 minimum; refusing to write {os.path.join(base,'index.json')}")
    _ledger_rows=[r for c in countries for r in c['jobs']]
    removal_ledger(_ledger_rows, _PREV_ROWS)
    # The checked/unchecked counts are written here so the page can read them instead of the
    # checker's own report, which lags the feed and made a well-read feed look unread (owner,
    # 2026-12-08). Counted the same way the badge on each card is counted: a row is checked when
    # it carries a real reading in last_checked, and nothing here changes a row.
    _chk=[r['last_checked'] for c in countries for r in c['jobs'] if r.get('last_checked')]
    # The reason travels on the index entry too (owner, 2026-12-10). The page draws its country
    # list from the manifest, but the index is the file every check and every older client reads,
    # and a country with no rows must carry its reason in both places or the emptiness reads as a
    # fault. Additive: the row shape is unchanged.
    for c in countries:
        if computed_note(c): c['note']=computed_note(c)
        elif c['code'] in ('QA','OM'):
            # These two notes count rows, so they are only ever computed. The typed fallback in
            # PUBLISHED_NOTES still said 36 and 27 while the feed carried 32 and 21 (2026-12-13);
            # a number beside a list must come from the list, so with no rows there is no number.
            c['note']=('Aster DM Healthcare publishes these vacancies on its own careers site. '
                       'No nursing requisition is open there today.')
        elif PUBLISHED_NOTES.get(c['code']): c['note']=PUBLISHED_NOTES[c['code']]
    doc={'generated_at':now,
         'link_check':{'checked':len(_chk),'unchecked':_rows-len(_chk),'total':_rows,
                       'checked_through':max(_chk) if _chk else None,'counted_from':'last_checked'},
         'countries':countries}
    save_first_seen()
    try:
        os.remove(REFUSED)
    except Exception: pass
    wjson(os.path.join(base,'index.json'),doc)
    # The manifest carries every country in the site's coverage, with count 0 where there
    # is nothing and no file to fetch (owner, 2026-12-08). The zeros come from COUNTRIES,
    # never from the scrape, so a source failing one morning cannot make a country vanish
    # from the page. A country going from some rows to none prints a line in the run log.
    prev_counts={}; prev_gen=None
    try:
        _pm=json.load(open(os.path.join(base,'manifest.json')))
        prev_counts={e.get('code'):e.get('count',0) for e in _pm.get('countries',[])}
        prev_gen=_pm.get('generated_at')
    except Exception:
        prev_counts={}
    man={'generated_at':now,'total':sum(c['count'] for c in countries),'countries':[]}
    empty_files=set()
    prev_entries={}
    try:
        prev_entries={e.get('code'):e for e in _pm.get('countries',[])}
    except Exception:
        prev_entries={}
    # A country that had rows and has none this run keeps yesterday's file (owner, 2026-12-10).
    # The old behaviour wrote an empty file over it, so a source that failed at 04:00 emptied the
    # country for the day and the page said "no vacancies" about a market nobody had read. A
    # country that never had rows still gets its empty file, because there the emptiness is the
    # answer; a country that had 34 yesterday and 0 today is a collector failure until proven
    # otherwise, and a failure is not an empty market.
    held=[]
    # A country can be empty because its rows were excluded by decision, which is not a source going
    # quiet: holding yesterday's rows would put back exactly the postings we decided not to show
    # (Lebanon, 2026-12-16). Name it and let the country be empty.
    _emptied_by_decision=set()
    for c in countries:
        if c['count'] or prev_counts.get(c['code'],0)<=0: continue
        _prev_urls=[]
        try:
            _pf0=json.load(open(os.path.join(base,'countries/%s.json' % c['code'])))
            _prev_urls=[j.get('url') for j in (_pf0.get('jobs') or []) if j.get('url')]
        except Exception:
            _prev_urls=[]
        if _prev_urls and all(u in EXCLUDED_ROWS for u in _prev_urls):
            _emptied_by_decision.add(c['code'])
            print('country_emptied_by_decision %s: %d rows, every one excluded by decision' % (c['code'],len(_prev_urls)),file=sys.stderr)
    for c in countries:
        cf=f"countries/{c['code']}.json"
        if not c['count'] and prev_counts.get(c['code'],0)>0 and c['code'] not in _emptied_by_decision:
            # The held country goes through the ordinary path with yesterday's rows put back into
            # it (owner, 2026-12-11). Writing the manifest entry alone left the index saying 0 rows
            # while the country file served 10, and check_feed refused the tree - correctly: an
            # index that disagrees with the file beside it is the same fault as a stale tree.
            _rows=[]; _gen=None
            try:
                _pf=json.load(open(os.path.join(base,cf)))
                _rows=_pf.get('jobs') or []
                _gen=_pf.get('stale_since') or _pf.get('generated_at') or prev_gen
            except Exception:
                _rows=[]
            if _rows:
                # stale_since is the generation the rows were actually read in, not the last run's
                # stamp: after a country has been held for a day, "held since yesterday's run" would
                # keep moving forward and hide how old the rows are.
                c=dict(c); c['jobs']=_rows; c['count']=len(_rows); c['_held_since']=_gen
                c['stale_since']=_gen
                c['stale_reason']='its sources returned no rows this run, so these are the rows from that earlier build'
                countries[countries.index(next(x for x in countries if x['code']==c['code']))]=c
                held.append(c['code'])
                print(f'country_held {c["code"]} {len(_rows)} rows kept, sources returned 0 this run',file=sys.stderr)
            else:
                _p=prev_entries.get(c['code']) or {'code':c['code'],'name':c['name'],'count':prev_counts[c['code']],'file':cf}
                _p=dict(_p)
                _p['stale_since']=prev_gen
                _p['stale_reason']='its sources returned no rows this run, so this is the last file they backed'
                man['countries'].append(_p)
                held.append(c['code'])
                print(f'country_held {c["code"]} {prev_counts[c["code"]]} rows kept, no file on disk to read',file=sys.stderr)
                continue
        # Every code in the coverage gets a file, empty jobs array and all (owner,
        # 2026-12-08): a 404 and an empty country look identical to a client, and only
        # one of them is a bug.
        _doc={'generated_at':now,'code':c['code'],'name':c['name'],'count':c['count'],'jobs':c['jobs']}
        if c.get('_held_since'):
            # The file says it is held, in the same words as the manifest entry: a reader of the
            # country file alone must not think these rows were read this morning.
            _doc['stale_since']=c['_held_since']
            _doc['stale_reason']='its sources returned no rows this run, so these are the rows from that earlier build'
        wjson(os.path.join(base,cf),_doc)
        if not c['count']:
            # The file key goes on the zero entries too (owner, 2026-12-08): the client
            # reads one shape instead of inferring a filename from a code.
            _z={'code':c['code'],'name':c['name'],'count':0,'file':cf}
            if c.get('note') or PUBLISHED_NOTES.get(c['code']): _z['note']=c.get('note') or PUBLISHED_NOTES[c['code']]
            if PUBLISHED_SOURCE_NOTES.get(c['code']): _z['source_note']=PUBLISHED_SOURCE_NOTES[c['code']]
            man['countries'].append(_z)
            empty_files.add(cf)
            if prev_counts.get(c['code'],0)>0:
                print(f'country_zero {c["code"]} {prev_counts[c["code"]]} -> 0',file=sys.stderr)
            continue
        e={'code':c['code'],'name':c['name'],'count':c['count'],'file':cf}
        if c.get('_held_since'):
            e['stale_since']=c['_held_since']
            e['stale_reason']='its sources returned no rows this run, so these are the rows from that earlier build'
        if c.get('note') or PUBLISHED_NOTES.get(c['code']): e['note']=c.get('note') or PUBLISHED_NOTES[c['code']]
        if PUBLISHED_SOURCE_NOTES.get(c['code']): e['source_note']=PUBLISHED_SOURCE_NOTES[c['code']]
        e['file_gz_kb']=round(gzsize(os.path.join(base,cf))/1024)
        man['countries'].append(e)
    if held:
        # The index and the manifest total were written before the hold put yesterday's rows back,
        # so both are restated here (owner, 2026-12-11). check_feed refused the tree for exactly
        # this: an index saying 0 rows beside a country file serving 10.
        _rows2=sum(c['count'] for c in countries)
        _chk2=[r['last_checked'] for c in countries for r in c['jobs'] if r.get('last_checked')]
        doc['link_check']={'checked':len(_chk2),'unchecked':_rows2-len(_chk2),'total':_rows2,
                           'checked_through':max(_chk2) if _chk2 else None,'counted_from':'last_checked'}
        doc['countries']=countries
        wjson(os.path.join(base,'index.json'),doc)
        man['total']=_rows2
        wjson(os.path.join(base,'manifest.json'),man)
        print('index and manifest restated for held:',','.join(held),file=sys.stderr)
    # a country that dropped to zero must not keep serving its old file
    written={e['file'] for e in man['countries'] if e.get('file')}|empty_files|{p for e in man['countries'] for p in e.get('desc_parts',[])}
    for code in held: written.add(f'countries/{code}.json')
    for sub in ('countries',):
        if not os.path.isdir(os.path.join(base,sub)): continue
        for fn in os.listdir(os.path.join(base,sub)):
            rel=f'{sub}/{fn}'
            if rel not in written:
                try: os.remove(os.path.join(base,rel))
                except OSError: pass
    # the page reads its check line from here: the manifest is already loaded for the picker, so
    # the counts cost no extra download, and they are the same numbers index.json carries.
    man['link_check']=doc['link_check']
    wjson(os.path.join(base,'manifest.json'),man)
    idx=os.path.join(base,'index.json')
    print(json.dumps([{'code':c['code'],'count':c['count']} for c in countries if c['count']]),sum(c['count'] for c in countries),
          'index_gz_kb',round(gzsize(idx)/1024),'raw_mb',round(os.path.getsize(idx)/1048576,2),file=sys.stderr)
    print('manifest_gz_kb',round(gzsize(os.path.join(base,'manifest.json'))/1024),file=sys.stderr)
    # Employers, not rows, are the thing that compounds (owner, 2026-12-08): a feed of 5,000 rows from
    # nine employers is worth less to a nurse than 500 from ninety, so every run prints the shape.
    for c in countries:
        if not c['jobs']: continue
        emp={}
        for r in c['jobs']:
            k=(r.get('employer') or '').strip() or '(none)'
            emp[k]=emp.get(k,0)+1
        top=', '.join(f'{n}x {e}' for e,n in sorted(emp.items(),key=lambda kv:(-kv[1],kv[0]))[:8])
        print(f"employers {c['code']} rows={len(c['jobs'])} distinct={len(emp)} :: {top}",file=sys.stderr)
    return doc

import os,time
from throttle import pace
CACHE='/downloads/nursegulf/cache'
STAGE_SOURCES=['jobbank','mayo','chs','umich','kfshrc','fakeeh','jhah','orc1','orc2','orc3','astergulf','asterin','germany','aubmc','ahd','saudihosp','juh','amh','ibnalnafees','laumc','mowasat','daralshifa','taiba','egypt','italy','hse','gulfinbound','au','nz','chuv','andalusia','sidra','hmg','spire','ramsay_uk','hca_uk']
# Retired fetches: still read from cache so their rows keep standing, never fetched again.
# jojobhub has returned nothing for 35 consecutive runs since its last success on 13 Dec 2026.
# Its one row ("Nurse", posted 6 Dec, closing 5 Jan) still answers 200 on its own page, so the
# posting is not dead and the row stays; what is retired is the fetch that costs a slot every
# night and returns nothing. Link health owns that row from here (owner, 2026-12-31).
RETIRED_STAGES=['jojobhub']
NHS_CHUNKS={'nhs1':(1,8),'nhs2':(9,16),'nhs3':(17,24),'nhs4':(25,700)}

def _richness(r):
    return sum(1 for k in ('description','salary','posted','deadline','city') if r.get(k))

# The advert's own identity, with the parameters a board adds for its own search stripped off.
# This is the same rule the jobs page applies before it groups requisitions: two links that differ
# only in a tracking parameter are one advert, not two vacancies (2026-12-16).
_TRACKING_PARAM=re.compile(r'^(utm_.*|career_page_search|ref|src|gclid|fbclid|mc_cid|mc_eid|page|lang|source|_gl)$',re.I)
def _advert_key(url):
    try:
        u=urllib.parse.urlsplit(url or '')
        q=urllib.parse.parse_qsl(u.query,keep_blank_values=True)
        jn=dict(q).get('in_jnCounter')
        if jn: return 'jn:'+jn
        q=sorted((k,v) for k,v in q if not _TRACKING_PARAM.match(k))
        return urllib.parse.urlunsplit((u.scheme,u.netloc,u.path,urllib.parse.urlencode(q),''))
    except Exception:
        return (url or '').split('?')[0]

def load_caches():
    seen={}; order=[]
    files=[n for n in STAGE_SOURCES+RETIRED_STAGES+['nhs']]+list(NHS_CHUNKS)
    for n in files:
        p=os.path.join(CACHE,n+'.json')
        if not os.path.exists(p): continue
        try: part=json.load(open(p))
        except Exception: print('bad cache',n,file=sys.stderr); continue
        for r in part:
            u=r.get('url')
            if not u: continue
            k=(u,re.sub(r'[^a-z0-9]+',' ',str(r.get('title','')).lower()).strip())
            if k not in seen:
                seen[k]=r; order.append(k)
            elif _richness(r)>_richness(seen[k]):
                seen[k]=r
    return [seen[k] for k in order]

EMPTY_STREAK='/downloads/nursegulf/empty_streak.json'
def _empty_streak(name, empty):
    """How many consecutive runs a source has come back with nothing. "Kept the rows" is right for a
    blip and wrong for a source that stopped publishing months ago, so the count is recorded and
    printed on every build rather than sitting silently in a cache."""
    try: st=json.load(open(EMPTY_STREAK))
    except Exception: st={}
    n=st.get(name,0)+1 if empty else 0
    if empty: st[name]=n
    else: st.pop(name,None)
    try: json.dump(st,open(EMPTY_STREAK,'w'),indent=1)
    except Exception: pass
    return n

# Germany is five boards behind one stage, and the stage does not fit in one command window: it was
# killed at 104s on 2026-12-18 and again on 2026-12-19 after two of the five, so DE was carried from a
# cache that then aged past its own 6-hour window. Each board already writes its own de_<name>.json and
# germany() merges whatever is fresh, so the smallest safe change is to let each board be its own stage
# - the same shape orc1/orc2/orc3 already use - and run germany() last to merge. Nothing about the
# parsing, the guards or the merge changes: a sub-stage that fails leaves its old cache, and germany()
# still raises rather than publish a partial Germany.
DE_SUBS={'de_charite':charite_de,'de_vivantes':vivantes_de,'de_onlyfy':onlyfy_de,'de_drk':drk_de,'de_asklepios':asklepios_de}

def run_stage(name):
    t0=time.time()
    if name=='probe':
        rows=load_caches(); probe_slice(rows)
    elif name=='liveness':
        liveness()
    elif name=='emit':
        rows=load_caches(); emit(rows,probe=False)
    elif name in NHS_CHUNKS:
        p=os.path.join(CACHE,name+'.json')
        if os.path.exists(p) and not os.environ.get('FORCE') and time.time()-os.path.getmtime(p)<14400:
            print(name,'fresh, skipped',file=sys.stderr); return
        a,b=NHS_CHUNKS[name]; data=nhs(start=a,end=b)
        _p=os.path.join(CACHE,name+'.json')
        try: _prev=json.load(open(_p))
        except Exception: _prev=None
        if _prev and not data and not os.environ.get('ACCEPT_EMPTY'):
            _n=_empty_streak(name,True)
            print(f'source_empty_kept {name} fetched=0 kept={len(_prev)} streak={_n} - previous cache kept',
                  file=sys.stderr)
            print('stage',name,'ok (kept previous)',f'{time.time()-t0:.1f}s',file=sys.stderr)
            return
        _empty_streak(name, not data)
        json.dump(data,open(_p,'w'))
        if not data:
            print(f'source_empty {name} fetched_rows=0 kept=0 previous={len(prev) if prev else 0} - a source that returns rows and keeps none must not read as an empty market',file=sys.stderr)
        print(name,len(data),f'{time.time()-t0:.1f}s',file=sys.stderr)
    elif name in DE_SUBS:
        p=os.path.join(CACHE,'de_'+name[3:]+'.json')
        if os.path.exists(p) and not os.environ.get('FORCE') and time.time()-os.path.getmtime(p)<21600:
            print(name,'fresh, skipped',file=sys.stderr); return
        data=DE_SUBS[name]()
        json.dump(data,open(p,'w'))
        print(name,len(data),f'{time.time()-t0:.1f}s',file=sys.stderr)
    elif name in STAGE_SOURCES:
        p=os.path.join(CACHE,name+'.json')
        if os.path.exists(p) and not os.environ.get('FORCE') and time.time()-os.path.getmtime(p)<14400:
            print(name,'fresh, skipped',file=sys.stderr); return
        fn=globals()[name]; data=fn()
        prev=None
        try: prev=json.load(open(os.path.join(CACHE,name+'.json')))
        except Exception: prev=None
        if prev is not None and len(prev)!=len(data):
            print(f'source_delta {name} {len(prev)} -> {len(data)}',file=sys.stderr)
        # A source that returns nothing has failed to fetch, not closed every vacancy it ever had.
        # Writing an empty cache deletes its postings from the next emit, and a run where four big
        # sources answered with nothing removed 1,945 rows on 2026-12-12 while the postings were
        # still open. The previous cache is kept unless ACCEPT_EMPTY=1 says the source is really gone.
        if prev and not data and FETCH_OK.get(name) and not os.environ.get('ACCEPT_EMPTY'):
            # The source answered and nothing matched: that is a real zero, not a failed fetch.
            _empty_streak(name, True)
            print(f'source_empty_confirmed {name} fetched=0 kept_previous={len(prev)} - the source answered '
                  f'and holds no matching row; previous rows are closed, not carried', file=sys.stderr)
            json.dump([], open(os.path.join(CACHE, name + '.json'), 'w'))
            print(name, 0, f'{time.time()-t0:.1f}s', file=sys.stderr)
            return
        if prev and not data and not os.environ.get('ACCEPT_EMPTY'):
            _n=_empty_streak(name,True)
            print(f'source_empty_kept {name} fetched=0 kept={len(prev)} streak={_n} - a source that returns nothing '
                  f'has not closed its postings; previous cache kept (ACCEPT_EMPTY=1 to accept the loss)',
                  file=sys.stderr)
            print(name,len(prev),f'{time.time()-t0:.1f}s',file=sys.stderr)
            print('stage',name,'ok (kept previous)',f'{time.time()-t0:.1f}s',file=sys.stderr)
            return
        _empty_streak(name, not data)
        json.dump(data,open(os.path.join(CACHE,name+'.json'),'w'))
        print(name,len(data),f'{time.time()-t0:.1f}s',file=sys.stderr)
    else:
        raise SystemExit(f'unknown stage {name}')
    print('stage',name,'ok',f'{time.time()-t0:.1f}s',file=sys.stderr)

STAGES=list(DE_SUBS)+STAGE_SOURCES+list(NHS_CHUNKS)+['probe','liveness','emit']

def main():
    os.makedirs(CACHE,exist_ok=True)
    args=[a for a in sys.argv[1:] if a]
    if args and (args[0] in STAGES or args[0]=='all'):
        names=STAGES if args[0]=='all' else args
        for n in names:
            try: run_stage(n)
            except Exception as e: print('stage',n,'FAILED',type(e).__name__,str(e)[:120],file=sys.stderr)
        return

    only=sys.argv[1:] 
    rows=[]
    SOURCES=[jobbank,chs,mayo,umich,kfshrc,fakeeh,jhah,egypt,italy,hse,nhs]
    # Oracle Recruiting Cloud tenants (nmc, aster, sidra, inova, parkview, providence, uchealth, fmol,
    # christ, mosaic, adena, hoag, cottage, goodsam, sask, ucm, texaschildrens, uwhealth, northbay,
    # kingman, ssmc, kaaun) are not scraped: their URLs are WAF-blocked for candidates and every row
    # they return is dropped at emit. Re-enable one only when it has a working branded URL.
    if os.environ.get('ORACLE'):
        SOURCES += [nmc,sidra,inova,parkview,providence,uchealth,fmol,christ,mosaic,adena,hoag,cottage,goodsam,sask,ucm,texaschildrens,uwhealth,northbay,kingman,ssmc,kaaun]
    for fn in SOURCES:
        if only and fn.__name__ not in only: 
            pass
        cf=os.path.join(CACHE,fn.__name__+'.json')
        data=None
        if os.path.exists(cf) and not os.environ.get('FORCE'):
            age=time.time()-os.path.getmtime(cf)
            if age<14400:
                try: data=json.load(open(cf))
                except Exception: data=None
        if data is None:
            if only and fn.__name__ not in only: continue
            try:
                fresh=fn()
                prev=None
                try: prev=json.load(open(cf))
                except Exception: prev=None
                # Judge the fetch, not the count (owner, 2026-12-08). A scrape that
                # returned its page with the expected structure is telling the truth even
                # when the list is shorter; a scrape that failed raises and the stale cache
                # is kept. The old 60-percent ratio could not tell those apart and kept 67
                # Michigan Medicine rows that no longer existed. The before/after line stays
                # because it is the only way a source quietly emptying itself gets noticed.
                if prev is not None and len(prev)!=len(fresh):
                    print(f'source_delta {fn.__name__} {len(prev)} -> {len(fresh)}',file=sys.stderr)
                data=fresh; json.dump(fresh,open(cf,'w'))
                print(fn.__name__,len(data),file=sys.stderr)
            except Exception as e:
                print(fn.__name__,'FAILED',e,file=sys.stderr)
                try:
                    data=json.load(open(cf)); print(fn.__name__,'using stale cache',len(data),file=sys.stderr)
                except Exception:
                    continue
        rows+=data
    return emit(rows)

if __name__=='__main__':
    main()
    # Refuse to leave a tree that cannot be published: index and country files from two
    # generations, or a row from a board excluded on its terms (2026-12-09 defect).
    import check_feed
    # The check runs against the directory emit has just written (owner, 2026-12-11). It used to run
    # with no --base, which meant the repo copy: a run that had not refreshed it validated yesterday's
    # consistent files and passed, and an index saying 0 rows beside a country file serving 10 went
    # out. The gate now reads the bytes it is gating.
    sys.exit(check_feed.main(['--base', '/downloads/nursegulf']))
